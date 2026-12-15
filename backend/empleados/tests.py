from django.utils import timezone
from django.db import IntegrityError
from unittest.mock import patch
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa
from usuarios.models import Usuario, UsuarioRol, PermisoUsuario
from administracion.models import Auditoria


class OperationalEmployeesTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.company = Empresa.objects.create(nombre="Oeste")
        self.login(self.hr)
        self.payload = {"nombre_apellido": "Alta Sintética", "dni": "SYNTH-NEW", "legajo": "NEW-3", "empresa_id": self.company.pk}

    def test_directory_and_detail_read_operational_not_replica(self):
        EmpleadoLegacy.objects.filter(pk__in=[self.employee.pk,self.other_employee.pk]).update(empresa_id=self.company.pk)
        source = Empleado.objects.create(id_usuario=901, nombre="Nombre solo Trilay", cod_usuario="synthetic-source")
        result = self.client.get("/api/v1/employees").json()
        self.assertEqual(result["total"], 2)
        self.assertEqual({row["display_name"] for row in result["items"]}, {self.employee.nombre_apellido, self.other_employee.nombre_apellido})
        detail = self.client.get(f"/api/v1/employees/{self.employee.pk}").json()
        self.assertEqual(detail["nombre_completo"], self.employee.nombre_apellido)
        self.assertEqual(detail["numero_documento"], self.employee.dni)
        self.assertTrue(Empleado.objects.filter(pk=source.pk).exists())

    def test_hr_creates_operational_employee_without_account_or_replica(self):
        users, sources = Usuario.objects.count(), Empleado.objects.count()
        result = self.post("/api/v1/employees", self.payload)
        self.assertEqual(result.status_code, 201, result.data)
        employee = EmpleadoLegacy.objects.get(pk=result.data["id"])
        self.assertEqual(employee.nombre_apellido, self.payload["nombre_apellido"])
        self.assertEqual(employee.estado, "Activo")
        self.assertIsNotNone(employee.creado_en)
        self.assertEqual(result.data["empresa"], "Oeste")
        self.assertEqual(Usuario.objects.count(), users)
        self.assertEqual(Empleado.objects.count(), sources)
        self.assertEqual(Auditoria.objects.filter(modulo="empleados", accion="crear").count(), 1)

    def test_duplicate_identities_and_invalid_inputs_do_not_create(self):
        for field, value in (("dni", self.employee.dni), ("legajo", self.employee.legajo),
                             ("empresa_id", 999999), ("correo", "invalid"), ("nombre_apellido", "  "),
                             ("supervisor_id", 999999), ("fecha_ingreso", "not-a-date"), ("jornada_horas", -2)):
            with self.subTest(field=field):
                self.assertEqual(self.post("/api/v1/employees", {**self.payload, field: value}).status_code, 400)
        self.assertEqual(EmpleadoLegacy.objects.count(), 2)

    def test_optional_unique_values_are_null_not_empty_strings(self):
        for number in (1, 2):
            result = self.post("/api/v1/employees", {"nombre_apellido": "Sintética", "dni": f"SYNTH-{number}", "legajo": " ", "cuil": ""})
            self.assertEqual(result.status_code, 201, result.data)
            self.assertIsNone(EmpleadoLegacy.objects.get(pk=result.data["id"]).legajo)

    def test_only_hr_and_administrator_can_create_including_dual_role(self):
        for role, expected in (("empleado", 403), ("gerencia", 403), ("administrador", 201)):
            user = self.make_user(f"create-{role}", role)
            self.login(user)
            self.assertEqual(self.post("/api/v1/employees", self.payload).status_code, expected)
        dual = self.make_user("dual-create", "gerencia")
        UsuarioRol.objects.create(usuario=dual, rol=self.roles["recursos_humanos"], creado_en=timezone.now())
        self.login(dual)
        self.assertEqual(self.post("/api/v1/employees", {**self.payload, "dni": "DUAL", "legajo": "DUAL"}).status_code, 201)

    def test_csrf_and_individual_create_permission_required(self):
        self.assertEqual(self.client.post("/api/v1/employees", self.payload, format="json").status_code, 403)
        PermisoUsuario.objects.create(usuario=self.hr, modulo="empleados", accion="consultar", permitido=True, actualizado_en=timezone.now())
        self.login(self.hr)
        self.assertEqual(self.client.get("/api/v1/employees").status_code, 200)
        self.assertEqual(self.post("/api/v1/employees", self.payload).status_code, 403)

    def test_duplicate_cuil_inactive_catalog_and_malformed_payload(self):
        self.employee.cuil = "SYNTH-CUIL"
        self.employee.save()
        self.assertEqual(self.post("/api/v1/employees", {**self.payload, "cuil": "SYNTH-CUIL"}).status_code, 400)
        self.company.activo = False
        self.company.save()
        self.assertEqual(self.post("/api/v1/employees", self.payload).status_code, 400)
        self.assertEqual(self.post("/api/v1/employees", ["invalid"]).status_code, 400)

    def test_database_conflict_rolls_back_employee_and_audit(self):
        with patch("empleados.views.record", side_effect=IntegrityError("synthetic conflict")):
            response = self.post("/api/v1/employees", self.payload)
        self.assertEqual(response.status_code, 409)
        self.assertFalse(EmpleadoLegacy.objects.filter(dni=self.payload["dni"]).exists())
        self.assertFalse(Auditoria.objects.filter(modulo="empleados", accion="crear").exists())
