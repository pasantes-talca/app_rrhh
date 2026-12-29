from datetime import date
from io import BytesIO

from django.utils import timezone
from openpyxl import load_workbook

from administracion.models import Auditoria
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy, SolicitudLicencia, TipoLicencia
from perfil.models import Empresa, Sector
from usuarios.models import PermisoUsuario, UsuarioRol
from .models import MovimientoVacaciones, SaldoVacaciones
from .services import source_for, summaries, summary


class VacationExportTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.company = Empresa.objects.create(nombre='Oeste')
        self.sector = Sector.objects.create(nombre='Sistemas')
        for employee, plaza in ((self.employee, 'Mendoza'), (self.other_employee, 'Salta')):
            employee.empresa_id = self.company.pk
            employee.sector_id = self.sector.pk
            employee.plaza = plaza
            employee.fecha_ingreso = date(2020, 1, 1)
            employee.save()
        self.source = Empleado.objects.create(numero_legajo='TRILAY', nombre_completo='Origen sintético')
        self.owner.empleado2_id = self.source.pk
        self.owner.save()
        self.manager = self.make_user('manager-export', 'gerencia')
        self.kind = TipoLicencia.objects.create(nombre='Vacaciones', activo=True)
        self.balance = SaldoVacaciones.objects.create(empleado=self.source, periodo=2027,
            antiguedad_meses=95, dias_correspondientes=21, saldo_base=10, ajustes=0,
            saldo_disponible=10, origen='EXCEL')
        self.pending = self.make_request(self.employee, 'Pendiente')
        self.approved = self.make_request(self.employee, 'Aprobada', 10)
        self.make_request(self.other_employee, 'Rechazada')
        self.login(self.hr)

    def make_request(self, employee, state, day=1, year=2027, kind=None):
        return SolicitudLicencia.objects.create(empleado=employee, tipo_licencia=kind or self.kind,
            fecha_desde=date(year, 1, day), fecha_hasta=date(year, 1, day + 2), cantidad_dias=3,
            estado=state, estado_supervisor='Aprobada', creado_en=timezone.now())

    def book(self, query='year=2027'):
        response = self.client.get('/api/v1/vacations/export?' + query)
        self.assertEqual(response.status_code, 200, response.content[:500])
        return load_workbook(BytesIO(response.content)), response

    def test_rrhh_manager_admin_and_additional_rrhh_role_can_download(self):
        admin = self.make_user('admin-export', 'administrador')
        UsuarioRol.objects.create(usuario=self.other, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        for user in (self.hr, self.manager, admin, self.other):
            with self.subTest(user=user.usuario):
                self.login(user)
                workbook, response = self.book()
                self.assertEqual(workbook.sheetnames, ['Saldos', 'Solicitudes'])
                self.assertIn('vacaciones-2027.xlsx', response['Content-Disposition'])
                self.assertEqual(response['Cache-Control'], 'private, no-store')
                self.assertIn('spreadsheetml.sheet', response['Content-Type'])
                self.assertEqual(workbook['Saldos'].max_row, 3)
                workbook.close()
                self.assertTrue(self.client.get('/api/v1/auth/me').json()['can_export_vacations'])

    def test_employee_cannot_export_even_with_a_forged_permission(self):
        PermisoUsuario.objects.create(usuario=self.owner, modulo='vacaciones', accion='exportar',
            permitido=True, actualizado_en=timezone.now())
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/vacations/export?year=2027').status_code, 403)
        self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_export_vacations'])

    def test_unauthenticated_request_is_rejected(self):
        self.client.logout()
        self.assertIn(self.client.get('/api/v1/vacations/export').status_code, (401, 403))

    def test_individual_export_and_consultation_restrictions_apply(self):
        for denied in ('consultar', 'exportar'):
            self.manager.permisos_asignados.all().delete()
            for action in ('consultar', 'exportar'):
                PermisoUsuario.objects.create(usuario=self.manager, modulo='vacaciones', accion=action,
                    permitido=action != denied, actualizado_en=timezone.now())
            self.login(self.manager)
            self.assertEqual(self.client.get('/api/v1/vacations/export').status_code, 403)
            self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_export_vacations'])

    def test_employee_selection_filters_both_sheets(self):
        workbook, _ = self.book(f'year=2027&employee_id={self.other_employee.pk}')
        for sheet in workbook:
            self.assertEqual(sheet.max_row, 2)
            self.assertEqual(sheet['E2'].value, self.other_employee.nombre_apellido)
        workbook.close()

    def test_company_and_plaza_filters_apply_to_both_sheets(self):
        self.login(self.manager)
        workbook, _ = self.book(f'year=2027&companies={self.company.pk}&plazas=salta')
        for sheet in workbook:
            self.assertEqual(sheet.max_row, 2)
            self.assertEqual(sheet['B2'].value, 'Salta')
        workbook.close()
        response = self.client.get(f'/api/v1/vacations/export?year=2027&plazas=salta&employee_id={self.employee.pk}')
        self.assertEqual(response.status_code, 404)

    def test_session_filters_are_kept_on_download(self):
        self.login(self.manager)
        response = self.post('/api/v1/company-scope', {'companies': [str(self.company.pk)], 'plazas': ['salta']})
        self.assertEqual(response.status_code, 200, response.content)
        workbook, _ = self.book()
        self.assertEqual(workbook['Saldos'].max_row, 2)
        self.assertEqual(workbook['Saldos']['B2'].value, 'Salta')
        workbook.close()

    def test_manager_mandatory_scope_and_external_exclusion_cannot_be_bypassed(self):
        pcm = Empresa.objects.create(nombre='PCM')
        external = Empresa.objects.create(nombre='Consultora Officient')
        pcm_employee = EmpleadoLegacy.objects.create(nombre_apellido='PCM sintético', dni='PCM', empresa_id=pcm.pk)
        external_employee = EmpleadoLegacy.objects.create(nombre_apellido='Consultora sintética', dni='EXTERNAL', empresa_id=external.pk)
        self.make_request(pcm_employee, 'Pendiente')
        self.make_request(external_employee, 'Pendiente')
        self.login(self.manager)
        for query in ('year=2027', 'year=2027&company=pcm', 'year=2027&filter_context=roster&company=pcm'):
            workbook, _ = self.book(query)
            for sheet in workbook:
                values = [row[4] for row in list(sheet.values)[1:]]
                self.assertNotIn(pcm_employee.nombre_apellido, values)
                self.assertNotIn(external_employee.nombre_apellido, values)
            workbook.close()
        for employee in (pcm_employee, external_employee):
            self.assertEqual(self.client.get(f'/api/v1/vacations/export?employee_id={employee.pk}').status_code, 404)

    def test_empty_scope_still_returns_a_valid_workbook(self):
        Empresa.objects.create(nombre='Oelsas')
        self.login(self.manager)
        workbook, _ = self.book('year=2027&company=oelsa')
        for sheet in workbook:
            self.assertEqual(sheet.max_row, 1)
            self.assertEqual(sheet.freeze_panes, 'A2')
        workbook.close()

    def test_invalid_filters_and_methods_do_not_export(self):
        for query in ('year=no', 'year=0', 'year=10000', 'employee_id=', 'employee_id=0',
                      'employee_id=no', 'employee_id=999999'):
            self.assertIn(self.client.get('/api/v1/vacations/export?' + query).status_code, (400, 404))
        self.assertEqual(self.post('/api/v1/vacations/export', {}).status_code, 405)

    def test_export_balances_equal_screen_and_do_not_double_count_posted_movements(self):
        MovimientoVacaciones.objects.create(empleado=self.source, tipo='GOCE', licencia_id=self.approved.pk,
            fecha_desde=date(2027, 1, 10), dias=3, origen='SISTEMA', referencia_origen='posted', creado_en=timezone.now())
        MovimientoVacaciones.objects.create(empleado=self.source, tipo='HISTORICO_IMPORTADO',
            fecha_desde=date(2027, 1, 1), dias=4, origen='EXCEL', referencia_origen='history', creado_en=timezone.now())
        self.balance.saldo_disponible = 7
        self.balance.save()
        workbook, _ = self.book(f'year=2027&employee_id={self.employee.pk}')
        row = list(workbook['Saldos'].values)[1]
        self.assertEqual(list(row[9:14]), [21, 7, 7, 3, 4])
        self.assertEqual(row[14], 'EXCEL')
        self.assertEqual(workbook['Saldos']['G2'].number_format, 'dd/mm/yyyy')
        workbook.close()
        totals = self.client.get(f'/api/v1/vacations/summary?year=2027&employee_id={self.employee.pk}').json()
        self.assertEqual(float(totals['current_balance']), 7)
        self.balance.refresh_from_db()
        self.assertEqual(self.balance.saldo_disponible, 7)
        self.assertEqual(Auditoria.objects.filter(modulo='vacaciones', accion='exportar').count(), 1)

    def test_request_history_includes_older_years_but_not_other_leave_types(self):
        self.make_request(self.employee, 'Aprobada', year=2026)
        medical = TipoLicencia.objects.create(nombre='Enfermedad', activo=True)
        self.make_request(self.employee, 'Aprobada', kind=medical)
        workbook, _ = self.book(f'year=2027&employee_id={self.employee.pk}')
        rows = list(workbook['Solicitudes'].values)[1:]
        self.assertEqual(len(rows), 3)
        self.assertEqual({row[5].year for row in rows}, {2026, 2027})
        workbook.close()

    def test_strings_cannot_become_formulas_and_leading_zeroes_are_kept(self):
        self.employee.nombre_apellido = '=HYPERLINK("https://example.invalid")'
        self.employee.legajo = '02044'
        self.employee.save()
        self.sector.nombre = 'Sector\x01 de prueba'
        self.sector.save()
        workbook, _ = self.book(f'year=2027&employee_id={self.employee.pk}')
        for sheet in workbook:
            self.assertEqual(sheet['D2'].value, '02044')
            self.assertEqual(sheet['D2'].data_type, 's')
            self.assertEqual(sheet['E2'].value, self.employee.nombre_apellido)
            self.assertEqual(sheet['E2'].data_type, 's')
            self.assertEqual(sheet['C2'].value, 'Sector de prueba')
        workbook.close()

    def test_batch_totals_equal_individual_totals_including_ambiguous_links(self):
        people = [self.employee, self.other_employee]
        batch = summaries(people, 2027)
        for employee in people:
            self.assertEqual(batch[employee.pk], summary(employee, source_for(employee.pk), 2027))
        source = Empleado.objects.create(nombre_completo='Otro origen')
        extra = self.make_user('ambiguous-export', 'empleado', self.employee.pk)
        extra.empleado2_id = source.pk
        extra.save()
        self.assertEqual(summaries(people, 2027)[self.employee.pk], summary(self.employee, None, 2027))
