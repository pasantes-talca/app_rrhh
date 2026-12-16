from io import BytesIO
from django.test import override_settings
from pypdf import PdfReader
from core.testing import OfflineTestCase
from perfil.models import Empresa
from horas_extra.models import HoraExtra
from django.utils import timezone


class MeetingPolicyTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.west = Empresa.objects.create(nombre="Oeste")
        self.external = Empresa.objects.create(nombre="Consultora Officient")
        self.employee.empresa_id, self.employee.plaza = self.west.pk, "San Juan"
        self.employee.save()
        self.other_employee.empresa_id, self.other_employee.plaza = self.external.pk, "Salta"
        self.other_employee.save()

    def test_external_login_and_existing_session_blocked_without_deleting_records(self):
        self.login(self.other)
        self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 403)
        response = self.post("/api/v1/auth/login", {"username": self.other.usuario, "password": "Synthetic!2026"})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["detail"], "external_employee")
        self.other.refresh_from_db()
        self.assertTrue(self.other.activo)
        self.assertIsNotNone(self.other.empleado_id)

    def test_both_consultancies_block_every_role_and_source_only_accounts(self):
        from empleados.models import Empleado
        for name in ('Consultora Officient','Consultora Bakim'):
            company, _ = Empresa.objects.get_or_create(nombre=name)
            self.other_employee.empresa_id = company.pk
            self.other_employee.save()
            for role in ('empleado','gerencia','recursos_humanos','administrador'):
                self.other.rol = self.roles[role]
                self.other.save()
                self.login(self.other)
                self.assertEqual(self.client.get('/api/v1/auth/me').status_code,403)
                result = self.post('/api/v1/auth/login',{'username':self.other.usuario,'password':'Synthetic!2026'})
                self.assertEqual(result.status_code,403)
                self.assertEqual(result.json()['detail'],'external_employee')
        source = Empleado.objects.create(nombre='Externo origen',empresa='Consultora Bakim')
        self.other.empleado_id,self.other.empleado2_id = None,source.pk
        self.other.save()
        self.login(self.other)
        self.assertEqual(self.client.get('/api/v1/auth/me').status_code,403)

    def test_regions_union_and_company_intersection(self):
        from usuarios.models import UsuarioRol
        UsuarioRol.objects.create(usuario=self.hr,rol=self.roles['gerencia'],creado_en=timezone.now())
        self.other_employee.empresa_id = self.west.pk
        self.other_employee.save()
        self.login(self.hr)
        self.assertEqual(self.post("/api/v1/company-scope", {"regions": ["cuyo"]}).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/employees").json()["total"], 1)
        self.post("/api/v1/company-scope", {"regions": ["cuyo", "salta"], "companies": ["oeste"]})
        self.assertEqual(self.client.get("/api/v1/employees").json()["total"], 2)
        self.assertEqual(self.post("/api/v1/company-scope", {"regions": ["unknown"]}).status_code, 400)
        self.login(self.owner)
        self.assertEqual(self.client.get("/api/v1/employees?regions=salta").status_code, 403)

    def test_new_selector_migrates_old_plaza_without_leaving_an_invisible_filter(self):
        from usuarios.models import UsuarioRol
        UsuarioRol.objects.create(usuario=self.hr,rol=self.roles['gerencia'],creado_en=timezone.now())
        self.login(self.hr)
        self.post("/api/v1/company-scope", {"plaza": "mendoza"})
        result = self.client.get("/api/v1/company-scope?filter_version=regions").json()
        self.assertEqual(result["selected_regions"], ["cuyo"])
        self.assertEqual(result["selected_plaza"], "")

    def test_management_scope_cannot_be_bypassed_by_query_or_session(self):
        manager = self.make_user("manager", "gerencia", self.employee.pk)
        self.login(manager)
        for query in ("", "?company=", "?companies=consultora_officient"):
            rows = self.client.get("/api/v1/employees" + query).json()["items"]
            self.assertNotIn(self.other_employee.pk, [row["id"] for row in rows])
        self.assertEqual([row["value"] for row in self.client.get("/api/v1/company-scope").json()["companies"]], [str(self.west.pk)])
        self.assertEqual(self.post("/api/v1/company-scope", {"companies": ["consultora_officient"]}).status_code, 403)

    def test_source_filters_do_not_reintroduce_external_personnel_in_absence_views(self):
        from types import SimpleNamespace
        from empleados.models import Empleado
        from core.company_scope import source_employees
        source = Empleado.objects.create(nombre="Persona externa", empresa="Consultora Officient")
        self.other.empleado2_id = source.pk
        self.other.save()
        request = SimpleNamespace(user=self.hr, query_params={}, session={}, path="/api/v1/absence")
        self.assertNotIn(source.pk, source_employees(request).values_list("pk", flat=True))
        request.path = "/api/v1/indicators/overtime"
        self.assertIn(source.pk, source_employees(request).values_list("pk", flat=True))

    def test_external_hours_and_headcount_available_without_enabling_portal(self):
        record = HoraExtra.objects.create(empleado=self.other_employee, cargador=self.hr, fecha=timezone.localdate(), cantidad_horas=2, estado="Pendiente", creado_en=timezone.now())
        self.login(self.hr)
        self.assertEqual(self.client.get("/api/v1/dashboard").json()["counts"]["active_employees"], 2)
        self.assertIn(record.pk, [row["id"] for row in self.client.get("/api/v1/overtime").json()["items"]])
        report = self.client.get(f"/api/v1/indicators/overtime?year={record.fecha.year}&month=0")
        self.assertEqual(report.status_code, 200)
        self.assertEqual(float(report.json()["hours"]), 2)
        self.assertEqual(float(report.json()["by_region"]["salta"]), 2)
        self.assertIsNone(report.json()["amount"])
        self.login(self.owner)
        self.assertEqual(self.client.get("/api/v1/indicators/overtime").status_code, 403)

    def test_management_overtime_indicators_obey_company_scope(self):
        now = timezone.now()
        for employee in (self.employee, self.other_employee):
            HoraExtra.objects.create(empleado=employee, cargador=self.hr, fecha=now.date(), cantidad_horas=2, estado="Pendiente", creado_en=now)
        manager = self.make_user("limited", "gerencia", self.employee.pk)
        self.login(manager)
        report = self.client.get(f"/api/v1/indicators/overtime?year={now.year}&month=0").json()
        self.assertEqual(float(report["hours"]), 2)
        self.assertEqual(report["employees"], 1)

    def test_dashboard_counts_all_assigned_companies_but_not_unassigned(self):
        from licencias.models import EmpleadoLegacy
        pcm = Empresa.objects.create(nombre="PCM")
        EmpleadoLegacy.objects.create(nombre_apellido="Sin clasificar", dni="TEST-UNKNOWN", estado="Activo")
        EmpleadoLegacy.objects.create(nombre_apellido="Otra empresa", dni="TEST-PCM", estado="Activo", empresa_id=pcm.pk)
        self.login(self.hr)
        self.assertEqual(self.client.get("/api/v1/dashboard").json()["counts"]["active_employees"], 3)

    @override_settings(NEWS_PUBLISHERS=["publisher"])
    def test_news_management_roles_do_not_need_nominal_permission(self):
        admin = self.make_user("admin", "administrador")
        self.login(admin)
        self.assertTrue(self.client.get("/api/v1/auth/me").json()["can_publish_news"])
        self.assertEqual(self.post("/api/v1/news", {}).status_code, 400)
        for role in ('recursos_humanos', 'gerencia'):
            user = self.make_user('publica-' + role, role)
            self.login(user)
            self.assertTrue(self.client.get('/api/v1/auth/me').json()['can_publish_news'])
            self.assertEqual(self.post('/api/v1/news', {}).status_code, 400)
        self.login(self.owner)
        self.assertFalse(self.client.get('/api/v1/auth/me').json()['can_publish_news'])
        self.assertEqual(self.post('/api/v1/news', {}).status_code, 403)
        publisher = self.make_user("publisher", "gerencia", self.employee.pk)
        self.login(publisher)
        self.assertTrue(self.client.get("/api/v1/auth/me").json()["can_publish_news"])
        # Permiso nominal válido: ahora sí debe validar el contenido.
        self.assertEqual(self.post("/api/v1/news", {}).status_code, 400)

    def test_declaration_uses_saved_own_profile_and_never_signs(self):
        self.employee.domicilio, self.employee.provincia = "Domicilio sintético <seguro>", "Mendoza"
        self.employee.save()
        response = self.client.get(f"/api/v1/profile/address-declaration?employee_id={self.other_employee.pk}")
        self.assertEqual(response.status_code, 200)
        content = b"".join(response.streaming_content)
        text = " ".join(page.extract_text() for page in PdfReader(BytesIO(content)).pages)
        self.assertIn("Domicilio sintético <seguro>", text)
        self.assertNotIn("Otra Persona", text)
        self.assertIn("no está firmado", text)
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_declaration_requires_saved_address(self):
        self.assertEqual(self.client.get("/api/v1/profile/address-declaration").status_code, 400)
