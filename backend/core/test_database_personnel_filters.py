"""Contrato del selector: empresa_id y plazas de rrhh.empleados, sin adivinar datos."""
from types import SimpleNamespace
from django.test import override_settings
from core.testing import OfflineTestCase
from core.company_scope import source_employees
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa
from usuarios.models import UsuarioRol
from django.utils import timezone


class DatabasePersonnelFilterTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.west = Empresa.objects.create(nombre="Oeste")
        self.external = Empresa.objects.create(nombre="Consultora Officient")
        self.pcm = Empresa.objects.create(nombre="PCM")
        self.unused = Empresa.objects.create(nombre="Sin fichas")
        self.employee.empresa_id, self.employee.plaza = self.west.pk, " MENDOZA "
        self.employee.provincia = "Salta"
        self.employee.save()
        self.other_employee.empresa_id, self.other_employee.plaza = self.external.pk, "Salta"
        self.other_employee.save()
        self.third = EmpleadoLegacy.objects.create(nombre_apellido="Persona tercera", dni="TEST-THIRD", empresa_id=self.pcm.pk, plaza="Neuquén", estado="Activo")
        self.unassigned = EmpleadoLegacy.objects.create(nombre_apellido="Sin empresa", dni="TEST-UNASSIGNED", plaza="Plaza sin empresa", estado="Activo")
        UsuarioRol.objects.create(usuario=self.hr,rol=self.roles['gerencia'],creado_en=timezone.now())
        self.login(self.hr)

    def selection(self, **data):
        response = self.post("/api/v1/company-scope", data)
        self.assertEqual(response.status_code, 200, response.data)
        return response.json()

    def test_options_use_actual_company_ids_and_plazas_not_province(self):
        result = self.client.get("/api/v1/company-scope?filter_version=plazas").json()
        self.assertEqual({row['value']:row['label'] for row in result['companies']},
                         {str(self.west.pk):'Oeste',str(self.external.pk):'Consultora Officient',str(self.pcm.pk):'PCM'})
        self.assertEqual({row['value']:row['label'] for row in result['plazas']},
                         {'mendoza':'Mendoza','salta':'Salta','neuquén':'Neuquén'})
        self.assertEqual(result['selected_plazas'],[])

    def test_headcount_counts_active_assigned_and_directory_all_assigned(self):
        self.third.estado = "Baja"
        self.third.save()
        EmpleadoLegacy.objects.create(nombre_apellido="Estado pendiente", dni="TEST-NO-STATE", empresa_id=self.west.pk)
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],4)
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['active_employees'],2)

    def test_company_ids_and_multiple_plazas_intersect_and_persist(self):
        self.selection(companies=[str(self.west.pk),str(self.external.pk)], plazas=['mendoza','salta'])
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],2)
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['active_employees'],2)
        self.selection(plazas=['salta'])
        rows = self.client.get('/api/v1/employees').json()['items']
        self.assertEqual([row['id'] for row in rows],[self.other_employee.pk])
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['active_employees'],1)
        self.selection(companies=[str(self.west.pk)])
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],0)
        self.selection(plazas=[])
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],1)
        self.selection(companies=[])
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],3)

    def test_same_company_label_does_not_merge_different_ids(self):
        other_west = Empresa.objects.create(nombre='OESTE')
        self.third.empresa_id = other_west.pk
        self.third.save()
        self.selection(companies=[str(other_west.pk)])
        self.assertEqual([row['id'] for row in self.client.get('/api/v1/employees').json()['items']],[self.third.pk])

    def test_legacy_cuyo_migrates_to_actual_places_without_hidden_filter(self):
        self.selection(companies=['oeste'], regions=['cuyo'])
        result = self.client.get('/api/v1/company-scope?filter_version=plazas').json()
        self.assertEqual(result['selected'],[str(self.west.pk)])
        self.assertEqual(result['selected_plazas'],['mendoza'])
        self.assertNotIn('region_scope',self.client.session)
        self.assertNotIn('plaza_scope',self.client.session)
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'],1)

    def test_bad_values_and_employee_filter_attempts_rejected(self):
        for body in ({'companies':['99999']},{'plazas':['unknown']},{'plazas':'salta'},
                     {'plazas':['salta'],'regions':['salta']}):
            self.assertEqual(self.post('/api/v1/company-scope',body).status_code,400)
        self.assertEqual(self.client.get('/api/v1/employees?plazas=unknown').status_code,400)
        self.login(self.owner)
        self.assertEqual(self.post('/api/v1/company-scope',{'plazas':['salta']}).status_code,403)
        self.assertEqual(self.client.get('/api/v1/dashboard?plazas=salta').status_code,403)

    def test_limited_management_cannot_select_external_company_id_or_plaza(self):
        manager = self.make_user('limited-manager','gerencia')
        self.login(manager)
        result = self.client.get('/api/v1/company-scope?filter_version=plazas').json()
        self.assertEqual([row['value'] for row in result['companies']],[str(self.west.pk)])
        self.assertEqual([row['value'] for row in result['plazas']],['mendoza'])
        self.assertEqual(self.post('/api/v1/company-scope',{'companies':[str(self.external.pk)]}).status_code,400)
        self.assertEqual(self.post('/api/v1/company-scope',{'plazas':['salta']}).status_code,400)
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['active_employees'],1)

    @override_settings(LIMITED_MANAGEMENT_USERS=['rrhh'])
    def test_nominal_restriction_still_limits_hr(self):
        result = self.client.get('/api/v1/company-scope?filter_version=plazas').json()
        self.assertEqual([row['value'] for row in result['companies']],[str(self.west.pk)])

    def test_source_plaza_uses_explicit_master_link_not_source_address(self):
        source = Empleado.objects.create(nombre='Persona origen',empresa='Oeste',provincia='Salta')
        self.owner.empleado2_id = source.pk
        self.owner.save()
        request = SimpleNamespace(user=self.hr,session={'plazas_scope':['mendoza']},query_params={},path='/api/v1/absence')
        self.assertEqual(list(source_employees(request).values_list('pk',flat=True)),[source.pk])
        request.session['plazas_scope'] = ['salta']
        self.assertFalse(source_employees(request).exists())

    def test_consultant_detail_available_but_login_still_blocked(self):
        self.assertEqual(self.client.get(f'/api/v1/employees/{self.other_employee.pk}').status_code,200)
        self.login(self.other)
        self.assertEqual(self.client.get('/api/v1/auth/me').status_code,403)
