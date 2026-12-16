"""Autogestión de RRHH y doble aprobación, sin tocar bases corporativas."""
from datetime import date

from core.testing import OfflineTestCase
from licencias.models import SolicitudLicencia, TipoLicencia
from notificaciones.models import Notificacion
from perfil.models import Empresa
from usuarios.models import UsuarioRol
from django.utils import timezone


class PersonalRequestWorkflowTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        west = Empresa.objects.create(nombre='Oeste')
        self.employee.empresa_id = west.pk
        self.employee.fecha_ingreso = date(2020, 1, 1)
        self.employee.supervisor_id = self.other_employee.pk
        self.employee.save()
        self.other_employee.empresa_id = west.pk
        self.other_employee.save()
        self.hr.empleado_id = self.employee.pk
        self.hr.save()
        self.reviewer = self.make_user('otra-rrhh', 'recursos_humanos')
        self.leave = TipoLicencia.objects.create(nombre='Licencia sintética', activo=True)
        self.vacation = TipoLicencia.objects.create(nombre='Vacaciones', activo=True)

    def submit(self, vacation=False):
        self.login(self.hr)
        data = {'date_from': '2027-01-10', 'date_to': '2027-01-11'}
        if not vacation:
            data.update(type_id=self.leave.pk, days=2)
        response = self.post('/api/v1/vacations/requests' if vacation else '/api/v1/licenses/upload', data)
        self.assertEqual(response.status_code, 201, response.content)
        return SolicitudLicencia.objects.get(pk=response.json()['id'])

    def decide(self, item, user, stage, decision='Aprobada', vacation=False):
        self.login(user)
        prefix = '/api/v1/vacations/requests' if vacation and stage == 'hr' else '/api/v1/licenses'
        return self.post(f'{prefix}/{item.pk}/{stage}-resolution', {'decision': decision})

    def test_hr_requests_own_leave_and_vacation_supervisor_then_other_hr(self):
        for vacation in (False, True):
            with self.subTest(vacation=vacation):
                item = self.submit(vacation)
                self.assertEqual(item.empleado_id, self.hr.empleado_id)
                self.assertEqual(set(Notificacion.objects.filter(referencia_id=item.pk,
                    referencia_tipo='license_supervisor').values_list('usuario_id', flat=True)), {self.other.pk})
                for decision in ('Aprobada', 'Rechazada'):
                    self.assertEqual(self.decide(item, self.reviewer, 'hr', decision, vacation).status_code, 409)
                self.assertEqual(self.decide(item, self.hr, 'supervisor').status_code, 403)
                self.assertEqual(self.decide(item, self.other, 'supervisor').status_code, 200)
                item.refresh_from_db()
                self.assertEqual((item.estado, item.estado_supervisor), ('Pendiente', 'Aprobada'))
                self.assertTrue(Notificacion.objects.filter(usuario_id=self.reviewer.pk,
                    referencia_tipo='license_hr', referencia_id=item.pk).exists())
                self.assertFalse(Notificacion.objects.filter(usuario_id=self.hr.pk,
                    referencia_tipo='license_hr', referencia_id=item.pk).exists())
                self.assertEqual(self.decide(item, self.hr, 'hr', vacation=vacation).status_code, 403)
                self.assertEqual(self.decide(item, self.reviewer, 'hr', vacation=vacation).status_code, 200)
                item.refresh_from_db()
                self.assertEqual(item.estado, 'Aprobada')
                self.assertEqual(set(Notificacion.objects.filter(referencia_id=item.pk,
                    referencia_tipo='license').values_list('usuario_id', flat=True)), {self.owner.pk, self.hr.pk, self.other.pk})

    def test_supervisor_vacation_list_and_buttons_only_for_direct_team(self):
        item = self.submit(True)
        stranger = self.make_user('ajeno', 'empleado')
        self.login(stranger)
        self.assertEqual(self.client.get('/api/v1/vacations/requests?scope=all').json(), [])
        self.login(self.other)
        self.assertTrue(self.client.get('/api/v1/auth/me').json()['can_supervise'])
        rows = self.client.get('/api/v1/vacations/requests?scope=all').json()
        self.assertEqual([row['id'] for row in rows], [item.pk])
        self.assertTrue(rows[0]['can_supervisor_resolve'])
        self.assertFalse(rows[0]['can_hr_resolve'])
        self.assertEqual(self.client.get('/api/v1/vacations/people').status_code, 403)
        self.assertEqual(self.client.get('/api/v1/vacations/calendar?year=2027&month=1&scope=all').json()['events'][0]['key'], f'request-{item.pk}')

    def test_rrhh_own_list_ignores_management_filters_and_separates_vacations(self):
        mine = self.submit()
        vacation = self.submit(True)
        foreign = SolicitudLicencia.objects.create(empleado=self.other_employee, tipo_licencia=self.leave,
            fecha_desde=date(2027, 1, 5), fecha_hasta=date(2027, 1, 5), estado='Pendiente',
            estado_supervisor='Pendiente', creado_en=timezone.now())
        UsuarioRol.objects.create(usuario=self.hr, rol=self.roles['gerencia'], creado_en=timezone.now())
        self.login(self.hr)
        self.assertEqual([row['id'] for row in self.client.get('/api/v1/licenses?scope=mine&company=oelsa').json()], [mine.pk])
        self.assertEqual([row['id'] for row in self.client.get('/api/v1/vacations/requests?scope=mine&company=oelsa').json()], [vacation.pk])
        self.assertEqual(self.client.get('/api/v1/licenses?scope=team&company=oelsa').json(), [])
        self.assertIn(foreign.pk, [row['id'] for row in self.client.get('/api/v1/licenses?scope=team').json()])

    def test_no_supervisor_never_becomes_automatic_approval_in_either_module(self):
        self.employee.supervisor_id = None
        self.employee.save()
        for vacation in (False, True):
            item = self.submit(vacation)
            self.assertEqual(item.estado_supervisor, 'Sin asignar')
            for decision in ('Aprobada', 'Rechazada'):
                self.assertEqual(self.decide(item, self.reviewer, 'hr', decision, vacation).status_code, 409)

    def test_supervisor_without_enabled_account_notifies_hr_not_skip(self):
        self.other.activo = False
        self.other.save()
        item = self.submit(True)
        self.assertEqual(item.estado_supervisor, 'Pendiente')
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.reviewer.pk,
            referencia_tipo='license_no_supervisor', referencia_id=item.pk).exists())
        self.assertEqual(self.decide(item, self.reviewer, 'hr', vacation=True).status_code, 409)
