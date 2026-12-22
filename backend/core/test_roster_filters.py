from core.testing import OfflineTestCase
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa
from usuarios.models import PermisoUsuario, UsuarioRol
from django.utils import timezone


class RosterFilterTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.company=Empresa.objects.create(nombre='Oeste')
        self.employee.empresa_id=self.company.pk
        self.employee.plaza='Mendoza'
        self.employee.save()
        self.other_employee.empresa_id=None
        self.other_employee.plaza='Salta'
        self.other_employee.estado='Inactivo'
        self.other_employee.save()
        self.login(self.hr)

    def rows(self,extra=''):
        response=self.client.get('/api/v1/employees?filter_context=roster'+extra)
        self.assertEqual(response.status_code,200,response.content)
        return {row['id'] for row in response.json()['items']}

    def test_hr_can_select_unassigned_alone_or_with_company_and_intersect_state_and_plaza(self):
        data=self.client.get('/api/v1/company-scope?filter_context=roster').json()
        self.assertIn({'value':'unassigned','label':'Sin empresa'},data['companies'])
        self.assertIn({'value':'salta','label':'Salta'},data['plazas'])
        self.assertEqual(self.rows(),{self.employee.pk,self.other_employee.pk})
        self.assertEqual(self.rows('&company=unassigned'),{self.other_employee.pk})
        combined=f'&companies={self.company.pk}&companies=unassigned'
        self.assertEqual(self.rows(combined),{self.employee.pk,self.other_employee.pk})
        self.assertEqual(self.rows(combined+'&plazas=salta&state=Inactivo'),{self.other_employee.pk})
        self.assertEqual(self.rows(combined+'&state=Activo'),{self.employee.pk})
        self.assertEqual(self.rows('&company=&plazas='),{self.employee.pk,self.other_employee.pk})

    def test_roster_selection_does_not_read_or_modify_global_session(self):
        UsuarioRol.objects.create(usuario=self.hr,rol=self.roles['gerencia'],creado_en=timezone.now())
        self.login(self.hr)
        self.post('/api/v1/company-scope',{'companies':[str(self.company.pk)],'plazas':['mendoza']})
        before=dict(self.client.session)
        self.assertEqual(self.rows('&company=unassigned'),{self.other_employee.pk})
        self.client.get('/api/v1/company-scope?filter_context=roster')
        self.assertEqual(dict(self.client.session),before)
        self.assertEqual(self.client.get('/api/v1/employees?company=unassigned').status_code,400)

    def test_unassigned_is_not_a_real_company_and_does_not_expand_other_roles_or_modules(self):
        self.assertFalse(Empresa.objects.filter(nombre='Sin empresa').exists())
        for user in (self.owner,self.make_user('gerente','gerencia')):
            self.login(user)
            self.assertEqual(self.client.get('/api/v1/company-scope?filter_context=roster').status_code,403)
            self.assertIn(self.client.get('/api/v1/employees?filter_context=roster&company=unassigned').status_code,(400,403))
        self.login(self.hr)
        self.assertEqual(self.client.get('/api/v1/company-scope').status_code,403)
        self.assertEqual(self.client.get('/api/v1/dashboard?filter_context=roster&company=unassigned').status_code,403)
        self.assertEqual(self.client.get('/api/v1/employees?filter_context=roster&company=999999').status_code,400)
        self.assertEqual(self.post('/api/v1/company-scope?filter_context=roster',{'companies':['unassigned']}).status_code,403)

    def test_individual_denial_and_nominal_scope_are_preserved(self):
        PermisoUsuario.objects.create(usuario=self.hr,modulo='empleados',accion='consultar',permitido=False,actualizado_en=timezone.now())
        self.assertEqual(self.client.get('/api/v1/company-scope?filter_context=roster').status_code,403)
        limited=self.make_user('salonso','recursos_humanos')
        self.login(limited)
        response=self.client.get('/api/v1/company-scope?filter_context=roster')
        self.assertEqual(response.status_code,200)
        self.assertNotIn('unassigned',[item['value'] for item in response.json()['companies']])
        self.assertEqual(self.client.get('/api/v1/employees?filter_context=roster&company=unassigned').status_code,400)
        self.assertEqual(self.rows(), {self.employee.pk})
        self.assertFalse(self.client.get('/api/v1/employees?filter_context=roster').json()['includes_unassigned'])

    def test_admin_without_hr_cannot_see_unassigned_option_or_bypass_with_old_parameter(self):
        admin = self.make_user('admin-roster', 'administrador')
        self.login(admin)
        response = self.client.get('/api/v1/company-scope?filter_context=roster')
        self.assertEqual(response.status_code, 200)
        self.assertNotIn('unassigned', [row['value'] for row in response.json()['companies']])
        self.assertNotIn('salta', [row['value'] for row in response.json()['plazas']])
        self.assertEqual(self.rows(), {self.employee.pk})
        self.assertFalse(self.client.get('/api/v1/employees?filter_context=roster').json()['includes_unassigned'])
        self.assertEqual(self.client.get('/api/v1/employees?filter_context=roster&company=unassigned').status_code, 400)
        self.assertEqual(self.client.get('/api/v1/employees?include_unassigned=true').status_code, 403)

    def test_combined_hr_role_retains_unassigned_option(self):
        admin = self.make_user('admin-with-hr', 'administrador')
        UsuarioRol.objects.create(usuario=admin, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        self.login(admin)
        response = self.client.get('/api/v1/company-scope?filter_context=roster')
        self.assertIn('unassigned', [row['value'] for row in response.json()['companies']])
        self.assertEqual(self.rows('&company=unassigned'), {self.other_employee.pk})
        self.assertEqual(self.rows(), {self.employee.pk, self.other_employee.pk})

    def test_default_inclusion_only_applies_to_hr_roster_not_global_directory_or_other_roles(self):
        self.assertEqual(self.rows(), {self.employee.pk, self.other_employee.pk})
        self.assertEqual([r['id'] for r in self.client.get('/api/v1/employees').json()['items']], [self.employee.pk])
        self.assertFalse(self.client.get('/api/v1/employees').json()['includes_unassigned'])
        for user in [self.owner, self.make_user('gerente-default', 'gerencia')]:
            self.login(user)
            response = self.client.get('/api/v1/employees?filter_context=roster')
            if user == self.owner:
                self.assertEqual(response.status_code, 403)
                continue
            self.assertEqual(response.status_code, 200)
            data = response.json()
            self.assertNotIn(self.other_employee.pk, [r['id'] for r in data['items']])
            self.assertFalse(data['includes_unassigned'])

    def test_non_hr_and_limited_hr_cannot_use_legacy_inclusion_to_expand_scope(self):
        for user in [self.owner, self.make_user('gerente-legacy', 'gerencia'), self.make_user('salonso', 'recursos_humanos')]:
            self.login(user)
            self.assertEqual(self.client.get('/api/v1/employees?include_unassigned=true').status_code, 403)
