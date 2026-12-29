from datetime import date
from unittest.mock import patch
from core.testing import OfflineTestCase
from administracion.models import Auditoria
from licencias.models import EmpleadoLegacy


class ReentryTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.employee.fecha_ingreso = date(2020, 1, 1)
        self.employee.save(update_fields=['fecha_ingreso'])
        self.login(self.hr)
        self.url = f'/api/v1/employees/{self.employee.pk}/employment-status'

    def status(self, **data):
        return self.client.patch(self.url, data, format='json', **self.headers)

    def test_multiple_reentries_keep_original_entry_dates_and_each_previous_period(self):
        for exit_date, reentry in [('2025-01-01', '2025-03-01'), ('2026-02-01', '2026-04-01')]:
            self.assertEqual(self.status(estado='Inactivo', fecha_egreso=exit_date).status_code, 200)
            result = self.status(estado='Activo', fecha_reingreso=reentry)
            self.assertEqual(result.status_code, 200, result.data)
            self.assertEqual(result.data['fecha_ingreso'], '2020-01-01')
            self.assertEqual(result.data['fecha_reingreso'], reentry)
            self.assertIsNone(result.data['fecha_egreso'])
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.fecha_ingreso, date(2020, 1, 1))
        history = result.data['historial_laboral']
        self.assertEqual([item['movimiento'] for item in history], ['egreso', 'reingreso', 'egreso', 'reingreso'])
        self.assertEqual([item['fecha'] for item in history], ['2025-01-01', '2025-03-01', '2026-02-01', '2026-04-01'])
        self.assertEqual(history[-1]['ingreso_periodo'], '2025-03-01')
        self.assertEqual(history[-1]['egreso_anterior'], '2026-02-01')
        # El próximo egreso se compara con el reingreso vigente, no solo con 2020.
        self.assertEqual(self.status(estado='Inactivo', fecha_egreso='2026-03-31').status_code, 400)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, 'Activo')
        self.assertIsNone(self.employee.fecha_egreso)

    def test_reentry_requires_valid_date_strictly_after_previous_exit(self):
        self.assertEqual(self.status(estado='Inactivo', fecha_egreso='2026-11-30').status_code, 200)
        for fields in [{}, {'fecha_reingreso': ''}, {'fecha_reingreso': None}, {'fecha_reingreso': 'bad'}, {'fecha_reingreso': '2026-02-30'}, {'fecha_reingreso': '2026-11-30'}, {'fecha_reingreso': '2026-11-29'}]:
            result = self.status(estado='Activo', **fields)
            self.assertEqual(result.status_code, 400, result.data)
            self.assertIn('fecha_reingreso', result.data)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, 'Inactivo')
        self.assertEqual(self.employee.fecha_egreso, date(2026, 11, 30))
        self.assertEqual(Auditoria.objects.filter(accion='movimiento_laboral').count(), 1)

    def test_historical_baja_is_read_as_inactive_without_bulk_rewriting_and_can_reenter(self):
        self.employee.estado = 'Baja'
        self.employee.fecha_egreso = date(2026, 11, 30)
        self.employee.save(update_fields=['estado', 'fecha_egreso'])
        result = self.client.get(f'/api/v1/employees/{self.employee.pk}')
        self.assertEqual(result.data['estado'], 'Inactivo')
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, 'Baja')
        result = self.client.get('/api/v1/employees?state=Inactivo&include_unassigned=true').json()
        self.assertEqual(result['items'][0]['estado'], 'Inactivo')
        result = self.status(estado='Activo', fecha_reingreso='2026-12-01')
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['historial_laboral'][-1]['egreso_anterior'], '2026-11-30')
        self.assertIsNone(result.data['fecha_egreso'])

    def test_legacy_client_baja_is_normalized_on_save_not_saved_as_a_third_state(self):
        self.assertEqual(self.status(estado='Baja', fecha_egreso='2026-11-30').status_code, 200)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, 'Inactivo')

    def test_reentry_does_not_reactivate_other_accounts_or_change_passwords(self):
        original = self.owner.password
        self.owner.activo = False
        self.owner.save(update_fields=['activo'])
        self.assertEqual(self.status(estado='Inactivo', fecha_egreso='2026-11-30').status_code, 200)
        self.assertEqual(self.status(estado='Activo', fecha_reingreso='2026-12-01').status_code, 200)
        self.owner.refresh_from_db()
        self.assertFalse(self.owner.activo)
        self.assertEqual(self.owner.password, original)

    def test_audit_failure_rolls_back_reentry_and_preserves_previous_period(self):
        self.assertEqual(self.status(estado='Inactivo', fecha_egreso='2026-11-30').status_code, 200)
        with patch('empleados.views.record', side_effect=RuntimeError('synthetic failure')):
            with self.assertRaises(RuntimeError):
                self.status(estado='Activo', fecha_reingreso='2026-12-01')
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.estado, 'Inactivo')
        self.assertEqual(self.employee.fecha_egreso, date(2026, 11, 30))
        self.assertEqual(Auditoria.objects.filter(accion='movimiento_laboral').count(), 1)

    def test_inactive_creation_requires_exit_and_records_history(self):
        base = {'nombre_apellido': 'Inactivo sintético', 'dni': 'INACTIVE-CREATE', 'estado': 'Inactivo'}
        self.assertEqual(self.post('/api/v1/employees', base).status_code, 400)
        result = self.post('/api/v1/employees', {**base, 'fecha_egreso': '2026-11-30'})
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data['estado'], 'Inactivo')
        self.assertEqual(result.data['historial_laboral'][0]['fecha'], '2026-11-30')
        self.assertEqual(EmpleadoLegacy.objects.filter(dni='INACTIVE-CREATE').count(), 1)
