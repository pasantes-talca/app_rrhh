from unittest.mock import patch
from datetime import date
from django.utils import timezone
from rest_framework.test import APIClient
from core.testing import OfflineTestCase
from administracion.models import Auditoria, SesionUsuario
from usuarios.models import Usuario, UsuarioRol, PermisoUsuario
from licencias.models import EmpleadoLegacy
from perfil.services import apply_profile
from rest_framework.exceptions import ValidationError


class EmploymentStatusTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.url = f"/api/v1/employees/{self.employee.pk}/employment-status"
        self.login(self.hr)

    def change(self, estado, **data):
        return self.client.patch(self.url, {"estado": estado, **({'fecha_egreso': '2026-12-28'} if estado in ['Baja', 'Inactivo'] else {'fecha_reingreso': '2026-12-29'} if estado == 'Activo' else {}), **data}, format="json", **self.headers)

    def test_exit_date_is_required_and_invalid_dates_do_not_change_employee_or_sessions(self):
        SesionUsuario.objects.create(id='exit-date-test', usuario=self.owner, iniciada_en=timezone.now(), ultima_actividad=timezone.now())
        for extra in [{}, {'fecha_egreso': None}, {'fecha_egreso': ''}, {'fecha_egreso': 'invalid'}, {'fecha_egreso': '2026-02-30'}]:
            with self.subTest(extra=extra):
                response = self.client.patch(self.url, {'estado': 'Baja', **extra}, format='json', **self.headers)
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn('fecha_egreso', response.data)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, 'Activo')
        self.assertIsNone(self.employee.fecha_egreso)
        self.assertIsNone(self.employee.actualizado_en)
        self.assertIsNone(SesionUsuario.objects.get(pk='exit-date-test').cerrada_en)
        self.assertFalse(Auditoria.objects.filter(accion='empleado_baja').exists())

    def test_exit_date_is_saved_in_master_employee_and_returned_in_record(self):
        self.employee.fecha_ingreso = date(2020, 2, 1)
        self.employee.fecha_nacimiento = date(1990, 1, 2)
        self.employee.save(update_fields=['fecha_ingreso', 'fecha_nacimiento'])
        result = self.change('Baja', fecha_egreso='2026-11-30')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['fecha_egreso'], '2026-11-30')
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, 'Inactivo')
        self.assertEqual(self.employee.fecha_egreso, date(2026, 11, 30))
        self.assertEqual(self.employee.fecha_ingreso, date(2020, 2, 1))
        self.assertEqual(self.employee.fecha_nacimiento, date(1990, 1, 2))
        self.assertIsNotNone(self.employee.actualizado_en)
        self.assertEqual(self.client.get(f'/api/v1/employees/{self.employee.pk}').json()['fecha_egreso'], '2026-11-30')
        self.assertEqual(self.client.get(f'/api/v1/employees/{self.employee.pk}/edit').json()['values']['employee_data']['fecha_egreso'], '2026-11-30')

    def test_exit_date_cannot_precede_start_date_but_can_equal_it(self):
        self.employee.fecha_ingreso = date(2026, 12, 1)
        self.employee.save(update_fields=['fecha_ingreso'])
        invalid = self.change('Baja', fecha_egreso='2026-11-30')
        self.assertEqual(invalid.status_code, 400, invalid.data)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, 'Activo')
        self.assertIsNone(self.employee.fecha_egreso)
        self.assertFalse(Auditoria.objects.filter(accion='empleado_baja').exists())
        self.assertEqual(self.change('Baja', fecha_egreso='2026-12-01').status_code, 200)

    def test_reentry_archives_previous_exit_and_preserves_original_entry(self):
        self.assertEqual(self.change('Baja', fecha_egreso='2026-10-15').status_code, 200)
        result = self.change('Activo', fecha_reingreso='2026-11-01')
        self.assertEqual(result.status_code, 200, result.data)
        self.employee.refresh_from_db()
        self.assertIsNone(self.employee.fecha_egreso)
        self.assertIsNone(self.employee.fecha_ingreso)
        self.assertEqual(result.data['fecha_reingreso'], '2026-11-01')
        self.assertEqual(result.data['historial_laboral'][-1]['egreso_anterior'], '2026-10-15')
        self.assertEqual(self.change('Activo', fecha_egreso='2026-10-16').status_code, 400)

    def test_correcting_exit_date_while_already_discharged_is_explicit_and_idempotent(self):
        self.assertEqual(self.change('Baja', fecha_egreso='2026-10-15').status_code, 200)
        self.assertEqual(self.change('Baja', fecha_egreso='2026-10-16').status_code, 200)
        self.employee.refresh_from_db()
        updated = self.employee.actualizado_en
        self.assertEqual(self.employee.fecha_egreso, date(2026, 10, 16))
        self.assertEqual(Auditoria.objects.filter(accion='empleado_inactivo').count(), 1)
        self.assertEqual(Auditoria.objects.filter(accion='fecha_egreso_actualizada').count(), 1)
        self.assertEqual(self.change('Baja', fecha_egreso='2026-10-16').status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.actualizado_en, updated)
        self.assertEqual(Auditoria.objects.filter(accion='fecha_egreso_actualizada').count(), 1)

    def password_login(self, client, password="Synthetic!2026"):
        csrf = client.get("/api/v1/auth/csrf").json()["csrf_token"]
        return client.post("/api/v1/auth/login", {"username": self.owner.usuario, "password": password},
                           format="json", HTTP_X_CSRF_TOKEN=csrf, HTTP_ORIGIN="http://localhost:5173")

    def test_hr_can_disable_and_reactivate_without_changing_account_or_password(self):
        original_password = Usuario.objects.get(pk=self.owner.pk).password
        self.assertEqual(self.change("Baja").status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, "Inactivo")
        blocked = APIClient(enforce_csrf_checks=True)
        response = self.password_login(blocked)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["detail"], "employee_inactive")
        self.assertIn("inactiva", response.json()["message"])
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
        self.assertIsNone(EmpleadoLegacy.objects.get(pk=self.employee.pk).fecha_egreso)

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
