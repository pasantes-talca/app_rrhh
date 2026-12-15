from types import SimpleNamespace
from django.conf import settings
from django.utils import timezone
from core.testing import OfflineTestCase
from core.company_scope import source_employees
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa
from usuarios.models import UsuarioRol


class ManagementOnlyFilterTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.west = Empresa.objects.create(nombre='Oeste')
        self.oelsas = Empresa.objects.create(nombre='Oelsas')
        self.employee.empresa_id,self.employee.plaza = self.west.pk,'Mendoza'
        self.employee.save()
        self.other_employee.empresa_id,self.other_employee.plaza = self.oelsas.pk,'Salta'
        self.other_employee.save()
        self.west_salta = EmpleadoLegacy.objects.create(nombre_apellido='Oeste Salta',dni='TEST-WEST-SALTA',empresa_id=self.west.pk,plaza='Salta',estado='Activo')
        self.other_place = EmpleadoLegacy.objects.create(nombre_apellido='Otra plaza',dni='TEST-OELSAS-PLACE',empresa_id=self.oelsas.pk,plaza='Neuquén',estado='Activo')

    def test_only_management_role_can_read_and_modify_scope(self):
        for user in (self.owner,self.hr,self.make_user('admin-only','administrador')):
            self.login(user)
            self.assertEqual(self.client.get('/api/v1/company-scope').status_code,403)
            self.assertEqual(self.post('/api/v1/company-scope',{'companies':[]}).status_code,403)
            self.assertEqual(self.client.get('/api/v1/dashboard?company=oeste').status_code,403)
            self.assertEqual(self.client.get('/api/v1/dashboard?plazas=mendoza').status_code,403)

    def test_hr_additional_management_role_can_filter(self):
        UsuarioRol.objects.create(usuario=self.hr,rol=self.roles['gerencia'],creado_en=timezone.now())
        self.login(self.hr)
        self.assertEqual(self.client.get('/api/v1/company-scope').status_code,200)
        self.assertEqual(self.post('/api/v1/company-scope',{'companies':[str(self.oelsas.pk)]}).status_code,200)
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],2)

    def test_pure_hr_ignores_old_session_filters_but_keeps_hr_features(self):
        self.login(self.hr)
        session = self.client.session
        session['company_scope'] = [str(self.oelsas.pk)]
        session['plazas_scope'] = ['neuquén']
        session.save()
        self.client.cookies[settings.SESSION_COOKIE_NAME] = session.session_key
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],4)
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['active_employees'],4)

    def test_sol_and_ignacio_offer_west_oelsas_and_their_actual_plazas(self):
        external = Empresa.objects.create(nombre='Consultora Bakim')
        EmpleadoLegacy.objects.create(nombre_apellido='Consultora',dni='TEST-EXTERNAL',empresa_id=external.pk,plaza='Otra región',estado='Activo')
        for username in ('salonso','idbraceli'):
            user = self.make_user(username,'gerencia')
            # La restricción nominal no se elude sumando RRHH.
            UsuarioRol.objects.create(usuario=user,rol=self.roles['recursos_humanos'],creado_en=timezone.now())
            self.login(user)
            result = self.client.get('/api/v1/company-scope?filter_version=plazas').json()
            self.assertEqual({row['label'] for row in result['companies']},{'Oeste','Oelsas'})
            self.assertEqual({row['label'] for row in result['plazas']},{'Mendoza','Salta','Neuquén'})
            self.assertEqual(self.client.get('/api/v1/employees').json()['total'],4)
            self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['active_employees'],4)
            self.assertEqual(self.post('/api/v1/company-scope',{'companies':['oelsa']}).status_code,200)
            self.assertEqual(self.client.get('/api/v1/employees').json()['total'],2)
            self.assertEqual(self.post('/api/v1/company-scope',{'companies':[str(self.oelsas.pk)]}).status_code,200)
            self.assertEqual(self.post('/api/v1/company-scope',{'plazas':['otra región']}).status_code,400)
            self.assertEqual(self.post('/api/v1/company-scope',{'companies':[str(external.pk)]}).status_code,400)
            self.assertEqual(self.post('/api/v1/company-scope',{'companies':[],'plazas':['salta']}).status_code,200)
            self.assertEqual({row['id'] for row in self.client.get('/api/v1/employees').json()['items']},{self.west_salta.pk,self.other_employee.pk})
            self.assertEqual(self.post('/api/v1/company-scope',{'companies':[],'plazas':[]}).status_code,200)
            self.assertEqual(self.client.get('/api/v1/employees').json()['total'],4)
            self.assertEqual(self.client.get('/api/v1/employees?company=oelsa').json()['total'],2)
            self.assertEqual(self.client.get('/api/v1/employees?company=consultora_bakim').json()['total'],0)
            self.assertEqual(self.client.get('/api/v1/employees?company=').json()['total'],4)

    def test_named_restriction_preserves_previous_oelsas_session(self):
        user = self.make_user('salonso','gerencia')
        self.login(user)
        session = self.client.session
        session['company_scope'] = ['oelsa']
        session['plazas_scope'] = ['neuquén']
        session.save()
        self.client.cookies[settings.SESSION_COOKIE_NAME] = session.session_key
        result = self.client.get('/api/v1/company-scope?filter_version=plazas')
        self.assertEqual(result.status_code,200)
        self.assertEqual(result.json()['selected'],[str(self.oelsas.pk)])
        self.assertEqual(result.json()['selected_plazas'],['neuquén'])
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],1)

    def test_source_records_still_restricted_without_any_client_selection(self):
        first = Empleado.objects.create(nombre='Origen Oeste')
        second = Empleado.objects.create(nombre='Origen Oelsas')
        self.owner.empleado2_id,self.other.empleado2_id = first.pk,second.pk
        self.owner.save()
        self.other.save()
        manager = self.make_user('idbraceli','gerencia')
        request = SimpleNamespace(user=manager,query_params={},session={},path='/api/v1/absence')
        self.assertEqual(set(source_employees(request).values_list('pk',flat=True)),{first.pk,second.pk})
