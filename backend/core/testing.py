"""Fixtures sintéticos; este módulo nunca debe importarse desde vistas."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import skipUnless
from unittest.mock import patch

from django.conf import settings
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from werkzeug.security import generate_password_hash

from licencias.models import EmpleadoLegacy
from usuarios.models import Rol, Usuario


@skipUnless(getattr(settings, "OFFLINE_TESTING", False), "Requiere config.test_settings y SQLite sin red")
class OfflineTestCase(TestCase):
    databases = {"default"} if getattr(settings, "OFFLINE_TESTING", False) else set()

    def setUp(self):
        super().setUp()
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.override = self.settings(PRIVATE_UPLOAD_ROOT=self.root, MEDIA_ROOT=self.root, LEGACY_UPLOAD_ROOT=self.root / "old", LEGACY_MEDIA_ROOT=self.root / "older", RECEIPT_PASSKEY_ENABLED=True,
            WEBAUTHN_ORIGIN="http://localhost:5173", WEBAUTHN_RP_ID="localhost")
        self.override.enable()
        self.addCleanup(self.override.disable)
        for module in ("documentos.services", "documentos.views", "documentos.passkeys"):
            guard = patch(module + ".table_exists", return_value=True)
            guard.start()
            self.addCleanup(guard.stop)
        self.roles = {name: Rol.objects.create(nombre=name) for name in ("empleado", "recursos_humanos", "gerencia", "administrador")}
        self.employee = EmpleadoLegacy.objects.create(nombre_apellido="Persona Sintética", dni="TEST-1", legajo="TEST-1", estado="Activo")
        self.other_employee = EmpleadoLegacy.objects.create(nombre_apellido="Otra Persona", dni="TEST-2", legajo="TEST-2", estado="Activo")
        self.owner = self.make_user("persona", "empleado", self.employee.pk)
        self.other = self.make_user("otra", "empleado", self.other_employee.pk)
        self.hr = self.make_user("rrhh", "recursos_humanos")
        self.client = APIClient(enforce_csrf_checks=True)
        self.login(self.owner)

    def make_user(self, name, role, employee_id=None):
        return Usuario.objects.create(usuario=name, rol=self.roles[role], empleado_id=employee_id,
            nombre_mostrar=name, activo=True, password=generate_password_hash("Synthetic!2026", method="pbkdf2:sha256:1000"), creado_en=timezone.now())

    def login(self, user, client=None):
        client = client or self.client
        client.force_login(user, backend="usuarios.backends.LegacyPasswordBackend")
        token = client.get("/api/v1/auth/csrf").json()["csrf_token"]
        self.headers = {"HTTP_X_CSRF_TOKEN": token, "HTTP_ORIGIN": "http://localhost:5173"}
        return self.headers

    def post(self, url, data, **headers):
        return self.client.post(url, data, format="json", **{**self.headers, **headers})
