from datetime import date
from decimal import Decimal
from unittest.mock import patch
from django.core.files.uploadedfile import SimpleUploadedFile

from django.utils import timezone
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import TipoLicencia, SolicitudLicencia, EmpleadoSupervisor
from perfil.models import Empresa
from usuarios.models import UsuarioRol, PermisoUsuario
from .models import SaldoVacaciones, MovimientoVacaciones


class VacationManagementTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        company = Empresa.objects.create(nombre="Oeste")
        self.employee.empresa_id = company.pk
        self.other_employee.empresa_id = company.pk
        self.employee.fecha_ingreso=date(2020,1,1)
        self.employee.save()
        self.other_employee.fecha_ingreso=date(2020,1,1)
        self.other_employee.save()
        self.kind=TipoLicencia.objects.create(nombre='Vacaciones',activo=True,requiere_adjunto=False)
        self.source=Empleado.objects.create(nombre='Persona',apellido='Sintetica',numero_legajo='SOURCE',fecha_ingreso=date(2020,1,1))
        self.owner.empleado2_id=self.source.pk
        self.owner.save()
        self.manager=self.make_user('manager','gerencia',self.other_employee.pk)
        for action in ('consultar', 'editar', 'exportar', 'crear'):
            PermisoUsuario.objects.create(usuario=self.manager, modulo='vacaciones', accion=action, permitido=True, actualizado_en=timezone.now())
        self.balance=SaldoVacaciones.objects.create(empleado=self.source,periodo=2027,antiguedad_meses=95,
            dias_correspondientes=21,saldo_base=10,ajustes=0,saldo_disponible=10,origen='EXCEL')

    def submit(self, **changes):
        return self.post('/api/v1/vacations/requests',{'date_from':'2027-01-10','date_to':'2027-01-12',**changes})

    def resolve(self, item, decision='Aprobada'):
        return self.post(f'/api/v1/vacations/requests/{item}/hr-resolution',{'decision':decision})

    def totals(self):
        return self.client.get('/api/v1/vacations/summary?year=2027').json()

    def supervisor_approved(self, item):
        # Estos casos prueban saldos y resolución final; el circuito completo
        # de supervisión real se verifica en test_personal_requests.
        SolicitudLicencia.objects.filter(pk=item).update(estado_supervisor='Aprobada')

    def test_employee_only_sees_own_and_cannot_query_another_balance(self):
        self.assertEqual(self.submit().status_code,201)
        self.login(self.other)
        self.assertEqual(self.client.get('/api/v1/vacations/requests?scope=all').json(),[])
        self.assertEqual(self.client.get('/api/v1/vacations/people').status_code,403)
        self.assertEqual(self.client.get(f'/api/v1/vacations/summary?year=2027&employee_id={self.employee.pk}').status_code,403)

    def test_management_approval_requires_explicit_rrhh_validation(self):
        item = self.submit().json()['id']
        self.manager.permisos_asignados.all().delete()
        self.login(self.manager)
        self.assertEqual(self.resolve(item).status_code, 403)

    def test_employee_saldo_and_pending_reservation(self):
        self.assertEqual(Decimal(str(self.totals()['current_balance'])),10)
        response=self.submit()
        self.assertEqual(response.status_code,201,response.content)
        self.assertEqual(Decimal(str(self.totals()['reserved_days'])),3)
        self.assertEqual(Decimal(str(self.totals()['available_to_request'])),7)

    def test_insufficient_balance_overlap_invalid_dates_and_forged_days(self):
        self.assertEqual(self.submit(date_to='2027-01-30').status_code,400)
        self.assertEqual(self.submit(date_to='2026-12-30').status_code,400)
        self.assertEqual(self.submit(date_from='2026-12-31',date_to='2027-01-02').status_code,400)
        response=self.submit(days=1,employee_id=self.other_employee.pk)
        self.assertEqual(response.status_code,201)
        self.assertEqual(Decimal(str(response.json()['days'])),3)
        self.assertEqual(response.json()['employee_id'],self.employee.pk)
        self.assertEqual(self.submit().status_code,400)

    def test_rrhh_and_gerencia_can_see_personnel_balance_and_approve(self):
        item=self.submit().json()['id']
        self.supervisor_approved(item)
        for user in [self.hr,self.manager]:
            self.login(user)
            self.assertEqual(len(self.client.get('/api/v1/vacations/people').json()),2)
            self.assertEqual(len(self.client.get('/api/v1/vacations/requests').json()),1)
            response=self.client.get(f'/api/v1/vacations/summary?year=2027&employee_id={self.employee.pk}')
            self.assertEqual(response.status_code,200)
        self.assertEqual(self.resolve(item).status_code,200)
        self.assertEqual(self.resolve(item).status_code,409)
        self.login(self.owner)
        self.assertEqual(Decimal(str(self.totals()['current_balance'])),7)
        self.assertEqual(Decimal(str(self.totals()['reserved_days'])),0)
        self.balance.refresh_from_db()
        self.assertEqual(self.balance.saldo_disponible,10)  # Original importado intacto.

    def test_rejection_releases_reserved_days(self):
        item=self.submit().json()['id']
        self.supervisor_approved(item)
        self.login(self.manager)
        self.assertEqual(self.resolve(item,'Rechazada').status_code,200)
        self.login(self.owner)
        self.assertEqual(Decimal(str(self.totals()['available_to_request'])),10)

    def test_managers_keep_own_employee_functions_and_cannot_self_approve(self):
        self.login(self.manager)
        response=self.submit()
        self.assertEqual(response.status_code,201,response.content)
        self.assertEqual(self.resolve(response.json()['id']).status_code,403)
        mine=self.client.get('/api/v1/vacations/requests?scope=mine').json()
        self.assertEqual([item['id'] for item in mine],[response.json()['id']])

    def test_additional_rrhh_role_also_manages(self):
        self.login(self.owner)
        item=self.submit().json()['id']
        self.supervisor_approved(item)
        UsuarioRol.objects.create(usuario=self.other,rol=self.roles['recursos_humanos'],creado_en=timezone.now())
        self.login(self.other)
        self.assertEqual(self.resolve(item).status_code,200)

    def test_no_access_to_medical_leave_through_vacation_endpoints(self):
        medical=TipoLicencia.objects.create(nombre='Enfermedad',activo=True)
        item=SolicitudLicencia.objects.create(empleado=self.employee,tipo_licencia=medical,fecha_desde=date(2027,1,1),fecha_hasta=date(2027,1,1),cantidad_dias=1,estado='Pendiente',estado_supervisor='No requerido',creado_en=timezone.now())
        self.login(self.manager)
        self.assertEqual(self.client.get('/api/v1/vacations/requests').json(),[])
        self.assertEqual(self.resolve(item.pk).status_code,404)
        self.assertEqual(self.client.get(f'/api/v1/vacations/requests/{item.pk}/attachment').status_code,404)

    def test_company_filter_never_hides_personal_vacations(self):
        oeste=Empresa.objects.create(nombre='Oeste')
        self.employee.empresa_id=oeste.pk
        self.employee.save()
        self.login(self.manager)
        self.assertEqual(self.post('/api/v1/company-scope',{'company':'oelsa'}).status_code,200)
        self.assertEqual(self.client.get('/api/v1/vacations/people').json(),[])
        self.assertEqual(self.client.get(f'/api/v1/vacations/summary?year=2027&employee_id={self.employee.pk}').status_code,404)
        self.assertEqual(self.client.get('/api/v1/vacations/summary?year=2027').status_code,200)

    def test_missing_operational_link_can_view_historical_balance_but_not_request(self):
        self.owner.empleado_id=None
        self.owner.save()
        self.assertEqual(self.client.get('/api/v1/vacations/summary?year=2027').status_code,200)
        self.assertEqual(self.submit().status_code,400)

    def test_calendar_includes_requests_and_personal_scope_for_management(self):
        self.submit()
        self.login(self.manager)
        events=self.client.get('/api/v1/vacations/calendar?year=2027&month=1').json()['events']
        self.assertEqual(len(events),1)
        self.assertEqual(events[0]['status'],'Pendiente')
        self.assertEqual(self.client.get('/api/v1/vacations/calendar?year=2027&month=1&scope=mine').json()['events'],[])

    def test_posted_movement_is_not_deducted_twice(self):
        item=self.submit().json()['id']
        self.supervisor_approved(item)
        self.login(self.hr)
        self.resolve(item)
        self.balance.saldo_disponible=7
        self.balance.save()
        MovimientoVacaciones.objects.create(empleado=self.source,saldo_id=self.balance.pk,licencia_id=item,tipo='GOCE',dias=3,origen='SISTEMA',referencia_origen='synthetic',creado_en=timezone.now())
        self.login(self.owner)
        self.assertEqual(Decimal(str(self.totals()['current_balance'])),7)
        self.assertEqual(Decimal(str(self.totals()['used_days'])),3)

    def test_used_days_includes_imported_history_without_modifying_imported_balance(self):
        MovimientoVacaciones.objects.create(empleado=self.source,saldo_id=self.balance.pk,tipo='HISTORICO_IMPORTADO',
            fecha_desde=date(2027,1,1),dias=4,origen='EXCEL',referencia_origen='synthetic-current',creado_en=timezone.now())
        MovimientoVacaciones.objects.create(empleado=self.source,saldo_id=self.balance.pk,tipo='HISTORICO_IMPORTADO',
            fecha_desde=date(2026,1,1),dias=7,origen='EXCEL',referencia_origen='synthetic-older',creado_en=timezone.now())
        value=self.totals()
        self.assertEqual(Decimal(str(value['used_days'])),4)
        self.assertEqual(Decimal(str(value['current_balance'])),10)

    def test_atomic_audit_failure_reverts_request(self):
        with patch('vacaciones.views.record',side_effect=RuntimeError('synthetic')):
            with self.assertRaises(RuntimeError):
                self.submit()
        self.assertEqual(SolicitudLicencia.objects.count(),0)

    def test_csrf_and_granular_permissions_remain_required(self):
        self.assertEqual(self.client.post('/api/v1/vacations/requests',{},format='json').status_code,403)
        PermisoUsuario.objects.create(usuario=self.owner,modulo='_config',accion='_configured',permitido=True,actualizado_en=timezone.now())
        PermisoUsuario.objects.create(usuario=self.owner,modulo='vacaciones',accion='crear',permitido=False,actualizado_en=timezone.now())
        self.assertEqual(self.submit().status_code,403)

    def test_existing_supervision_is_not_bypassed(self):
        EmpleadoSupervisor.objects.create(empleado2_id=self.source.pk,supervisor_empleado2_id=999,activo=True)
        item=self.submit().json()['id']
        self.login(self.hr)
        self.assertEqual(self.resolve(item).status_code,409)
        self.assertEqual(self.resolve(item,'Rechazada').status_code,409)

    def test_legacy_license_routes_cannot_bypass_vacation_balance_or_self_approval(self):
        response=self.post('/api/v1/licenses/upload',{'type_id':self.kind.pk,'date_from':'2027-01-10','date_to':'2027-02-10','days':1})
        self.assertEqual(response.status_code,400)
        UsuarioRol.objects.create(usuario=self.owner,rol=self.roles['recursos_humanos'],creado_en=timezone.now())
        self.login(self.owner)
        item=self.submit().json()['id']
        self.assertEqual(self.post(f'/api/v1/licenses/{item}/hr-resolution',{'decision':'Aprobada'}).status_code,403)

    def test_vacations_do_not_require_attachment_even_with_historical_catalog_flag(self):
        self.kind.requiere_adjunto=True
        self.kind.save()
        response=self.submit()
        self.assertEqual(response.status_code,201,response.data)
        self.assertFalse(response.data['has_attachment'])
        self.assertIsNone(SolicitudLicencia.objects.get(pk=response.data['id']).archivo_adjunto)
        self.kind.refresh_from_db()
        self.assertTrue(self.kind.requiere_adjunto)  # no se altera el catálogo compartido

    def test_fourteen_days_with_exactly_fourteen_available_are_accepted(self):
        from perfil.models import Sector
        self.employee.sector_id=Sector.objects.create(nombre='Administración').pk
        self.employee.save(update_fields=['sector_id'])
        # Mismo período y saldo que la captura reportada: no debe fallar por
        # una diferencia entre días corridos, adjunto opcional o saldo exacto.
        self.balance.periodo=2026
        self.balance.dias_correspondientes=14
        self.balance.saldo_base=14
        self.balance.saldo_disponible=14
        self.balance.save()
        self.kind.requiere_adjunto=True
        self.kind.save()
        response=self.submit(date_from='2026-12-17',date_to='2026-12-30')
        self.assertEqual(response.status_code,201,response.data)
        self.assertEqual(Decimal(str(response.data['days'])),14)
        self.assertFalse(response.data['has_attachment'])
        totals=self.client.get('/api/v1/vacations/summary?year=2026').json()
        self.assertEqual(Decimal(str(totals['reserved_days'])),14)
        self.assertEqual(Decimal(str(totals['available_to_request'])),0)

    def test_vacation_via_license_route_also_accepts_no_attachment(self):
        self.kind.requiere_adjunto=True
        self.kind.save()
        response=self.post('/api/v1/licenses/upload', {'type_id':self.kind.pk,
            'date_from':'2027-01-10','date_to':'2027-01-12','days':3})
        self.assertEqual(response.status_code,201,response.data)
        self.assertFalse(response.data['has_attachment'])

    def test_optional_vacation_attachment_is_still_validated_if_provided(self):
        response=self.client.post('/api/v1/vacations/requests', {'date_from':'2027-01-10','date_to':'2027-01-12',
            'attachment':SimpleUploadedFile('not-allowed.exe',b'synthetic')},format='multipart',**self.headers)
        self.assertEqual(response.status_code,400)
        self.assertFalse(SolicitudLicencia.objects.exists())

    def test_vacation_attachment_is_private_and_available_to_management(self):
        self.kind.requiere_adjunto=True
        self.kind.save()
        response=self.client.post('/api/v1/vacations/requests',{'date_from':'2027-01-10','date_to':'2027-01-12',
            'attachment':SimpleUploadedFile('synthetic.pdf',b'%PDF-synthetic',content_type='application/pdf')},format='multipart',**self.headers)
        self.assertEqual(response.status_code,201,response.content)
        item=response.json()['id']
        self.login(self.other)
        self.assertEqual(self.client.get(f'/api/v1/vacations/requests/{item}/attachment').status_code,404)
        self.login(self.manager)
        download=self.client.get(f'/api/v1/vacations/requests/{item}/attachment')
        self.assertEqual(download.status_code,200)
        self.assertEqual(b''.join(download.streaming_content),b'%PDF-synthetic')

    def test_failed_request_removes_its_new_attachment(self):
        with patch('vacaciones.views.record',side_effect=RuntimeError('synthetic')):
            with self.assertRaises(RuntimeError):
                self.client.post('/api/v1/vacations/requests',{'date_from':'2027-01-10','date_to':'2027-01-12',
                    'attachment':SimpleUploadedFile('synthetic.pdf',b'%PDF-synthetic',content_type='application/pdf')},format='multipart',**self.headers)
        self.assertEqual(list(self.root.rglob('*.pdf')),[])
        self.assertFalse(SolicitudLicencia.objects.exists())

    def test_accented_vacation_type_is_listed_reserved_and_resolved(self):
        self.kind.nombre='Vacación anual'
        self.kind.save()
        response=self.submit()
        self.assertEqual(response.status_code,201)
        self.supervisor_approved(response.json()['id'])
        self.assertEqual(len(self.client.get('/api/v1/vacations/requests').json()),1)
        self.assertEqual(Decimal(str(self.totals()['reserved_days'])),3)
        self.login(self.manager)
        self.assertEqual(self.resolve(response.json()['id']).status_code,200)
