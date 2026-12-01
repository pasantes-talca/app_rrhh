from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import os
import runpy
from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command, CommandError
from django.http import Http404
from django.test import SimpleTestCase
from core.storage import resolve


class TransitionTests(SimpleTestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.old = self.root / "uploads"
        self.old_media = self.root / "old-media"
        self.new = self.root / "private"
        self.dist = self.root / "dist"
        self.override = self.settings(PRIVATE_UPLOAD_ROOT=self.new, LEGACY_UPLOAD_ROOT=self.old,
            LEGACY_MEDIA_ROOT=self.old_media, FRONTEND_DIST=self.dist)
        self.override.enable()
        self.addCleanup(self.override.disable)

    def original(self):
        path = self.old / "licencias/synthetic.pdf"
        path.parent.mkdir(parents=True)
        path.write_bytes(b"synthetic-document")
        return path

    def test_storage_plan_does_not_copy(self):
        self.original()
        call_command("migrate_private_storage", stdout=StringIO())
        self.assertFalse(self.new.exists())

    def test_copy_preserves_original_and_is_idempotent(self):
        original = self.original()
        for _ in range(2):
            call_command("migrate_private_storage", apply=True, stdout=StringIO())
        target = self.new / "licencias/synthetic.pdf"
        self.assertEqual(target.read_bytes(), original.read_bytes())
        self.assertTrue(original.exists())
        self.assertEqual(resolve(str(original), ("licencias",)), target.resolve())
        self.assertEqual(resolve("uploads/licencias/synthetic.pdf", ("licencias",)), target.resolve())

    def test_conflict_never_overwrites(self):
        self.original()
        destination = self.new / "licencias/synthetic.pdf"
        destination.parent.mkdir(parents=True)
        destination.write_bytes(b"different")
        with self.assertRaises(CommandError):
            call_command("migrate_private_storage", apply=True, stdout=StringIO())
        self.assertEqual(destination.read_bytes(), b"different")

    def test_copy_failure_does_not_publish_partial_file(self):
        self.original()
        with patch("core.management.commands.migrate_private_storage.shutil.copyfileobj", side_effect=OSError()), self.assertRaises(CommandError):
            call_command("migrate_private_storage", apply=True, stdout=StringIO())
        self.assertEqual(list(self.new.rglob("*.pdf")), [])
        self.assertEqual(list(self.new.rglob(".copy-*")), [])

    def test_private_path_cannot_escape(self):
        outside = self.root / "secret.txt"
        outside.write_text("synthetic", encoding="utf-8")
        for path in (str(outside), "../../secret.txt"):
            with self.assertRaises(Http404):
                resolve(path)

    def test_react_routes_assets_and_unknown_api(self):
        self.dist.mkdir()
        (self.dist / "index.html").write_text("<html>synthetic-react</html>", encoding="utf-8")
        (self.dist / "assets").mkdir()
        (self.dist / "assets/app-hash.js").write_text("/* synthetic */", encoding="utf-8")
        for path in ("/", "/login", "/perfil"):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Cache-Control"], "no-store")
            response.close()
        response = self.client.get("/assets/app-hash.js")
        self.assertEqual(response.status_code, 200)
        response.close()
        self.assertEqual(self.client.get("/api/v1/no-such-endpoint").json(), {"detail": "not_found"})

    def test_frontend_never_serves_private_files_or_source_maps(self):
        self.dist.mkdir()
        for path in ("/.env", "/backend/config/settings.py", "/storage/private/a.pdf", "/uploads/a.pdf", "/assets/app.js.map", "/missing.js"):
            self.assertEqual(self.client.get(path).status_code, 404, path)
        self.assertEqual(self.client.get("/login").status_code, 503)
        self.assertEqual(self.client.post("/login").status_code, 405)

    def test_production_launcher_rejects_development(self):
        with self.assertRaises(CommandError):
            call_command("serve", stdout=StringIO())

    def test_wsgi_uses_only_loopback_and_trusted_local_proxy(self):
        self.dist.mkdir()
        (self.dist / "index.html").write_text("synthetic-react", encoding="utf-8")
        with self.settings(SETTINGS_MODULE="config.production"), patch("waitress.serve") as serve:
            call_command("serve", stdout=StringIO())
        self.assertEqual(serve.call_args.kwargs["listen"], "127.0.0.1:8000")
        self.assertEqual(serve.call_args.kwargs["trusted_proxy"], "127.0.0.1")
        self.assertTrue(serve.call_args.kwargs["clear_untrusted_proxy_headers"])

    def test_production_requires_https_and_strong_private_secret(self):
        with patch.dict(os.environ, {"TALCA_PUBLIC_ORIGIN": "http://example.invalid"}), self.assertRaises(ImproperlyConfigured):
            runpy.run_module("config.production")
        with patch.dict(os.environ, {"TALCA_PUBLIC_ORIGIN": "https://rrhh.example.invalid"}), patch("config.settings.SECRET_KEY", "synthetic-production-only-secret-not-real-12345678901234567890"):
            config = runpy.run_module("config.production")
        self.assertFalse(config["DEBUG"])
        self.assertTrue(config["SESSION_COOKIE_SECURE"])
        self.assertEqual(config["ALLOWED_HOSTS"], ["rrhh.example.invalid"])

    def test_waitress_serves_compiled_react_and_health_over_real_http(self):
        import http.client
        from threading import Thread
        from django.core.wsgi import get_wsgi_application
        from waitress import create_server
        self.dist.mkdir()
        (self.dist / "index.html").write_text("<html>synthetic-react</html>", encoding="utf-8")
        server = create_server(get_wsgi_application(), listen="127.0.0.1:0", threads=1,
            asyncore_loop_timeout=.05, trusted_proxy="127.0.0.1", trusted_proxy_headers={"x-forwarded-proto"})
        thread = Thread(target=server.run, daemon=True)
        thread.start()
        client = http.client.HTTPConnection("127.0.0.1", int(server.effective_port), timeout=5)
        try:
            client.request("GET", "/perfil", headers={"X-Forwarded-Proto": "https"})
            response = client.getresponse()
            self.assertEqual(response.status, 200)
            self.assertIn(b"synthetic-react", response.read())
            client.request("GET", "/api/v1/health")
            response = client.getresponse()
            self.assertEqual(response.status, 200)
            self.assertIn(b"talca-personas", response.read())
        finally:
            client.close()
            server.close()
            thread.join(timeout=2)

    def test_production_headers_protect_api_and_allow_passkeys(self):
        from core.middleware import ProductionHeaders
        from django.http import HttpResponse
        from django.test import RequestFactory
        response = ProductionHeaders(lambda request: HttpResponse())(RequestFactory().get("/api/v1/health"))
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertIn("frame-ancestors 'none'", response["Content-Security-Policy"])
        self.assertIn("publickey-credentials-get=(self)", response["Permissions-Policy"])
