from pathlib import Path
from io import BytesIO
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.http import Http404
from django.test import SimpleTestCase, override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient
from rest_framework.exceptions import ValidationError
from PIL import Image

from core.files import private_file, save_image
from .serializers import NoticiaSerializer, FeriadoSerializer
from .views import _visible


class NewsTests(SimpleTestCase):
    def test_unauthenticated_routes_denied(self):
        client = APIClient()
        for route in ("/api/v1/news", "/api/v1/news/featured", "/api/v1/important-dates", "/api/v1/news/1/image"):
            self.assertIn(client.get(route).status_code, (401, 403))

    def test_employee_cannot_modify(self):
        client = APIClient()
        client.force_authenticate(user=SimpleNamespace(pk=1, is_authenticated=True, rol=SimpleNamespace(nombre="empleado")))
        for method, path in (("post", "/api/v1/news"), ("put", "/api/v1/news/1"),
                             ("delete", "/api/v1/news/1"), ("post", "/api/v1/important-dates"),
                             ("delete", "/api/v1/important-dates/1")):
            self.assertEqual(getattr(client, method)(path, {}, format="json").status_code, 403)

    def test_validate_required_important_date(self):
        serializer = NoticiaSerializer(data={"title": "Aviso", "content": "Texto", "is_important_date": True})
        self.assertFalse(serializer.is_valid())
        self.assertIn("important_date", serializer.errors)

    def test_dates_reject_bad_input(self):
        self.assertFalse(FeriadoSerializer(data={"date": "incorrecta"}).is_valid())

    def test_null_audience_is_not_a_match(self):
        queryset = MagicMock()
        user = SimpleNamespace(empleado_id=1, rol=SimpleNamespace(nombre="empleado"))
        with patch('noticias.publication.ready', return_value=False), patch("noticias.views.Noticia.objects.filter", return_value=queryset), patch("noticias.views.EmpleadoLegacy.objects.filter") as employees:
            employees.return_value.first.return_value = SimpleNamespace(empresa_id=None, sector_id=None)
            _visible(user)
        self.assertEqual(queryset.filter.call_args.args[0].children, [("visible_todos", True)])

    def test_missing_employee_sees_no_news(self):
        with patch('noticias.publication.ready', return_value=False), patch("noticias.views.Noticia.objects.filter") as items:
            _visible(SimpleNamespace(empleado_id=None, rol=SimpleNamespace(nombre="empleado")))
            items.return_value.none.assert_called_once()

    def test_private_paths_never_escape_root(self):
        with TemporaryDirectory() as folder, override_settings(PRIVATE_UPLOAD_ROOT=Path(folder)):
            with self.assertRaises(Http404):
                private_file("../README.md")
            with self.assertRaises(Http404):
                private_file(Path(folder).parent)

    def test_fake_image_rejected(self):
        with self.assertRaises(ValidationError):
            save_image(SimpleUploadedFile("image.png", b"not an image", content_type="image/png"))

    def test_image_paths_are_compatible_with_existing_portal(self):
        with TemporaryDirectory() as folder:
            base = Path(folder)
            root = base / "legacy-flask" / "uploads"
            with override_settings(BASE_DIR=base, PRIVATE_UPLOAD_ROOT=root):
                buffer = BytesIO()
                Image.new("RGB", (2, 2), "red").save(buffer, format="PNG")
                stored = save_image(SimpleUploadedFile("prueba.png", buffer.getvalue(), content_type="image/png"))
                self.assertTrue(stored.replace("\\", "/").startswith("uploads/noticias/"))
                self.assertEqual(private_file(stored), (base / "legacy-flask" / stored).resolve())
