"""Regresión del inicio original, usando únicamente fixtures sintéticos."""
from datetime import date

from django.utils import timezone

from core.testing import OfflineTestCase
from documentos.models import Documento, TipoDocumento
from licencias.models import SolicitudLicencia, TipoLicencia
from empleados.models import Empleado
from administracion.models import Configuracion
from perfil.models import Empresa


class DashboardOriginalParityTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        company = Empresa.objects.create(nombre="Oeste")
        for employee in (self.employee, self.other_employee):
            employee.empresa_id = company.pk
            employee.save()
        self.kind = TipoDocumento.objects.create(nombre="Sintético", activo=True, creado_en=timezone.now())
        for employee, user, name in (
            (self.employee, self.owner, "Enviado por empleado"),
            (self.other_employee, self.hr, "Compartido por RRHH"),
        ):
            Documento.objects.create(empleado=employee, tipo=self.kind, nombre_documento=name,
                ruta_archivo="synthetic.pdf", visible_empleado=True, estado="Activo", cargador=user, creado_en=timezone.now())
        leave_kind = TipoLicencia.objects.create(nombre="Licencia sintética", activo=True)
        for employee in (self.employee, self.other_employee):
            SolicitudLicencia.objects.create(empleado=employee, tipo_licencia=leave_kind,
                fecha_desde=date(2026, 12, 1), fecha_hasta=date(2026, 12, 2),
                estado="Pendiente", estado_supervisor="Pendiente", creado_en=timezone.now())

    def test_management_received_documents_matches_original_employee_sender_filter(self):
        self.login(self.hr)
        response = self.client.get("/api/v1/dashboard")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["counts"]["received_documents"], 1)
        self.assertEqual([item["name"] for item in data["recent_documents"]], ["Enviado por empleado"])
        self.assertEqual(len(data["recent_licenses"]), 2)

    def test_employee_activity_cannot_expose_another_employees_records(self):
        response = self.client.get("/api/v1/dashboard")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data["recent_licenses"]), 1)
        self.assertEqual(data["recent_licenses"][0]["name"], self.employee.nombre_apellido)
        self.assertEqual([item["name"] for item in data["recent_documents"]], ["Enviado por empleado"])
        self.assertNotIn(self.other_employee.nombre_apellido, str(data["recent_licenses"]))

    def test_dashboard_requires_login(self):
        self.client.logout()
        self.assertIn(self.client.get("/api/v1/dashboard").status_code, (401, 403))

    def test_greeting_uses_first_given_name_not_first_word_of_surname_first_display(self):
        source = Empleado.objects.create(id_usuario=99001, nombre="ANDREA SOLEDAD", apellido="APELLIDO SINTÉTICO")
        self.owner.nombre_mostrar = "APELLIDO SINTÉTICO ANDREA SOLEDAD"
        self.owner.empleado2_id = source.pk
        self.owner.save()
        self.login(self.owner)
        self.assertEqual(self.client.get("/api/v1/dashboard").json()["name"], "Andrea")

    def test_greeting_does_not_guess_first_name_from_unstructured_full_name(self):
        self.owner.nombre_mostrar = "APELLIDO NOMBRE SINTÉTICO"
        self.owner.save()
        self.login(self.owner)
        self.assertEqual(self.client.get("/api/v1/dashboard").json()["name"], self.owner.usuario.title())

    def test_greeting_handles_blank_given_name_without_crashing(self):
        source = Empleado.objects.create(id_usuario=99002, nombre="  ")
        self.owner.empleado2_id = source.pk
        self.owner.nombre_mostrar = "  "
        self.owner.save()
        self.login(self.owner)
        self.assertEqual(self.client.get("/api/v1/dashboard").json()["name"], "Persona")

    def test_confirmed_greeting_name_overrides_misordered_source_without_editing_it(self):
        source = Empleado.objects.create(id_usuario=99003, nombre="APELLIDO ANDREA SOLEDAD", apellido="OTRO APELLIDO")
        self.owner.empleado2_id = source.pk
        self.owner.save()
        Configuracion.objects.create(clave=f"saludo_nombre_usuario_{self.owner.pk}", valor="Andrea", actualizado_en=timezone.now())
        self.login(self.owner)
        self.assertEqual(self.client.get("/api/v1/dashboard").json()["name"], "Andrea")
        source.refresh_from_db()
        self.assertEqual(source.nombre, "APELLIDO ANDREA SOLEDAD")
