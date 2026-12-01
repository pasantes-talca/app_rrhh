"""Regresión del inicio original, usando únicamente fixtures sintéticos."""
from datetime import date

from django.utils import timezone

from core.testing import OfflineTestCase
from documentos.models import Documento, TipoDocumento
from licencias.models import SolicitudLicencia, TipoLicencia


class DashboardOriginalParityTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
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
