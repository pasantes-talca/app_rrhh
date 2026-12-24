from datetime import date
from decimal import Decimal
from unittest.mock import patch

from core.testing import OfflineTestCase
from licencias.models import SolicitudLicencia, TipoLicencia
from notificaciones.models import Notificacion
from .services import request_type


class VacationCatalogTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.employee.fecha_ingreso = date(2010, 1, 1)
        self.employee.supervisor_id = self.other_employee.pk
        self.employee.save(update_fields=['fecha_ingreso', 'supervisor_id'])

    def submit(self, **changes):
        return self.post('/api/v1/vacations/requests', {
            'date_from': '2027-01-10', 'date_to': '2027-01-12', **changes,
        })

    def test_empty_catalog_is_initialized_only_on_valid_submission(self):
        for url in ['/api/v1/vacations/summary?year=2027',
                    '/api/v1/vacations/requests?scope=mine',
                    '/api/v1/vacations/calendar?scope=mine&year=2027&month=1',
                    '/api/v1/licenses/types']:
            self.assertEqual(self.client.get(url).status_code, 200)
        self.assertFalse(TipoLicencia.objects.exists())
        response = self.submit(type_id=999, employee_id=self.other_employee.pk)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['employee_id'], self.employee.pk)
        self.assertFalse(response.data['has_attachment'])
        kind = TipoLicencia.objects.get()
        self.assertEqual(kind.nombre, 'Vacaciones')
        self.assertEqual(kind.tipo_dias, 'corridos')
        self.assertIsNone(kind.saldo_anual)
        self.assertIsNone(kind.dias_por_solicitud)
        self.assertEqual(response.data['type_id'], kind.pk)
        self.assertEqual(response.data['supervisor_status'], 'Pendiente')
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.other.pk).exists())
        totals = self.client.get('/api/v1/vacations/summary?year=2027').json()
        self.assertEqual(Decimal(str(totals['reserved_days'])), 3)
        events = self.client.get('/api/v1/vacations/calendar?scope=mine&year=2027&month=1').json()['events']
        self.assertEqual(len(events), 1)
        self.assertEqual(self.client.get('/api/v1/licenses?scope=mine').json(), [])

    def test_inactive_historical_type_is_reused_without_modifying_any_configuration(self):
        kind = TipoLicencia.objects.create(
            nombre='VACACIÓN anual', activo=False, requiere_adjunto=True,
            saldo_anual=1, dias_por_solicitud=1, tipo_dias='habiles',
            descripcion='Configuración histórica',
        )
        original = TipoLicencia.objects.values().get(pk=kind.pk)
        response = self.submit()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['type_id'], kind.pk)
        self.assertEqual(response.data['days'], '3.00')
        self.assertEqual(TipoLicencia.objects.values().get(pk=kind.pk), original)
        self.assertEqual(TipoLicencia.objects.count(), 1)
        second = self.submit(date_from='2027-02-01', date_to='2027-02-02')
        self.assertEqual(second.status_code, 201, second.data)
        self.assertEqual(second.data['type_id'], kind.pk)

    def test_active_type_is_preferred_and_unrelated_types_are_preserved(self):
        TipoLicencia.objects.create(nombre='Vacaciones anteriores', activo=False)
        active = TipoLicencia.objects.create(nombre='Vacaciones', activo=True)
        medical = TipoLicencia.objects.create(nombre='Enfermedad', activo=True)
        before = list(TipoLicencia.objects.order_by('pk').values())
        response = self.submit(type_id=medical.pk)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['type_id'], active.pk)
        self.assertEqual(list(TipoLicencia.objects.order_by('pk').values()), before)

    def test_invalid_requests_do_not_create_catalog_entries_or_reservations(self):
        for changes, message in [
            ({'date_to': '2027-01-01'}, 'período válido'),
            ({'date_from': '2027-12-01', 'date_to': '2027-12-02'}, 'noviembre o diciembre'),
            ({'date_from': '2027-01-01', 'date_to': '2027-02-28'}, 'saldo disponible'),
        ]:
            with self.subTest(changes=changes):
                response = self.submit(**changes)
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn(message, str(response.data))
                self.assertFalse(TipoLicencia.objects.exists())
                self.assertFalse(SolicitudLicencia.objects.exists())
                self.assertFalse(Notificacion.objects.exists())

    def test_failed_transaction_rolls_back_catalog_creation_and_notifications(self):
        with patch('vacaciones.views.record', side_effect=RuntimeError('synthetic')):
            with self.assertRaises(RuntimeError):
                self.submit()
        self.assertFalse(TipoLicencia.objects.exists())
        self.assertFalse(SolicitudLicencia.objects.exists())
        self.assertFalse(Notificacion.objects.exists())

    def test_bootstrap_rechecks_after_postgresql_transaction_lock(self):
        # Simular otro proceso que completa el alta mientras esperamos el lock.
        with patch('vacaciones.services.connection') as connection:
            connection.vendor = 'postgresql'
            cursor = connection.cursor.return_value.__enter__.return_value
            cursor.execute.side_effect = lambda *args: TipoLicencia.objects.create(nombre='Vacaciones')
            kind = request_type()
            cursor.execute.assert_called_once_with(
                'SELECT pg_advisory_xact_lock(%s, %s)', [1413565507, 1],
            )
        self.assertEqual(TipoLicencia.objects.count(), 1)
        self.assertEqual(kind, TipoLicencia.objects.get())

    def test_automatically_created_type_keeps_both_approvals_and_balance_accounting(self):
        response = self.submit()
        self.assertEqual(response.status_code, 201, response.data)
        item_id = response.data['id']
        self.login(self.hr)
        self.assertEqual(self.post(f'/api/v1/vacations/requests/{item_id}/hr-resolution',
                                   {'decision': 'Aprobada'}).status_code, 409)
        self.login(self.other)
        response = self.post(f'/api/v1/licenses/{item_id}/supervisor-resolution', {'decision': 'Aprobada'})
        self.assertEqual(response.status_code, 200, response.data)
        self.login(self.hr)
        response = self.post(f'/api/v1/vacations/requests/{item_id}/hr-resolution', {'decision': 'Aprobada'})
        self.assertEqual(response.status_code, 200, response.data)
        self.login(self.owner)
        totals = self.client.get('/api/v1/vacations/summary?year=2027').json()
        self.assertEqual(Decimal(str(totals['reserved_days'])), 0)
        self.assertEqual(Decimal(str(totals['used_days'])), 3)
        self.assertEqual(Decimal(str(totals['current_balance'])), Decimal(str(totals['entitled_days'])) - 3)
