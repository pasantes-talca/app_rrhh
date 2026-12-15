from datetime import date
from io import BytesIO
from unittest.mock import patch
from django.utils import timezone
from core.testing import OfflineTestCase
from perfil.models import Empresa
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy, TipoLicencia, SolicitudLicencia
from usuarios.models import UsuarioRol, Usuario, PermisoUsuario
from usuarios.roles import role_names, users_with_roles
from horas_extra.models import HoraExtra
from ausentismo.models import Ausencia, AusentismoEmpleado, TipoAusencia


class CompanyAndRolesTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.west = Empresa.objects.create(nombre="Oeste")
        self.west_duplicate = Empresa.objects.create(nombre="OESTE")
        self.consulting = Empresa.objects.create(nombre="Consultora")
        self.employee.empresa_id = self.west.pk
        self.employee.save()
        self.other_employee.empresa_id = self.consulting.pk
        self.other_employee.save()
        self.extra = EmpleadoLegacy.objects.create(nombre_apellido="Sintética Variante", dni="TEST-3", legajo="TEST-3", estado="Activo", empresa_id=self.west_duplicate.pk)
        self.source = Empleado.objects.create(id_usuario=501, cod_usuario="synthetic", nombre="Sintética", empresa=str(self.consulting.pk))
        self.owner.empleado2_id = self.source.pk
        self.owner.save()
        self.other_source = Empleado.objects.create(id_usuario=502, cod_usuario="other", nombre="Otra", empresa=str(self.consulting.pk))
        self.other.empleado2_id = self.other_source.pk
        self.other.save()
        self.unknown_source = Empleado.objects.create(id_usuario=503, cod_usuario="unknown", nombre="Sin empresa")
        self.fallback_source = Empleado.objects.create(id_usuario=504, cod_usuario="fallback", nombre="Variante", empresa=str(self.west_duplicate.pk))
        self.dual = self.make_user("synthetic-dual", "gerencia")
        UsuarioRol.objects.create(usuario=self.dual, rol=self.roles["recursos_humanos"], creado_en=timezone.now())
        self.login(self.dual)

    def select(self, company):
        response = self.post("/api/v1/company-scope", {"company": company})
        self.assertEqual(response.status_code, 200)

    def test_filter_options_and_invalid_selection(self):
        response = self.client.get("/api/v1/company-scope").json()
        self.assertEqual({row["value"]:row["label"] for row in response["companies"]},
                         {str(self.west.pk):"Oeste",str(self.west_duplicate.pk):"OESTE",str(self.consulting.pk):"Consultora"})
        self.assertEqual(self.post("/api/v1/company-scope", {"company": "arbitrary-sql"}).status_code, 400)
        self.assertEqual(self.client.get("/api/v1/employees?company=invalid").status_code, 400)

    def test_plaza_combines_with_companies_and_preserves_independent_selection(self):
        self.employee.plaza = 'MENDOZA'
        self.employee.save()
        self.extra.plaza = 'Salta'
        self.extra.save()
        self.other_employee.plaza, self.other_employee.provincia = 'Mendoza', 'Salta'
        self.other_employee.save()
        response = self.post('/api/v1/company-scope', {'companies':['oeste'], 'plaza':'salta'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['selected_plaza'], 'salta')
        self.assertEqual([r['id'] for r in self.client.get('/api/v1/employees').json()['items']], [self.extra.pk])
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['active_employees'], 1)
        self.post('/api/v1/company-scope', {'plaza':'mendoza'})
        self.assertEqual(self.client.get('/api/v1/company-scope').json()['selected'], ['oeste'])
        self.assertEqual([r['id'] for r in self.client.get('/api/v1/employees').json()['items']], [self.employee.pk])
        self.post('/api/v1/company-scope', {'companies':[]})
        self.assertEqual(self.client.get('/api/v1/company-scope').json()['selected_plaza'], 'mendoza')
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'], 2)
        self.post('/api/v1/company-scope', {'plaza':''})
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'], 3)

    def test_plaza_filters_linked_source_records_without_guessing_from_address(self):
        self.employee.plaza = 'Mendoza'
        self.employee.save()
        self.other_employee.plaza = 'Salta'
        self.other_employee.save()
        from types import SimpleNamespace
        from core.company_scope import source_employees
        request = SimpleNamespace(user=self.dual, query_params={}, session={'company_scope':['oeste'], 'plaza_scope':'mendoza'})
        self.assertEqual(list(source_employees(request).values_list('pk', flat=True)), [self.source.pk])
        request.session['plaza_scope'] = 'salta'
        self.assertFalse(source_employees(request).exists())
        request.session['company_scope'] = []
        self.assertEqual(list(source_employees(request).values_list('pk', flat=True)), [self.other_source.pk])

    def test_plaza_permissions_and_invalid_values(self):
        self.assertEqual(self.post('/api/v1/company-scope', {'plaza':'invalid'}).status_code, 400)
        self.assertEqual(self.client.get('/api/v1/employees?plaza=invalid').status_code, 400)
        self.login(self.owner)
        self.assertEqual(self.post('/api/v1/company-scope', {'plaza':'salta'}).status_code, 403)
        self.assertEqual(self.client.get('/api/v1/employees?plaza=salta').status_code, 403)

    def test_multiple_companies_are_unioned_and_can_be_removed(self):
        bakim = Empresa.objects.create(nombre='Consultora Bakim')
        self.other_employee.empresa_id = bakim.pk
        self.other_employee.save()
        response = self.post('/api/v1/company-scope', {'companies': ['oeste', 'consultora_bakim']})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['selected'], ['oeste', 'consultora_bakim'])
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'], 3)
        self.assertEqual(self.client.get('/api/v1/dashboard').json()['counts']['active_employees'], 3)
        self.assertEqual(self.client.get('/api/v1/company-scope').json()['selected'], ['oeste', 'consultora_bakim'])
        self.post('/api/v1/company-scope', {'companies': ['consultora_bakim']})
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'], 1)
        self.post('/api/v1/company-scope', {'companies': []})
        self.assertEqual(self.client.get('/api/v1/employees').json()['total'], 3)

    def test_multiple_scope_validation_permissions_and_legacy_session(self):
        for body in ({'companies': ['invalid']}, {'companies': 'oeste'}, {'companies': [], 'company': 'oeste'}, {}):
            self.assertEqual(self.post('/api/v1/company-scope', body).status_code, 400)
        self.select('oeste')
        self.assertEqual(self.client.get('/api/v1/company-scope').json()['selected'], ['oeste'])
        self.select('pcm')
        self.assertEqual(self.client.get('/api/v1/company-scope').json()['selected'], ['pcm'])
        self.login(self.owner)
        self.assertEqual(self.post('/api/v1/company-scope', {'companies': ['oeste']}).status_code, 403)
        self.assertEqual(self.client.get('/api/v1/employees?companies=oeste').status_code, 403)

    def test_source_filter_uses_linked_employee_company_before_stale_text(self):
        self.select("oeste")
        response = self.client.get("/api/v1/employees").json()
        self.assertEqual({item["id"] for item in response["items"]}, {self.employee.pk, self.extra.pk})
        self.select("consultora")
        self.assertEqual([item["id"] for item in self.client.get("/api/v1/employees").json()["items"]], [self.other_employee.pk])
        self.select("")
        self.assertEqual(self.client.get("/api/v1/employees").json()["total"], 3)

    def test_consultants_with_company_are_visible_in_directory(self):
        officient = Empresa.objects.create(nombre="CONSULTORA OFFICIENT")
        bakim = Empresa.objects.create(nombre="Consultora Bakim")
        self.employee.empresa_id = officient.pk
        self.employee.save()
        self.extra.empresa_id = bakim.pk
        self.extra.save()
        self.select("consultora_officient")
        self.assertEqual(self.client.get("/api/v1/employees").json()["total"], 1)
        self.select("consultora_bakim")
        self.assertEqual(self.client.get("/api/v1/employees").json()["total"], 1)
        self.select("consultora")
        self.assertEqual(self.client.get("/api/v1/employees").json()["total"], 3)

    def test_oelsas_includes_legacy_spelling_without_guessing_unassigned_people(self):
        first = Empresa.objects.create(nombre="OELSA")
        second = Empresa.objects.create(nombre="OELSAS")
        self.employee.empresa_id = first.pk
        self.employee.save()
        self.extra.empresa_id = second.pk
        self.extra.save()
        self.other_employee.empresa_id = None
        self.other_employee.save()
        self.select("oelsa")
        self.assertEqual({r["id"] for r in self.client.get("/api/v1/employees").json()["items"]}, {self.employee.pk, self.extra.pk})

    def test_source_scope_still_prefers_linked_operational_company(self):
        from types import SimpleNamespace
        from core.company_scope import source_employees
        request = SimpleNamespace(user=self.dual, query_params={"company": "oeste"}, session={})
        self.assertEqual(set(source_employees(request).values_list("pk", flat=True)), {self.source.pk, self.fallback_source.pk})

    def test_duplicate_company_names_are_grouped_and_unassigned_not_guessed(self):
        self.select("oeste")
        self.assertEqual(self.client.get("/api/v1/dashboard").json()["counts"]["active_employees"], 2)
        self.select("pcm")
        self.assertEqual(self.client.get("/api/v1/employees").json()["total"], 0)
        self.assertEqual(self.client.get("/api/v1/dashboard").json()["counts"]["active_employees"], 0)

    def test_employee_cannot_set_scope_or_read_other_companies(self):
        self.login(self.owner)
        self.assertEqual(self.post("/api/v1/company-scope", {"company": "consultora"}).status_code, 403)
        self.assertEqual(self.client.get("/api/v1/employees?company=consultora").status_code, 403)

    def test_dual_role_combines_hr_and_management_without_admin(self):
        self.login(self.dual)
        user = self.client.get("/api/v1/auth/me").json()
        self.assertEqual(set(user["roles"]), {"gerencia", "recursos_humanos"})
        self.assertEqual(user["role"], "gerencia")
        for path in ("/api/v1/documents/employees", "/api/v1/indicators/absence?year=2026&month=1", "/api/v1/company-scope"):
            self.assertEqual(self.client.get(path).status_code, 200, path)
        self.assertEqual(self.client.get("/api/v1/administration/summary").status_code, 403)
        self.assertIn(self.dual.pk, users_with_roles(Usuario.objects.all(), "recursos_humanos").values_list("pk", flat=True))

    def test_individual_permission_denial_still_applies_with_both_roles(self):
        PermisoUsuario.objects.create(usuario=self.dual, modulo="_config", accion="_configured", permitido=True, actualizado_en=timezone.now())
        self.login(self.dual)
        self.assertEqual(self.client.get("/api/v1/overtime").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/employees").status_code, 403)

    def test_additional_role_cannot_escalate_to_system_administrator(self):
        UsuarioRol.objects.create(usuario=self.dual, rol=self.roles["administrador"], creado_en=timezone.now())
        self.assertNotIn("administrador", role_names(self.dual))

    def test_overtime_list_and_export_use_same_company(self):
        first = HoraExtra.objects.create(empleado=self.employee, cargador=self.hr, fecha=date(2026, 1, 5), cantidad_horas=2, estado="Aprobado", creado_en=timezone.now())
        HoraExtra.objects.create(empleado=self.other_employee, cargador=self.hr, fecha=date(2026, 1, 5), cantidad_horas=3, estado="Aprobado", creado_en=timezone.now())
        self.select("oeste")
        self.assertEqual([row["id"] for row in self.client.get("/api/v1/overtime").json()["items"]], [first.pk])
        with patch("horas_extra.views.export_archive", return_value=BytesIO(b"synthetic")) as export:
            response = self.client.get("/api/v1/overtime/export")
        self.assertEqual(response.status_code, 200)
        response.close()
        self.assertEqual([row.pk for row in export.call_args.args[0]], [first.pk])

    def test_absence_details_and_indicator_denominators_follow_company(self):
        kind = TipoAusencia.objects.create(codigo=1, categoria="MEDICA", descripcion="Prueba")
        for source, employee in ((self.source, self.employee), (self.other_source, self.other_employee)):
            AusentismoEmpleado.objects.create(empleado2_id=source.pk, legajo=employee.legajo, nombre="Sintética", fecha_ingreso=date(2020, 1, 1))
            Ausencia.objects.create(empleado2=source, tipo=kind, fecha_inicio=date(2026, 1, 5), fecha_fin=date(2026, 1, 5), dias_calendario=1, legajo_origen=employee.legajo, nombre_origen="Sintética")
        self.login(self.dual)
        self.select("oeste")
        response = self.client.get("/api/v1/indicators/absence?year=2026&month=1").json()
        self.assertEqual(response["active_employees"], 1)
        self.assertEqual(response["absent_employees"], 1)
        self.assertEqual(len(response["detail"]), 1)
        self.assertEqual(response["detail"][0]["employee_number"], self.employee.legajo)
