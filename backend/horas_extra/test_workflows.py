from datetime import timedelta
from io import BytesIO
from unittest.mock import patch
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from openpyxl import load_workbook, Workbook
from core.testing import OfflineTestCase
from notificaciones.models import Notificacion
from perfil.models import Empresa
from usuarios.models import PermisoUsuario
from .models import HoraExtra
from .reports import round_hours


class OvertimeTests(OfflineTestCase):
    def submit(self, **values):
        return self.post("/api/v1/overtime", {"date": str(timezone.localdate()), "hours": "1.25", "reason": "Prueba", **values})

    def test_employee_submission_scope_notification_and_duplicate(self):
        response = self.submit()
        self.assertEqual(response.status_code, 201)
        item = response.json()
        self.assertTrue(item["manually_loaded_by_employee"])
        self.assertEqual(Notificacion.objects.filter(usuario_id=self.hr.pk).count(), 1)
        self.assertEqual(self.submit().status_code, 409)
        self.login(self.other)
        self.assertEqual(self.client.get("/api/v1/overtime").json()["items"], [])
        self.assertEqual(self.post(f'/api/v1/overtime/{item["id"]}/approve', {}).status_code, 403)

    def test_bounds_and_future(self):
        for hours in ("0", "0.24", "16.01", "NaN", "-1"):
            self.assertEqual(self.submit(hours=hours).status_code, 400)
        self.assertEqual(self.submit(date=str(timezone.localdate()+timedelta(days=1))).status_code, 400)

    def test_hr_approval_and_employee_notification(self):
        item = self.submit().json()
        self.login(self.hr)
        self.assertEqual(self.submit().status_code, 403)
        response = self.post(f'/api/v1/overtime/{item["id"]}/approve', {})
        self.assertEqual(response.json()["state"], "Aprobado")
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.owner.pk, referencia_tipo="horas_extra").exists())

    def test_csrf_and_granular_permissions(self):
        self.assertEqual(self.client.post("/api/v1/overtime", {}, format="json").status_code, 403)
        PermisoUsuario.objects.create(usuario=self.owner, modulo="_config", accion="_configured", permitido=True, actualizado_en=timezone.now())
        self.assertEqual(self.submit().status_code, 403)
        self.assertEqual(self.client.get("/api/v1/overtime").status_code, 403)

    def test_import_is_idempotent_and_preserves_rounding(self):
        self.employee.cuil, self.employee.jornada_horas = "20-12345678-9", 8
        self.employee.save()
        self.login(self.hr)
        data = b"CUIT,Fecha,Entradas,Salidas,Total Hs\n20-12345678-9,26/11/26,08:00,17:45,09:45\n"
        for created, skipped in ((1, 0), (0, 1)):
            response = self.client.post("/api/v1/overtime/import", {"report": SimpleUploadedFile("report.csv", data)}, **self.headers)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual((response.json()["created"], response.json()["skipped"]), (created, skipped))
        self.assertEqual(HoraExtra.objects.get().cantidad_horas, 2)
        self.assertEqual([round_hours(value) for value in (-1, .74, .75, 1.74, 1.75)], [0, 0, 1, 1, 2])

    def test_export_template_coordinates_and_manual_pending_exclusion(self):
        template = self.root / "synthetic-template.xlsx"
        Workbook().save(template)
        self.submit()
        self.login(self.hr)
        self.assertEqual(self.client.get("/api/v1/overtime/export").status_code, 404)
        item = HoraExtra.objects.get()
        item.estado = "Aprobado"
        item.save()
        company = Empresa.objects.create(nombre="Prueba", tarifa_lav=10, tarifa_sab=20, tarifa_dom_fer=30)
        self.employee.empresa_id = company.pk
        self.employee.save()
        with self.settings(OVERTIME_TEMPLATE=template):
            response = self.client.get("/api/v1/overtime/export")
        self.assertEqual(response.status_code, 200)
        workbook = load_workbook(BytesIO(b"".join(response.streaming_content)))
        self.assertEqual(workbook.active.cell(7, 4).value, self.employee.nombre_apellido)

    def test_export_does_not_invent_missing_liquidation_template(self):
        item = self.submit().json()
        self.login(self.hr)
        self.post(f'/api/v1/overtime/{item["id"]}/approve', {})
        with self.settings(OVERTIME_TEMPLATE=self.root / "missing.xlsx"):
            self.assertEqual(self.client.get("/api/v1/overtime/export").status_code, 400)

    def test_failed_notification_rolls_back_submission(self):
        with patch("horas_extra.views.notify", side_effect=RuntimeError("synthetic")), self.assertRaises(RuntimeError):
            self.submit()
        self.assertEqual(HoraExtra.objects.count(), 0)

    def test_bad_report_is_a_client_error_and_clear_requires_confirmation(self):
        self.submit()
        self.login(self.hr)
        response = self.client.post("/api/v1/overtime/import", {"report": SimpleUploadedFile("bad.xls", b"not an Excel report")}, **self.headers)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.post("/api/v1/overtime/clear", {"confirmation": "no"}).status_code, 400)
        self.assertEqual(HoraExtra.objects.count(), 1)
        self.assertEqual(self.post("/api/v1/overtime/clear", {"confirmation": "ELIMINAR"}).status_code, 204)
        self.assertFalse(HoraExtra.objects.exists())
