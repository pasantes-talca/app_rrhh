from django.utils import timezone
from core.testing import OfflineTestCase
from usuarios.models import PermisoUsuario
from .eligibility import operator_employee_ids
from .models import HoraExtra


class OvertimeEligibilityTests(OfflineTestCase):
    def submit(self, **extra):
        return self.post('/api/v1/overtime', {'date':str(timezone.localdate()), 'hours':'1', **extra})

    def test_default_denies_unverified_employee_even_with_operator_name_or_job(self):
        self.employee.nombre_apellido = 'Operario de Producción'
        self.employee.categoria = 'Operario'
        self.employee.save()
        self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_request_overtime'])
        self.assertEqual(self.client.get('/api/v1/overtime').status_code, 403)
        self.assertEqual(self.submit(employee_id=105).status_code, 403)
        self.assertFalse(HoraExtra.objects.exists())

    def test_verified_employee_submits_only_for_own_master_record(self):
        with self.settings(OVERTIME_TEST_OPERATOR_IDS=(self.employee.pk,)):
            self.assertTrue(self.client.get('/api/v1/auth/me').json()['can_request_overtime'])
            response = self.submit(employee_id=self.other_employee.pk)
            self.assertEqual(response.status_code, 201, response.content)
            self.assertEqual(response.json()['employee_id'], self.employee.pk)
            self.login(self.other)
            self.assertEqual(self.submit().status_code, 403)
            self.assertEqual(self.client.get('/api/v1/overtime').status_code, 403)

    def test_supervising_someone_does_not_grant_operator_access(self):
        self.other_employee.supervisor_id = self.employee.pk
        self.other_employee.save()
        self.assertTrue(self.client.get('/api/v1/auth/me').json()['can_supervise'])
        self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_request_overtime'])
        self.assertEqual(self.submit().status_code, 403)

    def test_hr_admin_keep_management_but_cannot_submit_as_operators(self):
        for user in (self.hr, self.make_user('admin','administrador')):
            self.login(user)
            self.assertEqual(self.client.get('/api/v1/overtime').status_code, 200)
            self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_request_overtime'])
            self.assertEqual(self.submit().status_code, 403)

    def test_explicit_user_permissions_still_restrict_verified_operator(self):
        with self.settings(OVERTIME_TEST_OPERATOR_IDS=(self.employee.pk,)):
            PermisoUsuario.objects.create(usuario=self.owner, modulo='horas_extra', accion='crear', permitido=False, actualizado_en=timezone.now())
            self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_request_overtime'])
            self.assertEqual(self.submit().status_code, 403)

    def test_unlinked_account_and_source_only_account_do_not_inherit_access(self):
        self.owner.empleado_id = None
        self.owner.empleado2_id = self.employee.pk
        self.owner.save()
        with self.settings(OVERTIME_TEST_OPERATOR_IDS=(self.employee.pk,)):
            self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_request_overtime'])
            self.assertEqual(self.submit().status_code, 403)

    def test_roster_contains_exactly_the_45_verified_operators_not_an_inactive_namesake(self):
        ids = operator_employee_ids()
        self.assertEqual(len(ids),45)
        self.assertTrue({92,82,112,516}.issubset(ids))
        self.assertNotIn(605,ids)
