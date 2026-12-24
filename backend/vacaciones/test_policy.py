from datetime import date
from unittest.mock import patch

from core.testing import OfflineTestCase
from licencias.models import TipoLicencia, SolicitudLicencia
from notificaciones.models import Notificacion
from perfil.models import Sector
from .policy import blocked_months


class VacationSectorPolicyTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.employee.fecha_ingreso=date(2010,1,1)
        self.employee.save(update_fields=['fecha_ingreso'])
        self.kind=TipoLicencia.objects.create(nombre='Vacaciones',activo=True)

    def sector(self,name):
        self.employee.sector_id=Sector.objects.create(nombre=name).pk if name is not None else None
        self.employee.save(update_fields=['sector_id'])

    def submit(self,start,end,legacy=False,**extra):
        return self.post('/api/v1/licenses/upload' if legacy else '/api/v1/vacations/requests',
                         {'date_from':start,'date_to':end,'type_id':self.kind.pk,'days':1,**extra})

    def test_closed_months_and_overlap_rejected_on_both_entry_points_without_reserving_or_notifying(self):
        self.sector('Producción')
        for legacy in [False,True]:
            for start,end in [('2027-11-01','2027-11-01'),('2027-12-01','2027-12-02'),
                              ('2027-10-31','2027-11-01'),('2027-10-30','2027-12-01')]:
                with self.subTest(legacy=legacy,start=start):
                    response=self.submit(start,end,legacy)
                    self.assertEqual(response.status_code,400,response.content)
                    self.assertIn('noviembre o diciembre',str(response.data))
        self.assertFalse(SolicitudLicencia.objects.exists())
        self.assertFalse(Notificacion.objects.exists())

    def test_sector_exemptions_accept_case_accents_spaces_not_partial_matches_or_missing_sector(self):
        for name in ['Administración',' ADMINISTRACION ','compras','COMPRAS',
                     'Sistemas',' SISTEMAS ','Ventas','ventas','Finanzas',
                     'FINANZAS','Contabilidad',' contabilidad ','Gerencia','GERENCIA']:
            self.sector(name)
            self.assertEqual(blocked_months(self.employee),[])
            self.assertEqual(self.client.get('/api/v1/auth/me').json()['vacation_blocked_months'],[])
        for name in ['Producción','Administración comercial','Compras y Logística','Recursos Humanos',
                     'Ventas externas','Sistemas productivos','Gerencia de Producción',None]:
            self.sector(name)
            self.assertEqual(blocked_months(self.employee),[11,12])
            self.assertEqual(self.submit('2027-12-01','2027-12-01').status_code,400)

    def test_exempt_sectors_can_request_closed_months_with_normal_balance_and_approval_rules(self):
        names=['Administración','Sistemas','Compras','Ventas','Finanzas','Contabilidad','Gerencia']
        for day,name in enumerate(names,start=1):
            self.sector(name)
            for legacy,month in [(False,11),(True,12)]:
                with self.subTest(sector=name,legacy=legacy):
                    requested=f'2027-{month:02d}-{day:02d}'
                    response=self.submit(requested,requested,legacy)
                    self.assertEqual(response.status_code,201,response.content)
                    self.assertEqual(response.data['days'],'1.00')
                    self.assertEqual(response.data['status'],'Pendiente')
        self.assertEqual(SolicitudLicencia.objects.count(),14)

    def test_boundaries_and_future_year_and_forged_sector_or_roles(self):
        self.sector('Producción')
        self.assertEqual(self.submit('2027-10-30','2027-10-31').status_code,201)
        self.assertEqual(self.submit('2028-01-01','2028-01-02').status_code,201)
        self.assertEqual(self.submit('2028-11-01','2028-11-02',sector='Compras',sector_id=999).status_code,400)
        self.hr.empleado_id=self.employee.pk
        self.hr.save(update_fields=['empleado_id'])
        self.login(self.hr)
        self.assertEqual(self.submit('2028-12-01','2028-12-02').status_code,400)

    def test_employee_sector_not_requesting_month_determines_rule_and_session_matches(self):
        self.sector('Producción')
        with patch('django.utils.timezone.localdate',return_value=date(2026,12,23)):
            self.assertEqual(self.submit('2027-01-05','2027-01-06').status_code,201)
        self.assertEqual(self.client.get('/api/v1/auth/me').json()['vacation_blocked_months'],[11,12])
        self.sector('Administración')
        self.assertEqual(self.client.get('/api/v1/auth/me').json()['vacation_blocked_months'],[])

    def test_unlinked_account_still_cannot_submit_for_another_employee(self):
        self.login(self.hr)
        self.assertEqual(self.submit('2027-01-05','2027-01-06',employee_id=self.employee.pk).status_code,400)
        self.assertFalse(SolicitudLicencia.objects.exists())
