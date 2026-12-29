from datetime import date
from decimal import Decimal
from io import BytesIO
from unittest.mock import patch

from django.utils import timezone
from openpyxl import load_workbook

from administracion.models import Auditoria
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import SolicitudLicencia, TipoLicencia
from notificaciones.models import Notificacion
from perfil.models import Empresa, Sector
from tramites.models import ConstanciaVacaciones
from tramites.vacations import capture
from usuarios.models import PermisoUsuario, UsuarioRol
from .models import MovimientoVacaciones, SaldoVacaciones
from .services import summary


class ManualVacationTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.company = Empresa.objects.create(nombre='Oeste')
        self.sector = Sector.objects.create(nombre='Sistemas')
        for employee in [self.employee, self.other_employee]:
            employee.empresa_id, employee.sector_id = self.company.pk, self.sector.pk
            employee.fecha_ingreso, employee.plaza = date(2010, 1, 1), 'Mendoza'
            employee.save()
        self.source = Empleado.objects.create(nombre='Persona sintética', numero_legajo='SOURCE')
        self.owner.empleado2_id = self.source.pk
        self.owner.save()
        for year in [2026, 2027]:
            SaldoVacaciones.objects.create(empleado=self.source, periodo=year, antiguedad_meses=150, dias_correspondientes=28,
                saldo_base=15, ajustes=0, saldo_disponible=15, origen='EXCEL')
        self.kind = TipoLicencia.objects.create(nombre='Vacaciones', activo=True)
        self.login(self.hr)

    def register(self, **changes):
        return self.post('/api/v1/vacations/manual', {'employee_id': self.employee.pk, 'date_from': '2026-12-28', 'date_to': '2027-01-05', **changes})

    def test_rrhh_records_approved_without_supervisor_account_or_approval_and_uses_start_year(self):
        with patch('vacaciones.views.supervisor_users', side_effect=AssertionError('No debe consultar supervisores')):
            result = self.register()
        self.assertEqual(result.status_code, 201, result.content)
        item = SolicitudLicencia.objects.get(pk=result.json()['id'])
        self.assertEqual((item.estado, item.estado_supervisor, item.aprobado_por), ('Aprobada', 'No requerido', self.hr.pk))
        self.assertIsNotNone(item.fecha_resolucion)
        self.assertIsNone(item.supervisor_resuelto_por)
        self.assertEqual(item.fecha_hasta, date(2027, 1, 6))
        self.assertEqual(item.cantidad_dias, 9)
        totals = summary(self.employee, self.source, 2026)
        self.assertEqual(totals['current_balance'], 6)
        self.assertEqual(totals['reserved_days'], 0)
        self.assertEqual(summary(self.employee, self.source, 2027)['current_balance'], 15)
        self.assertEqual(Auditoria.objects.filter(modulo='vacaciones', accion='registro_manual').count(), 1)
        self.assertEqual(ConstanciaVacaciones.objects.get(licencia_id=item.pk).datos['registration']['mode'], 'manual')
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.owner.pk).exists())
        self.assertFalse(Notificacion.objects.exclude(usuario_id=self.owner.pk).exists())

    def test_personal_request_uses_same_plan_but_still_requires_supervisor(self):
        self.login(self.owner)
        result = self.post('/api/v1/vacations/requests', {'date_from': '2026-12-28', 'date_to': '2027-01-05'})
        self.assertEqual(result.status_code, 201, result.content)
        self.assertEqual(result.json()['status'], 'Pendiente')
        self.assertEqual(result.json()['supervisor_status'], 'Sin asignar')
        self.assertEqual(result.json()['date_to'], '2027-01-06')
        self.assertEqual(result.json()['vacation_details']['calculation']['return_date'], '2027-01-07')

    def test_preview_is_read_only_and_matches_saved_dates(self):
        result = self.client.get('/api/v1/vacations/preview?date_from=2026-12-28&date_to=2027-01-05')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()['return_date'], '2027-01-07')
        self.assertFalse(SolicitudLicencia.objects.exists())
        self.assertFalse(ConstanciaVacaciones.objects.exists())
        self.assertFalse(Notificacion.objects.exists())
        self.assertEqual(self.register().json()['vacation_details']['calculation'], result.json())

    def test_duplicate_overlap_and_extended_holiday_dates_are_checked(self):
        self.assertEqual(self.register().status_code, 201)
        for start, end in [('2026-12-28', '2027-01-05'), ('2027-01-06', '2027-01-06')]:
            result = self.register(date_from=start, date_to=end)
            self.assertEqual(result.status_code, 400)
            self.assertIn('superpone', str(result.data))
        self.assertEqual(SolicitudLicencia.objects.count(), 1)

    def test_pending_reservations_and_historical_dates_are_respected(self):
        SolicitudLicencia.objects.create(empleado=self.employee, tipo_licencia=self.kind, fecha_desde=date(2026, 2, 1), fecha_hasta=date(2026, 2, 10), cantidad_dias=10, estado='Pendiente', estado_supervisor='Pendiente', creado_en=timezone.now())
        self.assertEqual(self.register().status_code, 400)
        SolicitudLicencia.objects.all().delete()
        MovimientoVacaciones.objects.create(empleado=self.source, tipo='GOCE', fecha_desde=date(2027, 1, 6), fecha_hasta=date(2027, 1, 8), dias=3, origen='EXCEL', referencia_origen='synthetic', creado_en=timezone.now())
        self.assertEqual(self.register().status_code, 400)

    def test_same_sector_policy_and_before_ingress_checks_apply(self):
        self.employee.sector_id = Sector.objects.create(nombre='Producción').pk
        self.employee.save()
        result = self.register()
        self.assertEqual(result.status_code, 400)
        self.assertIn('noviembre o diciembre', str(result.data))
        self.employee.sector_id = self.sector.pk
        self.employee.fecha_ingreso = date(2027, 1, 1)
        self.employee.save()
        self.assertEqual(self.register().status_code, 400)

    def test_inactive_missing_or_out_of_scope_employee_cannot_be_registered(self):
        self.employee.estado = 'Inactivo'
        self.employee.save()
        self.assertEqual(self.register().status_code, 400)
        self.assertEqual(self.register(employee_id=2147483647).status_code, 404)
        self.employee.estado = 'Activo'
        self.employee.plaza = 'Salta'
        self.employee.save()
        self.manager = self.make_user('scoped-hr', 'gerencia')
        UsuarioRol.objects.create(usuario=self.manager, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        self.login(self.manager)
        result = self.post('/api/v1/vacations/manual?plazas=mendoza', {'employee_id': self.employee.pk, 'date_from': '2027-01-10', 'date_to': '2027-01-12'})
        self.assertEqual(result.status_code, 404)

    def test_employee_gerencia_and_forged_permission_never_enable_manual_registration(self):
        manager = self.make_user('manager-manual', 'gerencia')
        for user in [self.owner, manager]:
            PermisoUsuario.objects.create(usuario=user, modulo='vacaciones', accion='crear', permitido=True, actualizado_en=timezone.now())
            self.login(user)
            self.assertEqual(self.register().status_code, 403)
            self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_register_vacations'])
        self.assertFalse(SolicitudLicencia.objects.exists())

    def test_additional_hr_role_and_administrator_can_register_but_not_self(self):
        user = self.make_user('dual-manual', 'gerencia')
        UsuarioRol.objects.create(usuario=user, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        self.login(user)
        self.assertEqual(self.register().status_code, 201)
        admin = self.make_user('admin-manual', 'administrador', self.other_employee.pk)
        self.login(admin)
        self.assertEqual(self.register(employee_id=self.other_employee.pk, date_from='2027-01-10', date_to='2027-01-12').status_code, 403)

    def test_explicit_restriction_csrf_and_atomic_rollback(self):
        self.assertEqual(self.client.post('/api/v1/vacations/manual', {}, format='json').status_code, 403)
        with patch('vacaciones.views.record', side_effect=RuntimeError('Auditoría sintética')):
            with self.assertRaises(RuntimeError):
                self.register()
        self.assertFalse(SolicitudLicencia.objects.exists())
        self.assertFalse(ConstanciaVacaciones.objects.exists())
        self.assertFalse(Notificacion.objects.exists())
        PermisoUsuario.objects.create(usuario=self.hr, modulo='vacaciones', accion='consultar', permitido=True, actualizado_en=timezone.now())
        PermisoUsuario.objects.create(usuario=self.hr, modulo='vacaciones', accion='crear', permitido=False, actualizado_en=timezone.now())
        self.assertEqual(self.register().status_code, 403)
        self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_register_vacations'])

    def test_forged_days_state_supervisor_and_employee_dates_are_not_trusted(self):
        result = self.register(days=1, status='Pendiente', supervisor_id=self.other_employee.pk, date_to='2027-01-05')
        self.assertEqual(result.status_code, 201)
        item = SolicitudLicencia.objects.get(pk=result.json()['id'])
        self.assertEqual(item.cantidad_dias, Decimal(9))
        self.assertEqual(item.estado, 'Aprobada')
        self.assertEqual(item.estado_supervisor, 'No requerido')

    def test_archived_calculation_survives_later_capture_and_later_calendar_changes(self):
        item = SolicitudLicencia.objects.get(pk=self.register().json()['id'])
        before = ConstanciaVacaciones.objects.get(licencia_id=item.pk).datos
        with patch('vacaciones.holidays.calendar', side_effect=AssertionError('No recalcular registros guardados')):
            capture(item)
            listed = self.client.get('/api/v1/vacations/requests').json()[0]
            self.assertEqual(listed['vacation_details']['calculation']['return_date'], '2027-01-07')
            self.assertEqual(capture(item).datos['calculation'], before['calculation'])
        self.assertEqual(ConstanciaVacaciones.objects.filter(licencia_id=item.pk).count(), 1)

    def test_manual_row_and_return_date_appear_in_calendar_excel_and_certificate(self):
        item = self.register().json()['id']
        calendar = self.client.get('/api/v1/vacations/calendar?year=2027&month=1').json()
        self.assertEqual(calendar['events'][0]['date_to'], '2027-01-06')
        response = self.client.get('/api/v1/vacations/export?year=2026')
        workbook = load_workbook(BytesIO(response.content))
        row = list(workbook['Solicitudes'].values)[1]
        self.assertEqual(row[-3].date(), date(2027, 1, 7))
        self.assertEqual(row[-2:], (1, 'Manual RRHH'))
        workbook.close()
        response = self.post(f'/api/v1/vacations/requests/{item}/certificate', {})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'application/pdf')

    def test_legacy_rows_are_not_retroactively_extended(self):
        old = SolicitudLicencia.objects.create(empleado=self.employee, tipo_licencia=self.kind, fecha_desde=date(2026, 12, 28), fecha_hasta=date(2027, 1, 5), cantidad_dias=9, estado='Aprobada', estado_supervisor='Aprobada', creado_en=timezone.now())
        listed = self.client.get('/api/v1/vacations/requests').json()[0]
        self.assertEqual(listed['date_to'], '2027-01-05')
        self.assertIsNone(listed['vacation_details']['calculation'])
        old.refresh_from_db()
        self.assertEqual(old.fecha_hasta, date(2027, 1, 5))
