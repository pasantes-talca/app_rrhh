from datetime import date
from uuid import uuid4
from unittest.mock import patch
from django.utils import timezone
from core.testing import OfflineTestCase
from administracion.models import Auditoria
from perfil.models import Empresa, Sector
from usuarios.models import PermisoUsuario
from .models import Ausencia, TipoAusencia


class ManualAbsenceTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.kind = TipoAusencia.objects.create(codigo=5, categoria='INJUSTIFICADA', descripcion='FALTA SIN AVISO')
        self.company = Empresa.objects.create(nombre='Oeste')
        self.sector = Sector.objects.create(nombre='Sistemas')
        self.employee.empresa_id = self.company.pk
        self.employee.sector_id = self.sector.pk
        self.employee.plaza = 'Mendoza'
        self.employee.save()
        self.login(self.hr)

    def payload(self, **values):
        return {'employee_id': self.employee.pk, 'type_code': 5, 'date_from': '2026-12-30', 'days': 4,
                'reference': str(uuid4()), **values}

    def test_hr_records_master_employee_without_trilay_or_account_and_audits(self):
        response = self.post('/api/v1/absence', self.payload())
        self.assertEqual(response.status_code, 201, response.data)
        row = Ausencia.objects.get()
        self.assertEqual(row.empleado_id, self.employee.pk)
        self.assertIsNone(row.empleado2_id)
        self.assertEqual(row.fecha_fin, date(2027, 1, 2))
        self.assertEqual(row.dias_calendario, 4)
        self.assertEqual(row.area_origen, 'Sistemas')
        self.assertEqual(row.planta_origen, 'Mendoza')
        self.assertEqual(row.origen, 'MANUAL_RRHH')
        self.assertTrue(Auditoria.objects.filter(modulo='ausentismo', accion='crear').exists())
        data = self.client.get('/api/v1/absence?date_from=2026-01-01&date_to=2026-12-31').json()
        self.assertEqual(data['total_records'], 1)
        self.assertTrue(data['can_create'])
        self.assertEqual(data['items'][0]['description'], 'FALTA SIN AVISO')
        self.assertEqual(self.client.get('/api/v1/absence?date_from=2027-01-01&date_to=2027-12-31').json()['total_records'], 1)

    def test_retry_with_same_reference_is_idempotent_and_conflicting_retry_is_rejected(self):
        payload = self.payload()
        self.assertEqual(self.post('/api/v1/absence', payload).status_code, 201)
        self.assertEqual(self.post('/api/v1/absence', payload).status_code, 200)
        self.assertEqual(Ausencia.objects.count(), 1)
        self.assertEqual(self.post('/api/v1/absence', {**payload, 'days': 2}).status_code, 400)
        self.assertEqual(Ausencia.objects.get().dias_calendario, 4)

    def test_validation_and_unknown_employees_or_types_do_not_write(self):
        for values in ({'days': 0}, {'days': -1}, {'days': 1.5}, {'days': 367}, {'date_from': 'invalid'},
                       {'date_from': '2200-12-31', 'days': 3}, {'employee_id': 0}, {'reference': 'invalid'}):
            with self.subTest(values=values):
                self.assertEqual(self.post('/api/v1/absence', self.payload(**values)).status_code, 400)
        for values in ({'employee_id': 999999}, {'type_code': 99999}):
            self.assertEqual(self.post('/api/v1/absence', self.payload(**values)).status_code, 404)
        self.assertFalse(Ausencia.objects.exists())

    def test_employee_and_management_without_hr_cannot_create_or_read_employee_picker(self):
        manager = self.make_user('manager', 'gerencia')
        for user in (self.owner, manager):
            self.login(user)
            self.assertEqual(self.post('/api/v1/absence', self.payload()).status_code, 403)
            self.assertEqual(self.client.get('/api/v1/absence/employees').status_code, 403)
        self.assertFalse(Ausencia.objects.exists())
        self.assertFalse(self.client.get('/api/v1/absence').json()['can_create'])

    def test_explicit_denial_is_honored_but_unrelated_permissions_do_not_block_hr(self):
        PermisoUsuario.objects.create(usuario=self.hr, modulo='noticias', accion='crear', permitido=True, actualizado_en=timezone.now())
        self.assertEqual(self.post('/api/v1/absence', self.payload()).status_code, 201)
        PermisoUsuario.objects.create(usuario=self.hr, modulo='ausentismo', accion='crear', permitido=False, actualizado_en=timezone.now())
        self.assertEqual(self.post('/api/v1/absence', self.payload()).status_code, 403)
        self.assertFalse(self.client.get('/api/v1/absence').json()['can_create'])

    def test_scope_uses_master_company_and_plaza_even_without_source_link(self):
        self.assertEqual(self.post('/api/v1/absence', self.payload()).status_code, 201)
        from usuarios.models import UsuarioRol
        UsuarioRol.objects.create(usuario=self.hr, rol=self.roles['gerencia'], creado_en=timezone.now())
        self.assertEqual(self.client.get('/api/v1/absence?plazas=mendoza').json()['total_records'], 1)
        self.other_employee.plaza = 'Salta'
        self.other_employee.empresa_id = self.company.pk
        self.other_employee.save()
        self.assertEqual(self.client.get('/api/v1/absence?plazas=salta').json()['total_records'], 0)
        with patch('core.personnel_policy.limited_management', return_value=True), patch('core.company_scope.limited_management', return_value=True):
            outside = Empresa.objects.create(nombre='Otra empresa')
            self.other_employee.empresa_id = outside.pk
            self.other_employee.save()
            self.assertEqual(self.post('/api/v1/absence', self.payload(employee_id=self.other_employee.pk)).status_code, 404)
            self.assertNotIn(self.other_employee.pk, [row['id'] for row in self.client.get('/api/v1/absence/employees').json()])

    def test_failed_audit_rolls_back_the_entry(self):
        with patch('ausentismo.views.record', side_effect=RuntimeError('synthetic')):
            with self.assertRaises(RuntimeError):
                self.post('/api/v1/absence', self.payload())
        self.assertFalse(Ausencia.objects.exists())

    def test_pending_schema_keeps_read_only_history_available(self):
        with patch('ausentismo.services.manual_ready', return_value=False), patch('ausentismo.views.manual_ready', return_value=False):
            self.assertEqual(self.client.get('/api/v1/absence').status_code, 200)
            self.assertFalse(self.client.get('/api/v1/absence').json()['can_create'])
            self.assertEqual(self.post('/api/v1/absence', self.payload()).status_code, 503)
        self.assertFalse(Ausencia.objects.exists())
