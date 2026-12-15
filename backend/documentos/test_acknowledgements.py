from io import BytesIO
from unittest.mock import patch
from django.test import override_settings
from pypdf import PdfReader
from core.testing import OfflineTestCase
from django.utils import timezone
from .tests import pdf_upload
from .files import save_document
from .models import ConfirmacionNominal, Firma, TipoDocumento, Documento, Recibo


@override_settings(RECEIPT_SIGNATURE_MODE="name", PAYROLL_RECEIPTS_ENABLED=True)
class NameConfirmationTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        now = timezone.now()
        kind = TipoDocumento.objects.create(nombre="Recibo de sueldo", creado_en=now)
        original, stored, digest, self.path = save_document(pdf_upload(), pdf_only=True)
        document = Documento.objects.create(empleado=self.employee, tipo=kind, nombre_documento="Recibo sintético",
            nombre_archivo=original, ruta_archivo=stored, visible_empleado=True, estado="Activo", cargador=self.hr, creado_en=now)
        self.receipt = Recibo.objects.create(documento=document, empleado=self.employee, periodo="2026-11",
            hash_archivo=digest, estado="Pendiente", publicado_por=self.hr.pk, creado_en=now)
        self.base = f"/api/v1/documents/receipts/{self.receipt.pk}"
        guard = patch("documentos.acknowledgements.table_exists", return_value=True)
        guard.start()
        self.addCleanup(guard.stop)

    def submit_name(self, **changes):
        return self.post(self.base + "/confirm-name", {"full_name": self.employee.nombre_apellido,
            "consent": True, "response": "Conforme", **changes})

    def test_name_confirmation_pdf_and_original_integrity(self):
        before = self.path.read_bytes()
        self.assertEqual(self.submit_name().status_code, 200)
        self.assertFalse(Firma.objects.exists())
        acknowledgement = ConfirmacionNominal.objects.get(recibo=self.receipt)
        self.assertEqual(acknowledgement.evidencia["method"], "name")
        self.assertEqual(acknowledgement.document_hash, self.receipt.hash_archivo)
        response = self.client.get(self.base + "/file")
        self.assertEqual(response.status_code, 200)
        text = " ".join(p.extract_text() for p in PdfReader(BytesIO(b"".join(response.streaming_content))).pages)
        self.assertIn(self.employee.nombre_apellido, text)
        self.assertIn("Confirmación nominal", text)
        self.assertNotIn("Identidad verificada con passkey", text)
        self.assertEqual(self.path.read_bytes(), before)
        item = self.client.get("/api/v1/documents/receipts/list").json()["items"][0]
        self.assertTrue(item["signed"])
        self.assertTrue(item["can_view"])
        self.assertEqual(self.submit_name().status_code, 409)

    def test_requires_correct_name_explicit_consent_and_observation(self):
        for change in ({"full_name": "Otro"}, {"consent": False}, {"response": "Disconforme", "observation": " "}):
            self.assertEqual(self.submit_name(**change).status_code, 400)
        self.assertFalse(ConfirmacionNominal.objects.exists())
        self.assertEqual(self.client.get(self.base + "/file").status_code, 403)

    def test_name_confirmation_requires_owner_even_for_hr(self):
        self.login(self.hr)
        self.assertEqual(self.submit_name().status_code, 403)

    def test_hash_mismatch_does_not_confirm(self):
        self.path.write_bytes(b"changed")
        self.assertEqual(self.submit_name().status_code, 409)
        self.assertFalse(ConfirmacionNominal.objects.exists())

    def test_missing_migration_and_wrong_mode_fail_closed(self):
        with patch("documentos.acknowledgements.table_exists", return_value=False):
            self.assertEqual(self.submit_name().status_code, 503)
        with self.settings(RECEIPT_SIGNATURE_MODE="passkey"):
            self.assertEqual(self.submit_name().status_code, 403)

    def test_transaction_failure_rolls_back_confirmation_and_receipt(self):
        with patch("documentos.acknowledgements.notify_hr", side_effect=RuntimeError("synthetic")):
            with self.assertRaises(RuntimeError):
                self.submit_name()
        self.assertFalse(ConfirmacionNominal.objects.exists())
        self.receipt.refresh_from_db()
        self.assertEqual(self.receipt.estado, "Pendiente")
