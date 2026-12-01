from unittest.mock import patch
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from core.testing import OfflineTestCase
from notificaciones.models import Notificacion
from .models import Sancion


class SanctionTests(OfflineTestCase):
    def payload(self, **values):
        return {"employee_id": self.employee.pk, "kind": "Apercibimiento", "sanction_date": str(timezone.localdate()),
            "reason": "Prueba sintética", "state": "Borrador", "observations": "Información interna", **values}

    def test_employee_cannot_manage_and_draft_is_private(self):
        self.assertEqual(self.post("/api/v1/sanctions", self.payload()).status_code, 403)
        self.login(self.hr)
        response = self.post("/api/v1/sanctions", self.payload())
        self.assertEqual(response.status_code, 201)
        self.login(self.owner)
        self.assertEqual(self.client.get("/api/v1/sanctions/active").json(), [])
        self.assertEqual(self.client.get("/api/v1/sanctions").status_code, 403)

    def test_notification_scope_and_internal_observations(self):
        self.login(self.hr)
        item = self.post("/api/v1/sanctions", self.payload(state="Notificada")).json()
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.owner.pk, referencia_id=item["id"], referencia_tipo="sancion").exists())
        self.login(self.owner)
        response = self.client.get("/api/v1/sanctions/active").json()
        self.assertEqual(len(response), 1)
        self.assertIsNone(response[0]["observations"])
        self.login(self.other)
        self.assertEqual(self.client.get("/api/v1/sanctions/active").json(), [])

    def test_suspension_and_invalid_employee_validation(self):
        self.login(self.hr)
        self.assertEqual(self.post("/api/v1/sanctions", self.payload(kind="Suspensión")).status_code, 400)
        self.assertEqual(self.post("/api/v1/sanctions", self.payload(kind="Suspensión", date_from="2026-11-27", date_to="2026-11-26", days=1)).status_code, 400)
        self.assertEqual(self.post("/api/v1/sanctions", self.payload(employee_id=99999)).status_code, 404)
        self.assertEqual(Sancion.objects.count(), 0)

    def test_private_attachment_and_path_escape_denied(self):
        self.login(self.hr)
        data = self.payload(attachment=SimpleUploadedFile("test.pdf", b"synthetic"))
        response = self.client.post("/api/v1/sanctions", data, **self.headers)
        self.assertEqual(response.status_code, 201)
        item = Sancion.objects.get()
        url = f"/api/v1/sanctions/{item.pk}/file"
        download = self.client.get(url)
        self.assertEqual(download.status_code, 200)
        download.close()
        self.login(self.owner)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.login(self.hr)
        item.ruta_archivo = "../../.env"
        item.save()
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_failed_notification_rolls_back(self):
        self.login(self.hr)
        with patch("sanciones.views.notify_employee", side_effect=RuntimeError("synthetic")), self.assertRaises(RuntimeError):
            self.post("/api/v1/sanctions", self.payload(state="Notificada"))
        self.assertFalse(Sancion.objects.exists())
