from unittest.mock import patch
from django.utils import timezone
from rest_framework.test import APIClient
from core.testing import OfflineTestCase
from administracion.models import SesionUsuario
from usuarios.models import Usuario, UsuarioRol, PermisoUsuario
from licencias.models import EmpleadoLegacy
from perfil.services import apply_profile
from rest_framework.exceptions import ValidationError


class EmploymentStatusTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.url = f"/api/v1/employees/{self.employee.pk}/employment-status"
        self.login(self.hr)

    def change(self, estado):
        return self.client.patch(self.url, {"estado": estado}, format="json", **self.headers)

    def password_login(self, client, password="Synthetic!2026"):
        csrf = client.get("/api/v1/auth/csrf").json()["csrf_token"]
        return client.post("/api/v1/auth/login", {"username": self.owner.usuario, "password": password},
                           format="json", HTTP_X_CSRF_TOKEN=csrf, HTTP_ORIGIN="http://localhost:5173")

    def test_hr_can_disable_and_reactivate_without_changing_account_or_password(self):
        original_password = Usuario.objects.get(pk=self.owner.pk).password
        self.assertEqual(self.change("Baja").status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, "Baja")
        blocked = APIClient(enforce_csrf_checks=True)
        response = self.password_login(blocked)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["detail"], "employee_inactive")
        self.assertIn("dado de baja", response.json()["message"])
        self.assertNotIn("user", response.json())
        self.assertEqual(self.password_login(blocked, "wrong").status_code, 401)
        self.assertEqual(self.change("Activo").status_code, 200)
        self.assertEqual(self.password_login(blocked).status_code, 200)
        self.owner.refresh_from_db()
        self.assertTrue(self.owner.activo)
        self.assertEqual(self.owner.password, original_password)

    def test_existing_session_is_closed_and_cannot_access_read_or_write(self):
        employee_client = APIClient(enforce_csrf_checks=True)
        self.assertEqual(self.password_login(employee_client).status_code, 200)
        sid = employee_client.session["sesion_id"]
        self.assertEqual(self.change("Baja").status_code, 200)
        self.assertIsNotNone(SesionUsuario.objects.get(pk=sid).cerrada_en)
        response = employee_client.get("/api/v1/dashboard")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["detail"], "employee_inactive")
        self.assertEqual(employee_client.get("/api/v1/profile").status_code, 403)
        self.assertEqual(employee_client.post("/api/v1/checklist", {"description": "forbidden"}, format="json").status_code, 403)
        self.assertEqual(self.change("Activo").status_code, 200)
        self.assertEqual(employee_client.get("/api/v1/dashboard").status_code, 403)

    def test_employee_and_management_without_hr_cannot_disable(self):
        for user in (self.owner, self.make_user("manager-status", "gerencia")):
            self.login(user)
            self.assertEqual(self.change("Baja").status_code, 403)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, "Activo")

    def test_csrf_invalid_state_and_protected_accounts(self):
        self.assertEqual(self.client.patch(self.url, {"estado": "Baja"}, format="json").status_code, 403)
        self.assertEqual(self.change("deleted").status_code, 400)
        self.owner.cuenta_protegida = True
        self.owner.save()
        self.assertEqual(self.change("Baja").status_code, 403)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, "Activo")

    def test_profile_cannot_bypass_hr_status_workflow(self):
        with self.assertRaises(ValidationError):
            apply_profile(self.owner, self.employee, {"employee_state": "Baja", "email": None})

    def test_reactivation_preserves_independent_system_account_disable(self):
        self.owner.activo = False
        self.owner.save()
        self.assertEqual(self.change("Baja").status_code, 200)
        self.assertEqual(self.change("Activo").status_code, 200)
        self.owner.refresh_from_db()
        self.assertFalse(self.owner.activo)

    def test_audit_failure_rolls_back_employee_change(self):
        with patch("empleados.views.record", side_effect=RuntimeError("synthetic audit failure")):
            with self.assertRaises(RuntimeError):
                self.change("Baja")
        self.assertEqual(EmpleadoLegacy.objects.get(pk=self.employee.pk).estado, "Activo")

    def test_status_applies_to_all_accounts_linked_to_employee(self):
        other_account = self.make_user("same-employee-account", "recursos_humanos", self.employee.pk)
        SesionUsuario.objects.create(id="synthetic-other-session", usuario=other_account, iniciada_en=timezone.now(), ultima_actividad=timezone.now())
        self.assertEqual(self.change("Baja").status_code, 200)
        self.assertIsNotNone(SesionUsuario.objects.get(pk="synthetic-other-session").cerrada_en)

    def test_additional_hr_role_is_allowed_but_individual_denial_is_respected(self):
        dual = self.make_user("dual-status", "gerencia")
        UsuarioRol.objects.create(usuario=dual, rol=self.roles["recursos_humanos"], creado_en=timezone.now())
        self.login(dual)
        self.assertEqual(self.change("Baja").status_code, 200)
        PermisoUsuario.objects.create(usuario=dual, modulo="empleados", accion="consultar", permitido=True, actualizado_en=timezone.now())
        self.login(dual)
        self.assertEqual(self.change("Activo").status_code, 403)

    def test_hr_cannot_disable_own_employee_record(self):
        self.hr.empleado_id = self.employee.pk
        self.hr.save()
        self.login(self.hr)
        self.assertEqual(self.change("Baja").status_code, 403)

    def test_inactive_blocks_login_and_existing_sessions_without_calling_it_a_dismissal(self):
        employee_client=APIClient(enforce_csrf_checks=True)
        self.assertEqual(self.password_login(employee_client).status_code,200)
        sid=employee_client.session['sesion_id']
        self.assertEqual(self.change('Inactivo').status_code,200)
        self.assertIsNotNone(SesionUsuario.objects.get(pk=sid).cerrada_en)
        result=employee_client.get('/api/v1/dashboard')
        self.assertEqual(result.status_code,403)
        self.assertIn('inactiva',result.json()['message'])
        self.assertNotIn('dado de baja',result.json()['message'])
        self.assertEqual(self.password_login(APIClient(enforce_csrf_checks=True)).status_code,403)
        self.assertEqual(self.change('Activo').status_code,200)
        self.assertEqual(self.password_login(employee_client).status_code,200)

    def test_inactive_unassigned_employees_can_be_found_explicitly(self):
        self.employee.empresa_id=None
        self.employee.save()
        self.change('Inactivo')
        self.assertEqual(self.client.get('/api/v1/employees?state=Inactivo').json()['total'],0)
        result=self.client.get('/api/v1/employees?state=Inactivo&include_unassigned=true').json()
        self.assertEqual([row['id'] for row in result['items']],[self.employee.pk])
