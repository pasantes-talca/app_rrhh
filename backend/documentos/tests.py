import base64
import hashlib
import json
from datetime import timedelta
from io import BytesIO
from unittest.mock import patch

import cbor2
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from django.utils import timezone
from django.test import override_settings
from django.core.files.uploadedfile import SimpleUploadedFile
from pypdf import PdfReader
from reportlab.pdfgen import canvas

from core.testing import OfflineTestCase
from notificaciones.models import Notificacion
from administracion.models import Auditoria
from .models import TipoDocumento, Documento, Recibo, Credencial, Desafio, Firma
from .files import save_document, document_path


def b64(value):
    return base64.urlsafe_b64encode(value).decode().rstrip("=")


def pdf_upload():
    output = BytesIO()
    pdf = canvas.Canvas(output, invariant=1)
    pdf.drawString(50, 700, "Synthetic receipt - original content")
    pdf.save()
    return SimpleUploadedFile("prueba.pdf", output.getvalue(), content_type="application/pdf")


def assertion(options, key, uv=True, origin="http://localhost:5173", counter=1, credential_id=b"synthetic-credential"):
    data = json.dumps({"type": "webauthn.get", "challenge": options["publicKey"]["challenge"], "origin": origin}).encode()
    auth = hashlib.sha256(b"localhost").digest() + bytes([5 if uv else 1]) + counter.to_bytes(4, "big")
    signature = key.sign(auth + hashlib.sha256(data).digest(), ec.ECDSA(hashes.SHA256()))
    return {"id": b64(credential_id), "rawId": b64(credential_id), "type": "public-key", "response": {
        "clientDataJSON": b64(data), "authenticatorData": b64(auth), "signature": b64(signature), "userHandle": None}}


def attestation(options, key, uv=True):
    public = key.public_key().public_numbers()
    cose = cbor2.dumps({1: 2, 3: -7, -1: 1, -2: public.x.to_bytes(32, "big"), -3: public.y.to_bytes(32, "big")})
    identifier = b"registered-test-key"
    auth = hashlib.sha256(b"localhost").digest() + bytes([0x45 if uv else 0x41]) + bytes(4) + bytes(16) + len(identifier).to_bytes(2, "big") + identifier + cose
    data = json.dumps({"type": "webauthn.create", "challenge": options["publicKey"]["challenge"], "origin": "http://localhost:5173"}).encode()
    return {"id": b64(identifier), "rawId": b64(identifier), "type": "public-key", "response": {
        "clientDataJSON": b64(data), "attestationObject": b64(cbor2.dumps({"fmt": "none", "attStmt": {}, "authData": auth}))}}


