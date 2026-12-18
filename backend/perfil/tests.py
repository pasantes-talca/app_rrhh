import importlib.util
from io import BytesIO
from unittest.mock import patch

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient
from core.testing import OfflineTestCase
from empleados.models import Empleado
from administracion.models import Auditoria
from usuarios.passwords import verify_password
from .models import Sector


class ProfileTests(OfflineTestCase):
    def profile(self):
        response = self.client.get("/api/v1/profile")
        self.assertEqual(response.status_code, 200)
        return response.json()

    def update(self, **changes):
        # Reproduce el cuerpo que envía la interfaz React.
        value = self.profile()
        for key in ("username", "has_photo", "employee_id", "source_employee2"):
            value.pop(key)
        from .columns import EDITABLE_EXTRA
        value['employee_data'] = {key: val for key, val in value['employee_data'].items() if key in EDITABLE_EXTRA}
        value.update(changes)
        return self.client.put("/api/v1/profile", value, format="json", **self.headers)

    def test_own_profile_fields_and_sector_catalog(self):
        sector = Sector.objects.create(nombre="Sistemas", activo=True)
        self.assertEqual(self.profile()["document_number"], "TEST-1")
        self.assertEqual(self.client.get("/api/v1/profile/catalogs").json()["sectors"], [{"id": sector.pk, "name": "Sistemas"}])

    def test_update_own_operational_profile_and_preserve_other_employee(self):
        response = self.update(phone="123", email="synthetic@example.invalid")
        self.assertEqual(response.status_code, 200)
        self.employee.refresh_from_db()
        self.owner.refresh_from_db()
        self.other_employee.refresh_from_db()
        self.assertEqual(self.employee.telefono, "123")
        self.assertEqual(self.employee.nombre_apellido, "Persona Sintética")
        self.assertEqual(self.owner.nombre_mostrar, "Persona Sintética")
        self.assertEqual(self.other_employee.nombre_apellido, "Otra Persona")

    def test_employee2_is_read_only_and_does_not_replace_login(self):
        source = Empleado.objects.create(nombre="Dato", apellido="Origen", numero_legajo="SOURCE")
        self.owner.empleado2_id = source.pk
        self.owner.save()
        self.assertEqual(self.update(phone="123").status_code, 200)
        source.refresh_from_db()
        self.owner.refresh_from_db()
        self.assertEqual(source.numero_legajo, "SOURCE")
        self.assertEqual(self.owner.usuario, "persona")

    def test_source_only_account_can_edit_personal_profile_not_source_employee(self):
        source = Empleado.objects.create(nombre="Fuente", apellido="Prueba", telefono="original")
        self.owner.empleado_id = None
        self.owner.empleado2_id = source.pk
        self.owner.save()
        self.assertEqual(self.update(email="source@example.invalid", birth_date="1990-05-12", address="Nuevo domicilio", gender="Femenino", postal_code="5500", driver_license="B1").status_code, 200)
        source.refresh_from_db()
        self.assertEqual(source.telefono, "original")
        self.assertEqual(self.profile()["phone"], "original")
        self.assertEqual(self.profile()["birth_date"], "1990-05-12")
        self.assertEqual(self.profile()["address"], "Nuevo domicilio")
        self.assertEqual(self.profile()["postal_code"], "5500")
        self.assertEqual(self.profile()["driver_license"], "B1")
        self.assertIsNone(self.profile()["employee_id"])

    def test_personal_override_is_private_and_does_not_create_employee(self):
        from .models import PerfilPersonal
        self.owner.empleado_id = None
        self.owner.save()
        self.assertEqual(self.update(phone="personal-only", document_number="12345678", employee_number="NEW").status_code, 200)
        self.assertEqual(Empleado.objects.count(), 0)
        from licencias.models import EmpleadoLegacy
        self.assertEqual(EmpleadoLegacy.objects.count(), 2)
        self.assertEqual(PerfilPersonal.objects.count(), 1)
        self.login(self.other)
        self.assertNotEqual(self.profile()["phone"], "personal-only")

    def test_editing_legajo_never_changes_login(self):
        response = self.post('/api/v1/profile/change-request', {'field': 'employee_number', 'value': 'CORRECTED', 'reason': 'Legajo corregido'})
        self.assertEqual(response.status_code, 201)
        self.login(self.hr)
        self.assertEqual(self.post(f"/api/v1/workflows/requests/{response.data['id']}/review", {'estado': 'Aprobada'}).status_code, 200)
        self.owner.refresh_from_db()
        self.assertEqual(self.owner.usuario, "persona")

    def test_source_only_profile_cannot_clear_saved_personal_values(self):
        self.owner.empleado_id = None
        self.owner.save()
        self.assertEqual(self.update(phone="123").status_code, 200)
        self.assertEqual(self.update(phone=None).status_code, 403)
        self.assertEqual(self.profile()["phone"], "123")

    def test_cannot_assign_role_user_or_employee_via_profile(self):
        for field, value in (("role", "administrador"), ("employee_id", self.other_employee.pk), ("usuario", "otra")):
            self.assertEqual(self.update(**{field: value}).status_code, 400)
        self.owner.refresh_from_db()
        self.assertEqual(self.owner.rol.nombre, "empleado")
        self.assertEqual(self.owner.empleado_id, self.employee.pk)

    def test_conflicts_do_not_change_data(self):
        for changes in ({"document_number": self.other_employee.dni}, {"employee_number": self.other_employee.legajo}):
            self.assertEqual(self.update(**changes).status_code, 403)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.dni, "TEST-1")

    def test_invalid_dates_catalogs_supervisor_and_missing_identity_rejected(self):
        self.assertEqual(self.update(document_number="").status_code, 403)
        for changes in ({"birth_date": "bad"}, {"sector_id": 999999},
                        {"supervisor_id": self.employee.pk}, {"workday_hours": 25}, {"email": "invalid"}):
            self.assertEqual(self.update(**changes).status_code, 400)

    def test_unique_email_conflict(self):
        self.other.correo = "taken@example.invalid"
        self.other.save()
        self.assertEqual(self.update(email=self.other.correo).status_code, 409)

    def test_photo_is_validated_private_and_legacy_compatible(self):
        self.assertEqual(self.client.post("/api/v1/profile/photo", {"photo": SimpleUploadedFile("fake.png", b"not an image")}, format="multipart", **self.headers).status_code, 400)
        output = BytesIO()
        Image.new("RGB", (2, 2), "red").save(output, format="PNG")
        response = self.client.post("/api/v1/profile/photo", {"photo": SimpleUploadedFile("test.png", output.getvalue(), content_type="image/png")}, format="multipart", **self.headers)
        self.assertEqual(response.status_code, 200)
        self.owner.refresh_from_db()
        self.assertTrue((self.root / "perfiles" / self.owner.foto_perfil).is_file())
        photo = self.client.get("/api/v1/profile/photo")
        self.assertEqual(photo.status_code, 200)
        self.assertEqual(b"".join(photo.streaming_content), output.getvalue())
        self.assertEqual(photo["Cache-Control"], "private, no-store")
        self.assertEqual(self.client.delete("/api/v1/profile/photo", **self.headers).status_code, 204)
        self.assertEqual(self.client.get("/api/v1/profile/photo").status_code, 404)

    def test_password_argon2id_and_both_portals_remain_compatible(self):
        previous = self.owner.password
        response = self.post("/api/v1/auth/password", {"current_password": "Synthetic!2026", "new_password": "New Synthetic!2026"})
        self.assertEqual(response.status_code, 204)
        self.owner.refresh_from_db()
        self.assertTrue(self.owner.password.startswith("$argon2id$"))
        self.assertNotEqual(previous, self.owner.password)
        self.assertTrue(verify_password(self.owner.password, "New Synthetic!2026"))
        module_path = settings.BASE_DIR / "legacy-flask/modules/auth/passwords.py"
        spec = importlib.util.spec_from_file_location("legacy_password_reader", module_path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.assertTrue(module.check_password_hash(self.owner.password, "New Synthetic!2026"))
        self.assertTrue(module.check_password_hash(previous, "Synthetic!2026"))
        self.assertFalse(module.check_password_hash(self.owner.password, "incorrect"))
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 200)

    def test_password_rejects_wrong_current_same_value_and_bad_length(self):
        for current, new, status in (("wrong", "New Synthetic!2026", 400), ("Synthetic!2026", "Synthetic!2026", 422),
                                     ("Synthetic!2026", "short", 400), ("Synthetic!2026", "x" * 129, 400)):
            self.assertEqual(self.post("/api/v1/auth/password", {"current_password": current, "new_password": new}).status_code, status)

    def test_password_change_invalidates_other_django_sessions(self):
        other_client = APIClient()
        other_client.force_login(self.owner, backend="usuarios.backends.LegacyPasswordBackend")
        self.assertEqual(self.post("/api/v1/auth/password", {"current_password": "Synthetic!2026", "new_password": "New Synthetic!2026"}).status_code, 204)
        self.assertEqual(other_client.get("/api/v1/auth/me").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 200)

    def test_login_preserves_password_whitespace(self):
        self.assertEqual(self.post("/api/v1/auth/password", {"current_password": "Synthetic!2026", "new_password": "  Synthetic!NEW  "}).status_code, 204)
        self.client.logout()
        token = self.client.get("/api/v1/auth/csrf").json()["csrf_token"]
        response = self.client.post("/api/v1/auth/login", {"username": "persona", "password": "  Synthetic!NEW  "},
            format="json", HTTP_X_CSRF_TOKEN=token, HTTP_ORIGIN="http://localhost:5173")
        self.assertEqual(response.status_code, 200)

    def test_audit_never_contains_password_or_profile_values(self):
        self.assertEqual(self.update(email="private@example.invalid", phone="private-number").status_code, 200)
        self.assertEqual(self.post("/api/v1/auth/password", {"current_password": "Synthetic!2026", "new_password": "New Secret!2026"}).status_code, 204)
        for event in Auditoria.objects.all():
            self.assertNotIn("private@example.invalid", event.detalle)
            self.assertNotIn("private-number", event.detalle)
            self.assertNotIn("Secret", event.detalle)
            self.assertNotIn("Synthetic!2026", event.detalle)
            self.assertEqual(event.usuario_id, self.owner.pk)

    def test_audit_failure_rolls_back_profile_and_password(self):
        previous_hash = self.owner.password
        with patch("core.audit.Auditoria.objects.create", side_effect=ValueError("synthetic audit failure")):
            with self.assertRaises(ValueError):
                self.update(phone="Should roll back")
            with self.assertRaises(ValueError):
                self.post("/api/v1/auth/password", {"current_password": "Synthetic!2026", "new_password": "New Secret!2026"})
        self.owner.refresh_from_db()
        self.employee.refresh_from_db()
        self.assertEqual(self.owner.password, previous_hash)
        self.assertEqual(self.owner.nombre_mostrar, "persona")
        self.assertEqual(self.employee.nombre_apellido, "Persona Sintética")
        self.assertIsNone(self.employee.telefono)
