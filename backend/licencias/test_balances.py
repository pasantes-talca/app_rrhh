"""Pruebas con catálogo sintético y SQLite, sin escribir en la BD corporativa."""
from datetime import date
from django.utils import timezone
from core.testing import OfflineTestCase
from .models import SolicitudLicencia, TipoLicencia


class LeaveBalanceTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.kind = TipoLicencia.objects.create(nombre='Estudio sintético', descripcion='Descripción del catálogo',
            activo=True, dias_por_solicitud=3, saldo_anual=10, saldo_anual_excepcional=15, tipo_dias='corridos')

    def leave(self, employee, state, days, start=date(2027, 1, 10), end=date(2027, 1, 11)):
        return SolicitudLicencia.objects.create(empleado=employee, tipo_licencia=self.kind,
            fecha_desde=start, fecha_hasta=end, cantidad_dias=days, estado=state,
            estado_supervisor='Aprobada', creado_en=timezone.now())

    def test_personal_balance_reserves_pending_not_rejected_or_other_people(self):
        self.leave(self.employee, 'Aprobada', 2)
        self.leave(self.employee, 'Pendiente', 3)
        self.leave(self.employee, 'Rechazada', 5)
        self.leave(self.other_employee, 'Aprobada', 8)
        self.leave(self.employee, 'Aprobada', 5, date(2026, 1, 1), date(2026, 1, 5))
        response = self.client.get('/api/v1/licenses/types?year=2027&employee_id=' + str(self.other_employee.pk))
        self.assertEqual(response.status_code, 200)
        row = response.json()[0]
        self.assertEqual(row['description'], 'Descripción del catálogo')
        self.assertEqual(row['max_days_per_request'], 3)
        self.assertEqual(row['exceptional_annual_allowance'], 15)
        self.assertEqual(float(row['balance']['available_days']), 5)
        self.assertEqual(float(row['balance']['used_days']), 2)
        self.assertEqual(float(row['balance']['pending_days']), 3)

    def test_empty_catalog_and_inactive_types(self):
        self.kind.activo = False
        self.kind.save()
        self.assertEqual(self.client.get('/api/v1/licenses/types').json(), [])

    def test_year_is_validated_and_unlinked_account_has_no_invented_balance(self):
        self.assertEqual(self.client.get('/api/v1/licenses/types?year=bad').status_code, 400)
        self.login(self.hr)
        self.assertIsNone(self.client.get('/api/v1/licenses/types?year=2027').json()[0]['balance']['available_days'])

    def test_request_rejects_limit_or_insufficient_balance_without_creating_records(self):
        payload = {'type_id': self.kind.pk, 'date_from': '2027-02-01', 'date_to': '2027-02-04', 'days': 4}
        response = self.post('/api/v1/licenses/upload', payload)
        self.assertEqual(response.status_code, 400)
        self.assertIn('por solicitud', response.json()['detail'])
        self.leave(self.employee, 'Pendiente', 9)
        response = self.post('/api/v1/licenses/upload', {**payload, 'date_to': '2027-02-02', 'days': 2})
        self.assertEqual(response.status_code, 400)
        self.assertIn('saldo disponible', response.json()['detail'])
        self.assertEqual(SolicitudLicencia.objects.count(), 1)

    def test_rejected_pending_releases_balance_and_submission_reserves_again(self):
        item = self.leave(self.employee, 'Pendiente', 9)
        item.estado = 'Rechazada'
        item.save()
        response = self.post('/api/v1/licenses/upload', {'type_id': self.kind.pk,
            'date_from': '2027-02-01', 'date_to': '2027-02-02', 'days': 2})
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(float(self.client.get('/api/v1/licenses/types?year=2027').json()[0]['balance']['available_days']), 8)

    def test_cross_year_consumption_is_split_between_years(self):
        self.leave(self.employee, 'Aprobada', 4, date(2026, 12, 30), date(2027, 1, 2))
        for year in (2026, 2027):
            row = self.client.get(f'/api/v1/licenses/types?year={year}').json()[0]
            self.assertEqual(float(row['balance']['used_days']), 2)

    def test_working_days_preview_and_submit_exclude_weekends_and_catalog_holidays(self):
        from noticias.models import Feriado
        self.kind.tipo_dias = 'hábiles'
        self.kind.save()
        Feriado.objects.create(fecha=date(2027, 1, 11), descripcion='Feriado sintético', creado_en=timezone.now())
        row = self.client.get('/api/v1/licenses/types?year=2027&date_from=2027-01-08&date_to=2027-01-12').json()[0]
        self.assertEqual(row['requested_days'], 2)
        response = self.post('/api/v1/licenses/upload', {'type_id': self.kind.pk,
            'date_from': '2027-01-08', 'date_to': '2027-01-12', 'days': 2})
        self.assertEqual(response.status_code, 201, response.content)
