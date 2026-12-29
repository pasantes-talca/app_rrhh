from datetime import date
from io import BytesIO
from unittest.mock import patch

from django.utils import timezone
from openpyxl import load_workbook

from administracion.models import Auditoria
from core.testing import OfflineTestCase
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa, Sector, Puesto, Jornada
from usuarios.models import PermisoUsuario, UsuarioRol
from .export import DEFAULT_FIELDS, FIELDS


class RosterExportTests(OfflineTestCase):
    endpoint = '/api/v1/employees/export?filter_context=roster&company='

    def setUp(self):
        super().setUp()
        self.company = Empresa.objects.create(nombre='Oeste')
        self.second = Empresa.objects.create(nombre='Oelsas')
        self.sector = Sector.objects.create(nombre='Sistemas')
        self.position = Puesto.objects.create(nombre='Analista')
        self.schedule = Jornada.objects.create(nombre='Completa')
        for employee, plaza, company in [(self.employee, 'Mendoza', self.company), (self.other_employee, 'Salta', self.second)]:
            employee.empresa_id = company.pk
            employee.plaza = plaza
            employee.sector_id = self.sector.pk
            employee.puesto_id = self.position.pk
            employee.jornada_id = self.schedule.pk
            employee.save()
        self.login(self.hr)

    def export(self, data=None, query=None):
        return self.post(query or self.endpoint, data or {'selection': 'filtered', 'fields': DEFAULT_FIELDS})

    def book(self, data=None, query=None):
        response = self.export(data, query)
        self.assertEqual(response.status_code, 200, response.content[:500])
        return load_workbook(BytesIO(response.content)), response

    def test_options_defaults_and_capability(self):
        result = self.client.get('/api/v1/employees/export/options')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()['defaults'], DEFAULT_FIELDS)
        self.assertEqual({row['key'] for row in result.json()['fields']}, set(FIELDS))
        self.assertNotIn('dni', DEFAULT_FIELDS)
        self.assertNotIn('cbu', DEFAULT_FIELDS)
        self.assertNotIn('estado_salud', DEFAULT_FIELDS)
        self.assertTrue(self.client.get('/api/v1/auth/me').json()['can_export_employees'])

    def test_export_has_only_selected_columns_in_requested_order_and_audit(self):
        fields = ['legajo', 'nombre_apellido', 'plaza']
        workbook, response = self.book({'selection': 'filtered', 'fields': fields})
        sheet = workbook.active
        self.assertEqual(list(sheet.values)[0], ('Legajo', 'Nombre y apellido', 'Plaza'))
        self.assertEqual(sheet.max_column, 3)
        self.assertEqual(sheet.max_row, 3)
        self.assertEqual(workbook.sheetnames, ['Nómina'])
        self.assertEqual(sheet.freeze_panes, 'A2')
        self.assertEqual(sheet.auto_filter.ref, sheet.dimensions)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertIn('nomina.xlsx', response['Content-Disposition'])
        self.assertEqual(Auditoria.objects.filter(modulo='empleados', accion='exportar').count(), 1)
        workbook.close()

    def test_all_filtered_means_all_pages_not_current_page(self):
        EmpleadoLegacy.objects.bulk_create([EmpleadoLegacy(nombre_apellido=f'Exportar sintético {n:02}', dni=f'SYNTH-EXP-{n}', estado='Activo', empresa_id=self.company.pk, plaza='Salta') for n in range(28)])
        workbook, _ = self.book(query=self.endpoint + '&q=Exportar&page=2&page_size=1')
        self.assertEqual(workbook.active.max_row, 29)
        workbook.close()

    def test_filters_match_roster_exactly_including_unassigned_and_legacy_inactive(self):
        EmpleadoLegacy.objects.create(nombre_apellido='Sin empresa sintético', dni='SYNTH-NONE', empresa_id=None, estado='Baja', plaza='Salta')
        queries = ['', '&state=Activo', '&state=Inactivo', f'&companies={self.company.pk}', f'&companies={self.second.pk}&plazas=salta', '&companies=unassigned', '&q=Sin%20empresa']
        for query in queries:
            with self.subTest(query=query):
                roster = self.client.get('/api/v1/employees?' + self.endpoint.split('?', 1)[1] + query).json()
                if not roster['total']:
                    self.assertEqual(self.export(query=self.endpoint + query).status_code, 400)
                    continue
                workbook, _ = self.book({'selection': 'filtered', 'fields': ['id']}, self.endpoint + query)
                self.assertEqual([row[0] for row in list(workbook.active.values)[1:]], [row['id'] for row in roster['items']])
                workbook.close()

    def test_manual_selection_ignores_picker_search_but_never_company_or_plaza(self):
        selected = {'selection': 'selected', 'fields': ['id'], 'employee_ids': [self.employee.pk]}
        workbook, _ = self.book(selected, self.endpoint + '&q=no-coincide')
        self.assertEqual(list(workbook.active.values)[1:], [(self.employee.pk,)])
        workbook.close()
        for query in [f'&companies={self.second.pk}', '&plazas=salta', '&state=Inactivo']:
            result = self.export(selected, self.endpoint + query)
            self.assertEqual(result.status_code, 400)
            self.assertIn('employee_ids', result.json())

    def test_unknown_or_missing_ids_fail_without_partial_file(self):
        result = self.export({'selection': 'selected', 'fields': ['id'], 'employee_ids': [self.employee.pk, 2147483647]})
        self.assertEqual(result.status_code, 400)
        self.assertFalse(Auditoria.objects.filter(modulo='empleados', accion='exportar').exists())

    def test_identifiers_formulas_dates_catalogs_and_extras(self):
        self.employee.nombre_apellido = '=HYPERLINK("example.invalid")'
        self.employee.legajo = '02044'
        self.employee.cbu = '0000123456789012345678'
        self.employee.dni = '00123456'
        self.employee.fecha_nacimiento = date(1990, 3, 8)
        self.employee.supervisor_id = self.other_employee.pk
        self.employee.save()
        fields = ['legajo', 'dni', 'nombre_apellido', 'fecha_nacimiento', 'empresa_id', 'sector_id', 'puesto_id', 'jornada_id', 'supervisor_id', 'cbu', 'creado_en', 'id']
        workbook, _ = self.book({'selection': 'selected', 'fields': fields, 'employee_ids': [self.employee.pk]})
        row = list(workbook.active.values)[1]
        self.assertEqual(row[:3], ('02044', '00123456', self.employee.nombre_apellido))
        self.assertEqual(workbook.active['C2'].data_type, 's')
        self.assertEqual(row[3].date(), self.employee.fecha_nacimiento)
        self.assertEqual(row[4:10], ('Oeste', 'Sistemas', 'Analista', 'Completa', self.other_employee.nombre_apellido, self.employee.cbu))
        self.assertEqual(row[-1], self.employee.pk)
        workbook.close()

    def test_invalid_inputs_never_expand_fields_or_employees(self):
        base = {'selection': 'filtered', 'fields': ['nombre_apellido']}
        for patch_data in [{'selection': 'all'}, {'fields': []}, {'fields': ['password_hash']}, {'fields': ['nombre_apellido', 'nombre_apellido']}, {'selection': 'selected'}, {'selection': 'selected', 'employee_ids': [-1]}, {'employee_ids': [self.employee.pk]}]:
            with self.subTest(patch_data=patch_data):
                self.assertEqual(self.export({**base, **patch_data}).status_code, 400)
        self.assertEqual(self.export(query=self.endpoint + '&state=Inventado').status_code, 400)

    def test_empty_or_oversized_export_is_not_a_misleading_download(self):
        self.assertEqual(self.export(query=self.endpoint + '&q=Sin%20coincidencias').status_code, 400)
        with patch('empleados.export.MAX_EMPLOYEES', 1):
            self.assertEqual(self.export().status_code, 400)

    def test_only_hr_admin_or_additional_hr_role_can_download(self):
        manager = self.make_user('manager-roster-export', 'gerencia')
        admin = self.make_user('admin-roster-export', 'administrador')
        for user, allowed in [(self.owner, False), (manager, False), (admin, True), (self.hr, True)]:
            self.login(user)
            self.assertEqual(self.export().status_code, 200 if allowed else 403)
            self.assertEqual(self.client.get('/api/v1/employees/export/options').status_code, 200 if allowed else 403)
            self.assertEqual(self.client.get('/api/v1/auth/me').json()['can_export_employees'], allowed)
        UsuarioRol.objects.create(usuario=manager, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        self.login(manager)
        self.assertEqual(self.export().status_code, 200)

    def test_explicit_permissions_and_forged_employee_grant(self):
        PermisoUsuario.objects.create(usuario=self.owner, modulo='empleados', accion='exportar', permitido=True, actualizado_en=timezone.now())
        self.login(self.owner)
        self.assertEqual(self.export().status_code, 403)
        for denied in ['consultar', 'exportar']:
            self.hr.permisos_asignados.all().delete()
            for action in ['consultar', 'exportar']:
                PermisoUsuario.objects.create(usuario=self.hr, modulo='empleados', accion=action, permitido=action != denied, actualizado_en=timezone.now())
            self.login(self.hr)
            self.assertEqual(self.export().status_code, 403)
            self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_export_employees'])

    def test_csrf_and_login_required(self):
        self.assertEqual(self.client.post(self.endpoint, {'selection': 'filtered', 'fields': ['id']}, format='json').status_code, 403)
        self.client.logout()
        self.assertIn(self.export().status_code, [401, 403])

    def test_export_does_not_mutate_employee(self):
        before = list(EmpleadoLegacy.objects.order_by('pk').values())
        workbook, _ = self.book()
        workbook.close()
        self.assertEqual(before, list(EmpleadoLegacy.objects.order_by('pk').values()))

    def test_every_offered_field_can_be_explicitly_exported(self):
        workbook, _ = self.book({'selection': 'filtered', 'fields': list(FIELDS)})
        self.assertEqual(workbook.active.max_column, len(FIELDS))
        self.assertEqual(workbook.active.max_row, 3)
        workbook.close()