@override_settings(PAYROLL_RECEIPTS_ENABLED=True)
class ReceiptTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        now = timezone.now()
        self.kind = TipoDocumento.objects.create(nombre="Recibo de sueldo", creado_en=now)
        original, stored, digest, self.path = save_document(pdf_upload(), pdf_only=True)
        self.document = Documento.objects.create(empleado=self.employee, tipo=self.kind, nombre_documento="Recibo sintético",
            nombre_archivo=original, ruta_archivo=stored, visible_empleado=True, estado="Activo", cargador=self.hr, creado_en=now)
        self.receipt = Recibo.objects.create(documento=self.document, empleado=self.employee, periodo="2026-11",
            hash_archivo=digest, estado="Pendiente", publicado_por=self.hr.pk, creado_en=now)
        self.key = ec.generate_private_key(ec.SECP256R1())
        public = self.key.public_key().public_numbers()
        cose = cbor2.dumps({1: 2, 3: -7, -1: 1, -2: public.x.to_bytes(32, "big"), -3: public.y.to_bytes(32, "big")})
        self.credential = Credencial.objects.create(usuario=self.owner, credential_id=b64(b"synthetic-credential"), public_key=cose, sign_count=0, creado_en=now)
        self.base = f"/api/v1/documents/receipts/{self.receipt.pk}"

    def options(self, **data):
        return self.post(self.base + "/passkeys/options", {"purpose": "sign", "respuesta": "Conforme", "observacion": "", **data})

    def verify(self, result, credential=None):
        return self.post(self.base + "/passkeys/verify", {"purpose": "sign", "challenge_id": result["challenge_id"],
            "credential": credential if credential is not None else assertion(result, self.key)})

    def test_unsigned_pdf_blocked_including_generic_document_link(self):
        for url in (self.base + "/file", self.base + "/file?download=true",
                    f"/api/v1/documents/files/{self.document.pk}", f"/api/v1/documents/files/{self.document.pk}?download=true"):
            self.assertEqual(self.client.get(url).status_code, 403)
        item = self.client.get("/api/v1/documents/receipts/list").json()["items"][0]
        self.assertFalse(item["signed"])
        self.assertFalse(item["can_view"])
        self.assertTrue(item["can_sign"])
        self.receipt.refresh_from_db()
        self.assertIsNone(self.receipt.visualizado_en)

    def test_manual_confirmation_does_not_unlock_pdf_without_verified_signature(self):
        self.receipt.estado = self.receipt.respuesta = "Conforme"
        self.receipt.respondido_en = timezone.now()
        self.receipt.save()
        self.assertEqual(self.client.get(self.base + "/file?download=true").status_code, 403)
        self.assertFalse(self.client.get("/api/v1/documents/receipts/list").json()["items"][0]["can_view"])
        self.assertEqual(self.post(self.base + "/respond", {"response": "Conforme"}).status_code, 403)

    def test_signed_pdf_from_generic_document_route_also_contains_signer_name(self):
        result = self.options().json()
        self.assertEqual(self.verify(result).status_code, 200)
        response = self.client.get(f"/api/v1/documents/files/{self.document.pk}?download=true")
        self.assertEqual(response.status_code, 200)
        reader = PdfReader(BytesIO(b"".join(response.streaming_content)))
        self.assertIn(self.employee.nombre_apellido, reader.pages[-1].extract_text())
        self.assertIn("firmado.pdf", response["Content-Disposition"])

    def test_signature_name_is_in_bottom_right_band(self):
        result = self.options().json()
        self.assertEqual(self.verify(result).status_code, 200)
        response = self.client.get(self.base + "/file")
        page = PdfReader(BytesIO(b"".join(response.streaming_content))).pages[-1]
        matches = []

        def locate(text, cm, tm, font, size):
            if self.employee.nombre_apellido in text:
                matches.append((cm[4] + tm[4], cm[5] + tm[5]))

        page.extract_text(visitor_text=locate)
        self.assertTrue(matches)
        for x, y in matches:
            self.assertGreater(x, float(page.mediabox.width) / 2)
            self.assertLess(y, 104)

    def test_valid_signature_commits_evidence_counter_and_notifications(self):
        result = self.options().json()
        self.assertEqual(self.verify(result).status_code, 200)
        self.receipt.refresh_from_db()
        self.credential.refresh_from_db()
        self.assertEqual(self.receipt.estado, "Conforme")
        self.assertEqual(self.credential.sign_count, 1)
        self.assertEqual(Firma.objects.get().document_hash, self.receipt.hash_archivo)
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.hr.pk).exists())
        event = Auditoria.objects.get(accion="recibo_firmado")
        self.assertEqual(json.loads(event.detalle), {"record_id": self.receipt.pk})
        self.assertNotIn(result["challenge_id"], event.detalle)

    def test_pdf_contains_immutable_name_and_preserves_original(self):
        original = self.path.read_bytes()
        result = self.options().json()
        credential = assertion(result, self.key)
        credential["talca_receipt"] = {"signer_name": "Injected identity"}
        self.assertEqual(self.verify(result, credential).status_code, 200)
        self.employee.nombre_apellido = "Nombre posterior"
        self.employee.save()
        response = self.client.get(self.base + "/file?download=true")
        self.assertEqual(response.status_code, 200)
        content = b"".join(response.streaming_content)
        reader = PdfReader(BytesIO(content))
        text = "".join(page.extract_text() for page in reader.pages)
        self.assertIn("Persona Sintética", text)
        self.assertNotIn("Injected identity", text)
        self.assertNotIn("Nombre posterior", text)
        self.assertIn("Synthetic receipt - original content", text)
        self.assertGreater(float(reader.pages[-1].mediabox.height), float(PdfReader(BytesIO(original)).pages[-1].mediabox.height))
        self.assertEqual(self.path.read_bytes(), original)
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_invalid_crypto_consumes_challenge_without_response(self):
        for case in ("uv", "origin", "key", "challenge"):
            with self.subTest(case=case):
                result = self.options().json()
                signed = result if case != "challenge" else {**result, "publicKey": {**result["publicKey"], "challenge": b64(b"wrong")}}
                key = ec.generate_private_key(ec.SECP256R1()) if case == "key" else self.key
                credential = assertion(signed, key, uv=case != "uv", origin="https://wrong.invalid" if case == "origin" else "http://localhost:5173")
                self.assertEqual(self.verify(result, credential).status_code, 400)
                self.assertIsNotNone(Desafio.objects.get(pk=result["challenge_id"]).consumed_at)
                self.assertFalse(Firma.objects.exists())
                self.receipt.refresh_from_db()
                self.assertEqual(self.receipt.estado, "Pendiente")
                self.credential.refresh_from_db()
                self.assertEqual(self.credential.sign_count, 0)

    def test_expired_replayed_and_other_session_challenges(self):
        for case in ("expired", "replayed", "session"):
            result = self.options().json()
            challenge = Desafio.objects.get(pk=result["challenge_id"])
            if case == "expired":
                challenge.expires_at = timezone.now() - timedelta(seconds=1)
            elif case == "replayed":
                challenge.consumed_at = timezone.now()
            else:
                challenge.session_binding = "another-session"
            challenge.save()
            self.assertEqual(self.verify(result).status_code, 400)
        self.assertFalse(Firma.objects.exists())

    def test_receipt_cannot_be_signed_twice(self):
        result = self.options().json()
        self.assertEqual(self.verify(result).status_code, 200)
        self.assertEqual(self.verify(result).status_code, 409)
        self.assertEqual(self.options().status_code, 409)
        self.assertEqual(Firma.objects.count(), 1)

    def test_cloned_counter_is_rejected_on_a_new_receipt(self):
        result = self.options().json()
        self.assertEqual(self.verify(result).status_code, 200)
        doc = Documento.objects.create(empleado=self.employee, tipo=self.kind, nombre_documento="Segundo recibo",
            nombre_archivo="test.pdf", ruta_archivo=self.document.ruta_archivo, visible_empleado=True,
            estado="Activo", cargador=self.hr, creado_en=timezone.now())
        receipt = Recibo.objects.create(documento=doc, empleado=self.employee, periodo="2026-12",
            hash_archivo=self.receipt.hash_archivo, estado="Pendiente", publicado_por=self.hr.pk, creado_en=timezone.now())
        self.base = f"/api/v1/documents/receipts/{receipt.pk}"
        result = self.options().json()
        self.assertEqual(self.verify(result, assertion(result, self.key, counter=1)).status_code, 400)
        receipt.refresh_from_db()
        self.assertEqual(receipt.estado, "Pendiente")
        self.assertEqual(Firma.objects.count(), 1)

    def test_credential_from_another_user_cannot_sign_my_receipt(self):
        Credencial.objects.create(usuario=self.other, credential_id=b64(b"foreign-key"), public_key=self.credential.public_key,
            sign_count=0, creado_en=timezone.now())
        result = self.options().json()
        self.assertEqual(self.verify(result, assertion(result, self.key, credential_id=b"foreign-key")).status_code, 403)
        self.assertFalse(Firma.objects.exists())

    def test_tampered_pdf_blocks_signing_and_signed_download(self):
        result = self.options().json()
        original = self.path.read_bytes()
        self.path.write_bytes(original + b"changed")
        self.assertEqual(self.verify(result).status_code, 409)
        self.assertFalse(Firma.objects.exists())
        self.path.write_bytes(original)
        result = self.options().json()
        self.assertEqual(self.verify(result).status_code, 200)
        self.path.write_bytes(original + b"changed")
        self.assertEqual(self.client.get(self.base + "/file").status_code, 409)

    def test_other_user_cannot_sign_or_read_even_if_uploader(self):
        self.document.cargador = self.other
        self.document.save()
        self.login(self.other)
        self.assertEqual(self.options().status_code, 403)
        self.assertEqual(self.client.get(self.base + "/file").status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/documents/files/{self.document.pk}").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/documents/receipts/list").json()["items"], [])

    def test_disabled_feature_has_no_button_or_password_bypass(self):
        with self.settings(RECEIPT_PASSKEY_ENABLED=False):
            self.assertEqual(self.options().status_code, 503)
            self.assertEqual(self.post(self.base + "/respond", {"response": "Conforme"}).status_code, 403)
            self.assertEqual(self.client.get(self.base + "/file").status_code, 403)

    def test_signed_copy_remains_available_when_feature_disabled(self):
        result = self.options().json()
        self.assertEqual(self.verify(result).status_code, 200)
        with self.settings(RECEIPT_PASSKEY_ENABLED=False):
            self.assertEqual(self.client.get(self.base + "/file").status_code, 200)

    def test_old_manual_response_can_be_ratified(self):
        self.receipt.estado, self.receipt.respuesta = "Conforme", "Conforme"
        self.receipt.respondido_en = timezone.now() - timedelta(days=10)
        self.receipt.observacion_empleado = "Confirmación anterior"
        self.receipt.save()
        result = self.options().json()
        self.assertEqual(self.verify(result).status_code, 200)
        self.assertEqual(Firma.objects.get().evidencia["talca_receipt"]["previous_confirmation"]["observation"], "Confirmación anterior")

    def test_notification_failure_rolls_back_everything(self):
        result = self.options().json()
        with patch("documentos.passkeys.notify_hr", side_effect=ValueError("synthetic failure")):
            with self.assertRaises(ValueError):
                self.verify(result)
        self.receipt.refresh_from_db()
        self.credential.refresh_from_db()
        self.assertEqual(self.receipt.estado, "Pendiente")
        self.assertEqual(self.credential.sign_count, 0)
        self.assertFalse(Firma.objects.exists())
        self.assertIsNone(Desafio.objects.get(pk=result["challenge_id"]).consumed_at)

    def test_csrf_origin_observation_and_payload_size(self):
        self.assertEqual(self.client.post(self.base + "/passkeys/options", {"purpose": "sign"}, format="json", HTTP_ORIGIN="http://localhost:5173").status_code, 403)
        self.assertEqual(self.post(self.base + "/passkeys/options", {"purpose": "sign"}, HTTP_ORIGIN="https://wrong.invalid").status_code, 403)
        self.assertEqual(self.options(respuesta="Disconforme").status_code, 400)
        self.assertEqual(self.options(observacion="x" * 2001).status_code, 400)
        self.assertEqual(self.options(observacion="x" * 33000).status_code, 413)

    def test_hr_can_read_others_original_but_not_replace_or_archive_receipt(self):
        self.login(self.hr)
        self.assertEqual(self.client.get(self.base + "/file").status_code, 200)
        self.assertEqual(self.client.patch(f"/api/v1/documents/items/{self.document.pk}/state?state=Archivado", {}, format="json", **self.headers).status_code, 409)
        self.assertEqual(self.client.put(f"/api/v1/documents/items/{self.document.pk}", {"type_id": self.kind.pk, "name": "Changed"}, format="json", **self.headers).status_code, 409)
        self.assertEqual(self.options().status_code, 403)

    def test_hr_cannot_read_own_unsigned_receipt(self):
        self.hr.empleado_id = self.employee.pk
        self.hr.save()
        self.login(self.hr)
        self.assertEqual(self.client.get(self.base + "/file").status_code, 403)

    def test_profile_registration_requires_password_and_real_uv(self):
        self.credential.delete()
        self.assertEqual(self.post("/api/v1/documents/passkeys/options", {"purpose": "register", "password": "wrong"}).status_code, 403)
        result = self.post("/api/v1/documents/passkeys/options", {"purpose": "register", "password": "Synthetic!2026"}).json()
        self.assertIsNone(Desafio.objects.get(pk=result["challenge_id"]).recibo_id)
        self.assertEqual(self.post("/api/v1/documents/passkeys/verify", {"purpose": "register", "challenge_id": result["challenge_id"], "credential": attestation(result, self.key, uv=False)}).status_code, 400)
        self.assertFalse(Credencial.objects.exists())
        result = self.post("/api/v1/documents/passkeys/options", {"purpose": "register", "password": "Synthetic!2026"}).json()
        self.assertEqual(self.post("/api/v1/documents/passkeys/verify", {"purpose": "register", "challenge_id": result["challenge_id"], "credential": attestation(result, self.key)}).status_code, 200)
        self.assertEqual(Credencial.objects.count(), 1)
        self.assertFalse(Firma.objects.exists())

    def test_registration_without_receipt_is_followed_by_real_signing(self):
        self.credential.delete()
        result = self.post("/api/v1/documents/passkeys/options", {"purpose": "register", "password": "Synthetic!2026"}).json()
        self.assertEqual(self.post("/api/v1/documents/passkeys/verify", {"purpose": "register", "challenge_id": result["challenge_id"], "credential": attestation(result, self.key)}).status_code, 200)
        result = self.options().json()
        self.assertEqual(self.verify(result, assertion(result, self.key, credential_id=b"registered-test-key")).status_code, 200)
        self.assertEqual(self.client.get(self.base + "/file").status_code, 200)

    def test_rate_limit_and_registered_key_cannot_be_replaced(self):
        self.assertEqual(self.post("/api/v1/documents/passkeys/options", {"purpose": "register", "password": "Synthetic!2026"}).status_code, 409)
        for _ in range(10):
            self.assertEqual(self.options().status_code, 200)
        self.assertEqual(self.options().status_code, 429)

    def test_publishing_is_private_unique_and_notified(self):
        self.login(self.hr)
        self.assertEqual(self.client.post("/api/v1/documents/receipts", {"employee_id": self.employee.pk, "period": "2026-12", "attachment": pdf_upload()}, format="multipart", **self.headers).status_code, 201)
        receipt = Recibo.objects.get(periodo="2026-12")
        self.assertTrue(document_path(receipt.documento.ruta_archivo).is_file())
        self.assertTrue(Notificacion.objects.filter(usuario_id=self.owner.pk, referencia_id=receipt.pk).exists())
        self.assertEqual(self.client.post("/api/v1/documents/receipts", {"employee_id": self.employee.pk, "period": "2026-12", "attachment": pdf_upload()}, format="multipart", **self.headers).status_code, 409)

    def test_nonmanager_cannot_publish_receipts(self):
        self.assertEqual(self.client.post("/api/v1/documents/receipts", {"employee_id": self.employee.pk, "period": "2026-12", "attachment": pdf_upload()}, format="multipart", **self.headers).status_code, 403)

    def test_employee_document_upload_cannot_target_another_employee(self):
        kind = TipoDocumento.objects.create(nombre="Certificado", creado_en=timezone.now())
        response = self.client.post("/api/v1/documents", {"type_id": kind.pk, "employee_id": self.other_employee.pk,
            "name": "Certificado sintético", "visible_to_employee": "true", "attachment": pdf_upload()}, format="multipart", **self.headers)
        self.assertEqual(response.status_code, 201)
        item = Documento.objects.get(pk=response.json()["id"])
        self.assertEqual(item.empleado_id, self.employee.pk)
        self.assertFalse(item.visible_empleado)
        self.login(self.other)
        self.assertEqual(self.client.get(f"/api/v1/documents/files/{item.pk}").status_code, 404)

    def test_private_archive_is_only_hr_documents_and_requires_management(self):
        kind = TipoDocumento.objects.create(nombre="Documento privado", creado_en=timezone.now())
        own = Documento.objects.create(empleado=self.employee, tipo=kind, nombre_documento="Envío empleado", nombre_archivo="test.pdf",
            ruta_archivo=self.document.ruta_archivo, visible_empleado=False, estado="Activo", cargador=self.owner, creado_en=timezone.now())
        internal = Documento.objects.create(tipo=kind, nombre_documento="Interno de RRHH", nombre_archivo="test.pdf",
            ruta_archivo=self.document.ruta_archivo, visible_empleado=False, estado="Activo", cargador=self.hr, creado_en=timezone.now())
        self.assertEqual(self.client.get("/api/v1/documents?private_only=true").status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/documents/files/{internal.pk}").status_code, 404)
        self.login(self.hr)
        self.assertEqual([item["id"] for item in self.client.get("/api/v1/documents?private_only=true").json()], [internal.pk])
        folders = self.client.get("/api/v1/documents/folders")
        self.assertEqual(folders.status_code, 200)
        self.assertEqual(folders.json()[0]["employee_sent"], 1)
        self.assertEqual(folders.json()[0]["employee_id"], own.empleado_id)

    def test_fake_pdf_and_receipt_type_bypass_are_rejected(self):
        self.login(self.hr)
        response = self.client.post("/api/v1/documents/receipts", {"employee_id": self.employee.pk, "period": "2026-12",
            "attachment": SimpleUploadedFile("fake.pdf", b"not a pdf", content_type="application/pdf")}, format="multipart", **self.headers)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Recibo.objects.count(), 1)
        self.assertEqual(self.client.post("/api/v1/documents", {"employee_id": self.employee.pk, "type_id": self.kind.pk,
            "name": "Evitar firma", "attachment": pdf_upload()}, format="multipart", **self.headers).status_code, 400)
