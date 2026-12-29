from unittest.mock import patch
from django.utils import timezone
from core.testing import OfflineTestCase
from administracion.models import Auditoria, SesionUsuario
from licencias.models import EmpleadoLegacy, EmpleadoSupervisor
from licencias.supervision import supervisor_users
from notificaciones.models import Notificacion
from perfil.models import Empresa
from usuarios.models import UsuarioRol, PermisoUsuario
from .notifications import HR_NOTICE, EMPLOYEE_NOTICE


class SupervisorLossTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.company = Empresa.objects.create(nombre='Oeste')
        EmpleadoLegacy.objects.update(empresa_id=self.company.pk)
        self.employee.supervisor_id = self.other_employee.pk
        self.employee.save(update_fields=['supervisor_id'])
        self.login(self.hr)

    def disable(self, employee=None):
        employee = employee or self.other_employee
        return self.client.patch(f'/api/v1/employees/{employee.pk}/employment-status',
            {'estado': 'Inactivo', 'fecha_egreso': '2026-12-28'}, format='json', **self.headers)

    def notices(self):
        return Notificacion.objects.filter(tipo__in=[EMPLOYEE_NOTICE, HR_NOTICE])

    def test_direct_supervisor_loss_notifies_employee_and_hr_and_is_not_repeated(self):
        original_assignment = self.employee.supervisor_id
        result = self.disable()
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(set(self.notices().values_list('usuario_id', 'tipo')), {(self.owner.pk, EMPLOYEE_NOTICE), (self.hr.pk, HR_NOTICE)})
        self.assertFalse(supervisor_users(self.employee.pk).exists())
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.supervisor_id, original_assignment)
        self.assertEqual(self.disable().status_code, 200)
        self.assertEqual(self.notices().count(), 2)
        self.login(self.owner)
        notice = next(item for item in self.client.get('/api/v1/notifications').json() if item['kind'] == EMPLOYEE_NOTICE)
        self.assertIn('no tenés un supervisor disponible', notice['message'])
        self.assertEqual(notice['target_url'], '/perfil')
        self.login(self.hr)
        notice = next(item for item in self.client.get('/api/v1/notifications').json() if item['kind'] == HR_NOTICE)
        self.assertEqual(notice['target_url'], f'/nomina?employee={self.employee.pk}&employee_view=supervisor')

    def test_all_employee_accounts_receive_notice_and_inactive_employees_do_not(self):
        additional = self.make_user('additional-person', 'empleado', self.employee.pk)
        inactive = EmpleadoLegacy.objects.create(nombre_apellido='Inactiva sintética', dni='INACTIVE-SYNTH', estado='Inactivo', supervisor_id=self.other_employee.pk)
        self.make_user('inactive-synthetic', 'empleado', inactive.pk)
        self.assertEqual(self.disable().status_code, 200)
        self.assertEqual(set(self.notices().filter(tipo=EMPLOYEE_NOTICE).values_list('usuario_id', flat=True)), {self.owner.pk, additional.pk})
        self.assertFalse(self.notices().filter(referencia_id=inactive.pk).exists())

    def test_no_personal_account_still_notifies_hr(self):
        self.owner.activo = False
        self.owner.save(update_fields=['activo'])
        self.assertEqual(self.disable().status_code, 200)
        self.assertEqual(list(self.notices().values_list('usuario_id', 'tipo')), [(self.hr.pk, HR_NOTICE)])

    def test_no_enabled_supervisor_account_still_reports_loss_of_the_assigned_person(self):
        self.other.activo = False
        self.other.save(update_fields=['activo'])
        self.assertEqual(self.disable().status_code, 200)
        self.assertEqual(self.notices().count(), 2)

    def shared(self):
        self.employee.supervisor_id = None
        self.employee.save(update_fields=['supervisor_id'])
        self.owner.empleado2_id = 1001
        self.owner.save(update_fields=['empleado2_id'])
        self.other.empleado2_id = 1002
        self.other.save(update_fields=['empleado2_id'])
        second = EmpleadoLegacy.objects.create(nombre_apellido='Segundo supervisor sintético', dni='SECOND-SYNTH', estado='Activo', empresa_id=self.company.pk)
        account = self.make_user('second-supervisor', 'empleado', second.pk)
        account.empleado2_id = 1003
        account.save(update_fields=['empleado2_id'])
        for source in [1002, 1003]:
            EmpleadoSupervisor.objects.create(empleado2_id=1001, supervisor_empleado2_id=source, activo=True)
        return second

    def test_shared_supervision_only_notifies_when_the_last_available_supervisor_leaves(self):
        second = self.shared()
        self.assertEqual(self.disable().status_code, 200)
        self.assertFalse(self.notices().exists())
        self.assertEqual(set(supervisor_users(self.employee.pk).values_list('empleado_id', flat=True)), {second.pk})
        self.assertEqual(self.disable(second).status_code, 200)
        self.assertEqual(self.notices().count(), 2)
        self.assertEqual(self.disable(second).status_code, 200)
        self.assertEqual(self.notices().count(), 2)

    def test_manual_assignment_takes_precedence_over_shared_source(self):
        second = self.shared()
        self.employee.supervisor_id = second.pk
        self.employee.save(update_fields=['supervisor_id'])
        self.assertEqual(self.disable().status_code, 200)
        self.assertFalse(self.notices().exists())

    def test_additional_hr_role_receives_notice_but_individual_deny_and_inactive_accounts_do_not(self):
        dual = self.make_user('dual-hr-loss', 'gerencia')
        UsuarioRol.objects.create(usuario=dual, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        denied = self.make_user('denied-hr-loss', 'recursos_humanos')
        PermisoUsuario.objects.create(usuario=denied, modulo='empleados', accion='consultar', permitido=False, actualizado_en=timezone.now())
        disabled = self.make_user('disabled-hr-loss', 'recursos_humanos')
        disabled.activo = False
        disabled.save(update_fields=['activo'])
        self.assertEqual(self.disable().status_code, 200)
        self.assertEqual(set(self.notices().filter(tipo=HR_NOTICE).values_list('usuario_id', flat=True)), {self.hr.pk, dual.pk})

    def test_hr_company_scope_is_enforced_on_creation_and_later_history_reads(self):
        pcm = Empresa.objects.create(nombre='PCM')
        self.employee.empresa_id = pcm.pk
        self.employee.save(update_fields=['empresa_id'])
        restricted = self.make_user('restricted-hr-loss', 'recursos_humanos')
        with self.settings(LIMITED_MANAGEMENT_USERS=(restricted.usuario,)):
            self.assertEqual(self.disable().status_code, 200)
            self.assertFalse(self.notices().filter(usuario_id=restricted.pk).exists())
        with self.settings(LIMITED_MANAGEMENT_USERS=(self.hr.usuario,)):
            result = self.client.get('/api/v1/notifications/history').json()
            self.assertFalse(any(item['kind'] == HR_NOTICE for item in result['items']))

    def test_notification_failure_rolls_back_state_dates_sessions_and_audit(self):
        SesionUsuario.objects.create(id='loss-session', usuario=self.other, iniciada_en=timezone.now(), ultima_actividad=timezone.now())
        with patch('empleados.notifications.Notificacion.objects.create', side_effect=RuntimeError('synthetic failure')):
            with self.assertRaises(RuntimeError):
                self.disable()
        self.other_employee.refresh_from_db()
        self.assertEqual(self.other_employee.estado, 'Activo')
        self.assertIsNone(self.other_employee.fecha_egreso)
        self.assertIsNone(SesionUsuario.objects.get(pk='loss-session').cerrada_en)
        self.assertFalse(self.notices().exists())
        self.assertFalse(Auditoria.objects.filter(accion__in=['movimiento_laboral', 'empleado_inactivo']).exists())

    def test_reentry_does_not_erase_notifications_but_future_exit_is_a_new_event(self):
        self.assertEqual(self.disable().status_code, 200)
        url = f'/api/v1/employees/{self.other_employee.pk}/employment-status'
        self.assertEqual(self.client.patch(url, {'estado': 'Activo', 'fecha_reingreso': '2026-12-29'}, format='json', **self.headers).status_code, 200)
        self.assertEqual(self.notices().count(), 2)
        self.assertTrue(supervisor_users(self.employee.pk).exists())
        self.assertEqual(self.client.patch(url, {'estado': 'Inactivo', 'fecha_egreso': '2026-12-30'}, format='json', **self.headers).status_code, 200)
        self.assertEqual(self.notices().count(), 4)
