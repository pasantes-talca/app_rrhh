from datetime import timedelta
from django.utils import timezone
from rest_framework.test import APIClient
from core.testing import OfflineTestCase
from usuarios.models import PermisoUsuario, Usuario
from usuarios.passwords import verify_password
from .models import Auditoria, Configuracion, ErrorSistema, SesionUsuario


class AdministrationTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.make_user("administrador", "administrador")
        self.admin.cuenta_protegida = True
        self.admin.save()

    def account(self, **values):
        return {"username": "cuentanueva", "display_name": "Sintético", "email": None,
            "employee_id": self.employee.pk, "role_id": self.roles["empleado"].pk, "active": True, "password": "Synthetic!NEW", **values}

    def test_all_administration_routes_require_admin(self):
        for user in (self.owner, self.hr, self.make_user("gerencia", "gerencia")):
            self.login(user)
            for route in ("summary", "users", "roles", "audit", "reports/activity", "errors", "security", "sessions", "system", "audit.csv"):
                self.assertEqual(self.client.get("/api/v1/administration/" + route).status_code, 403, route)

    def test_all_native_read_contracts_and_csv(self):
        self.login(self.admin)
        for route in ("summary", "users", "roles", "audit", "reports/activity", "errors", "security", "sessions", "system", "audit.csv", "reports/activity.csv"):
            self.assertEqual(self.client.get("/api/v1/administration/" + route).status_code, 200, route)
        self.assertEqual(len(self.client.get("/api/v1/administration/users").json()), 4)
        for row in self.client.get("/api/v1/administration/users").json():
            self.assertNotIn("password", row)
            self.assertNotIn("password_hash", row)

    def test_create_user_argon_hash_and_duplicate(self):
        self.login(self.admin)
        response = self.post("/api/v1/administration/users", self.account())
        self.assertEqual(response.status_code, 201)
        user = Usuario.objects.get(pk=response.json()["id"])
        self.assertTrue(user.password.startswith("$argon2id$"))
        self.assertTrue(verify_password(user.password, "Synthetic!NEW"))
        self.assertEqual(self.post("/api/v1/administration/users", self.account(username="CUENTANUEVA")).status_code, 409)
        self.assertEqual(self.post("/api/v1/administration/users", self.account(username="otroadmin", role_id=self.roles["administrador"].pk)).status_code, 400)
        self.assertFalse(Auditoria.objects.filter(detalle__contains="Synthetic").exists())

    def test_protected_account_and_existing_employee2_link(self):
        self.login(self.admin)
        self.assertEqual(self.post(f"/api/v1/administration/users/{self.admin.pk}/password", {"password": "Synthetic!NEW"}).status_code, 403)
        self.owner.empleado2_id = 777
        self.owner.save()
        response = self.client.put(f"/api/v1/administration/users/{self.owner.pk}", self.account(username="persona", password=None), format="json", **self.headers)
        self.assertEqual(response.status_code, 200)
        self.owner.refresh_from_db()
        self.assertEqual(self.owner.empleado2_id, 777)

    def test_configured_empty_permissions_deny_other_modules(self):
        self.login(self.admin)
        url = f"/api/v1/administration/users/{self.owner.pk}/permissions"
        response = self.client.put(url, {"permissions": []}, format="json", **self.headers)
        self.assertEqual(response.status_code, 204)
        self.assertEqual(PermisoUsuario.objects.filter(usuario=self.owner).count(), 1)
        self.login(self.owner)
        self.assertEqual(self.client.get("/api/v1/overtime").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/documents").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/profile").status_code, 200)

    def test_security_validation_and_review(self):
        self.login(self.admin)
        response = self.client.put("/api/v1/administration/security", {"password_min_length": 14, "session_max_minutes": 30}, format="json", **self.headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.post(f"/api/v1/administration/users/{self.owner.pk}/password", {"password": "12345678"}).status_code, 400)
        item = ErrorSistema.objects.create(mensaje="Incidencia sintética", creado_en=timezone.now())
        response = self.post(f"/api/v1/administration/errors/{item.pk}/review", {"reason": "Revisado en prueba"})
        self.assertTrue(response.json()["reviewed"])
        self.assertEqual(self.client.get("/api/v1/administration/reports/activity?date_from=no").status_code, 400)

    def real_login(self):
        client = APIClient(enforce_csrf_checks=True)
        token = client.get("/api/v1/auth/csrf").json()["csrf_token"]
        response = client.post("/api/v1/auth/login", {"username": self.owner.usuario, "password": "Synthetic!2026"}, format="json", HTTP_X_CSRF_TOKEN=token)
        self.assertEqual(response.status_code, 200)
        return client

    def test_remote_session_close_actually_revokes_cookie(self):
        client = self.real_login()
        row = SesionUsuario.objects.get(usuario=self.owner)
        self.login(self.admin)
        self.assertEqual(self.post(f"/api/v1/administration/sessions/{row.pk}/close", {}).status_code, 204)
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 403)

    def test_session_timeout_and_password_reset_revoke(self):
        client = self.real_login()
        SesionUsuario.objects.filter(usuario=self.owner).update(ultima_actividad=timezone.now()-timedelta(hours=9))
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 403)
        client = self.real_login()
        self.login(self.admin)
        self.assertEqual(self.post(f"/api/v1/administration/users/{self.owner.pk}/password", {"password": "Synthetic!NEW"}).status_code, 204)
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 403)
        self.assertFalse(SesionUsuario.objects.filter(usuario=self.owner, cerrada_en__isnull=True).exists())

    def test_temporary_password_blocks_business_until_changed(self):
        self.owner.debe_cambiar_password = True
        self.owner.save()
        client = self.real_login()
        self.assertEqual(client.get("/api/v1/licenses").status_code, 403)
        self.assertEqual(client.get("/api/v1/profile").status_code, 200)
        token = client.get("/api/v1/auth/csrf").json()["csrf_token"]
        response = client.post("/api/v1/auth/password", {"current_password": "Synthetic!2026", "new_password": "Synthetic!NEW"}, format="json", HTTP_X_CSRF_TOKEN=token)
        self.assertEqual(response.status_code, 204)
        self.assertEqual(client.get("/api/v1/licenses").status_code, 200)

    def test_expired_session_can_log_in_again_without_manual_cookie_cleanup(self):
        client = self.real_login()
        SesionUsuario.objects.filter(usuario=self.owner).update(cerrada_en=timezone.now())
        token = client.get("/api/v1/auth/csrf").json()["csrf_token"]
        response = client.post("/api/v1/auth/login", {"username": self.owner.usuario, "password": "Synthetic!2026"}, format="json", HTTP_X_CSRF_TOKEN=token)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(client.get("/api/v1/auth/me").status_code, 200)
