from datetime import date

from django.utils import timezone

from core.testing import OfflineTestCase
from licencias.models import EmpleadoLegacy, SolicitudLicencia, TipoLicencia
from perfil.models import Empresa


class DashboardPendingCountsTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.west = Empresa.objects.create(nombre='Oeste')
        self.east = Empresa.objects.create(nombre='Oelsas')
        self.employee.empresa_id, self.employee.plaza = self.west.pk, 'Mendoza'
        self.employee.save()
        self.other_employee.empresa_id, self.other_employee.plaza = self.east.pk, 'Salta'
        self.other_employee.save()
        self.vacation = TipoLicencia.objects.create(nombre='Vacaciones', activo=True)
        self.accented = TipoLicencia.objects.create(nombre='VACACIÓN anual', activo=True)
        self.leave = TipoLicencia.objects.create(nombre='Enfermedad', activo=True)
        self.manager = self.make_user('gestion', 'gerencia')

    def create(self, employee, kind, state='Pendiente', supervisor='Pendiente'):
        return SolicitudLicencia.objects.create(empleado=employee, tipo_licencia=kind,
            fecha_desde=date(2026, 12, 1), fecha_hasta=date(2026, 12, 2),
            estado=state, estado_supervisor=supervisor, creado_en=timezone.now())

    def counts(self, user):
        self.login(user)
        response = self.client.get('/api/v1/dashboard')
        self.assertEqual(response.status_code, 200)
        return response.json()['counts']

    def test_separate_pending_vacations_and_leaves_without_double_counting(self):
        self.create(self.employee, self.vacation)
        self.create(self.other_employee, self.accented, supervisor='Aprobada')
        self.create(self.employee, self.leave)
        for state in ['Aprobada', 'Rechazada']:
            self.create(self.employee, self.vacation, state)
            self.create(self.employee, self.leave, state)
        for user in [self.hr, self.manager]:
            counts = self.counts(user)
            self.assertEqual(counts['pending_vacations'], 2)
            self.assertEqual(counts['pending_licenses'], 1)
        counts = self.counts(self.owner)
        self.assertEqual(counts['pending_vacations'], 1)
        self.assertEqual(counts['pending_licenses'], 1)
        self.assertEqual(counts['received_documents'], 0)
        self.assertEqual(counts['pending_overtime'], 0)

    def test_vacations_respect_company_plaza_and_exclude_external_consultancies(self):
        self.create(self.employee, self.vacation)
        self.create(self.other_employee, self.vacation)
        external = EmpleadoLegacy.objects.create(nombre_apellido='Externo sintético', estado='Activo',
            empresa_id=Empresa.objects.create(nombre='Consultora Bakim').pk, plaza='Mendoza')
        self.create(external, self.vacation)
        self.assertEqual(self.counts(self.manager)['pending_vacations'], 2)
        self.assertEqual(self.post('/api/v1/company-scope', {'companies': ['oeste']}).status_code, 200)
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['pending_vacations'], 1)
        self.assertEqual(self.post('/api/v1/company-scope', {'plazas': ['salta']}).status_code, 200)
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['pending_vacations'], 0)
        self.assertEqual(self.post('/api/v1/company-scope', {'companies': []}).status_code, 200)
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['pending_vacations'], 1)

    def test_personal_account_without_employee_sees_no_pending_requests(self):
        self.create(self.employee, self.vacation)
        self.create(self.employee, self.leave)
        unlinked = self.make_user('sin-ficha', 'empleado')
        counts = self.counts(unlinked)
        self.assertEqual(counts['pending_vacations'], 0)
        self.assertEqual(counts['pending_licenses'], 0)
