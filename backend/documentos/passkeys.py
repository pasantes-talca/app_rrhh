"""WebAuthn nativo de Django. Sin fotos biométricas ni confirmación alternativa."""
import hashlib
import json
import secrets
from datetime import timedelta
from urllib.parse import urlparse

from django.conf import settings
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from pypdf.errors import PyPdfError
from rest_framework.decorators import api_view
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.response import Response
from webauthn import (generate_authentication_options, generate_registration_options,
                      verify_authentication_response, verify_registration_response)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url, options_to_json
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (AuthenticatorAttachment, AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor, UserVerificationRequirement)

from usuarios.models import Usuario
from usuarios.passwords import verify_password
from core.audit import record
from .files import Conflict, original_bytes
from .models import Recibo, Credencial, Desafio, Firma
from .pdf import signed_copy
from .services import table_exists, signature_for, notify_hr
from .release import require_receipts_enabled


class Unavailable(APIException):
    status_code = 503
    default_detail = "La firma está pendiente de habilitación por Sistemas."


def schema_ready():
    return all(table_exists(table) for table in ("recibo_credenciales", "recibo_desafios", "recibo_firmas"))


def valid_config():
    origin, rp = settings.WEBAUTHN_ORIGIN, settings.WEBAUTHN_RP_ID
    try:
        parsed = urlparse(origin)
        return bool(parsed.hostname == rp and parsed.path in ("", "/") and not (
            parsed.query or parsed.fragment or parsed.username or parsed.password) and (
            parsed.scheme == "https" or parsed.scheme == "http" and rp in {"localhost", "127.0.0.1"}))
    except ValueError:
        return False


@api_view(["GET"])
def estado(request):
    if not settings.PAYROLL_RECEIPTS_ENABLED:
        return Response({"released": False, "enabled": False, "schema_ready": False,
                         "ready": False, "registered": False, "origin": "", "rp_id": ""})
    if settings.RECEIPT_SIGNATURE_MODE == "name":
        ready = table_exists("recibo_confirmaciones_nominales")
        return Response({"mode": "name", "enabled": True, "schema_ready": ready, "ready": ready,
                         "registered": False, "origin": settings.WEBAUTHN_ORIGIN, "rp_id": settings.WEBAUTHN_RP_ID})
    ready = schema_ready()
    registered = Credencial.objects.filter(usuario_id=request.user.pk).exists() if ready else False
    return Response({"enabled": settings.RECEIPT_PASSKEY_ENABLED, "schema_ready": ready,
        "ready": bool(settings.RECEIPT_PASSKEY_ENABLED and ready and valid_config()),
        "registered": registered, "origin": settings.WEBAUTHN_ORIGIN, "rp_id": settings.WEBAUTHN_RP_ID})


def _context(request):
    require_receipts_enabled()
    if settings.RECEIPT_SIGNATURE_MODE != "passkey" or not settings.RECEIPT_PASSKEY_ENABLED or not valid_config() or not schema_ready():
        raise Unavailable()
    if request.headers.get("Origin") != settings.WEBAUTHN_ORIGIN:
        raise PermissionDenied("El origen no coincide con el dominio habilitado para firmar.")
    if len(request.body) > 32768:
        error = APIException("La solicitud de verificación es demasiado grande.")
        error.status_code = 413
        raise error
    if not isinstance(request.data, dict):
        raise ValidationError("Solicitud inválida.")
    payload = request.data
    purpose = payload.get("purpose")
    if purpose not in {"register", "sign"}:
        raise ValidationError({"purpose": "Operación inválida."})
    if "receipt_binding" not in request.session:
        request.session["receipt_binding"] = secrets.token_hex(32)
    return payload, purpose


def _receipt(request, receipt_id, lock=False):
    if receipt_id is None:
        return None
    # El nombre histórico incluye el esquema dentro de db_table. PostgreSQL no
    # admite ese nombre calificado en FOR UPDATE OF. Sin JOIN se bloquea sólo
    # el recibo y las relaciones se consultan después, sin bloquear empleados.
    query = Recibo.objects.select_for_update() if lock else Recibo.objects.select_related("documento", "empleado")
    receipt = get_object_or_404(query, pk=receipt_id)
    if not request.user.empleado_id or receipt.empleado_id != request.user.empleado_id:
        raise PermissionDenied()
    if receipt.estado not in {"Pendiente", "Conforme", "Disconforme"} or signature_for(receipt):
        raise Conflict("Este recibo ya fue firmado.")
    return receipt


def _digest(receipt):
    return hashlib.sha256(original_bytes(receipt) if receipt else b"profile-registration").hexdigest()


@api_view(["POST"])
def opciones(request, receipt_id=None):
    payload, purpose = _context(request)
    if receipt_id is None and purpose != "register":
        raise ValidationError("La firma requiere un recibo.")
    receipt = _receipt(request, receipt_id)
    with transaction.atomic():
        # Serializa límites y registro de una única clave por usuario.
        user = Usuario.objects.select_for_update(no_key=True).get(pk=request.user.pk)
        now = timezone.now()
        if Desafio.objects.filter(usuario_id=user.pk, expires_at__gt=now - timedelta(minutes=7)).count() >= 10:
            return Response({"detail": "Demasiados intentos. Esperá unos minutos."}, status=429)
        credentials = list(Credencial.objects.filter(usuario_id=user.pk))
        if purpose == "register" and credentials:
            raise Conflict("Ya tenés una passkey registrada. No se puede reemplazar desde este formulario.")
        if purpose == "sign" and not credentials:
            raise Conflict("Registrá primero tu dispositivo en Mi perfil.")
        challenge = Desafio(id=secrets.token_hex(32), usuario_id=user.pk, recibo_id=receipt_id,
            purpose=purpose, challenge=secrets.token_bytes(32), session_binding=request.session["receipt_binding"],
            document_hash=_digest(receipt), expires_at=now + timedelta(minutes=3))
        if purpose == "register":
            if not verify_password(user.password, payload.get("password")):
                challenge.consumed_at = now
                challenge.save()
                return Response({"detail": "La contraseña actual no es correcta."}, status=403)
            options = generate_registration_options(rp_id=settings.WEBAUTHN_RP_ID, rp_name="Talca Capital Humano",
                user_id=hashlib.sha256(f"talca-user:{user.pk}".encode()).digest(), user_name=user.usuario,
                challenge=bytes(challenge.challenge), authenticator_selection=AuthenticatorSelectionCriteria(
                    authenticator_attachment=AuthenticatorAttachment.PLATFORM, user_verification=UserVerificationRequirement.REQUIRED))
        else:
            answer, observation = payload.get("respuesta"), payload.get("observacion", "")
            if answer not in {"Conforme", "Disconforme"} or not isinstance(observation, str) or len(observation) > 2000 or (answer == "Disconforme" and not observation.strip()):
                raise ValidationError("Revisá la respuesta y la observación (máximo 2000 caracteres).")
            challenge.respuesta, challenge.observacion = answer, observation.strip()
            options = generate_authentication_options(rp_id=settings.WEBAUTHN_RP_ID, challenge=bytes(challenge.challenge),
                allow_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(item.credential_id)) for item in credentials],
                user_verification=UserVerificationRequirement.REQUIRED)
        challenge.save()
    response = Response({"challenge_id": challenge.pk, "publicKey": json.loads(options_to_json(options))})
    response["Cache-Control"] = "no-store"
    return response


def _verify(request, payload, purpose, receipt_id):
    # Orden estable: usuario -> recibo -> desafío -> credencial.
    user = Usuario.objects.select_for_update(no_key=True).get(pk=request.user.pk)
    receipt = _receipt(request, receipt_id, lock=True)
    challenge = Desafio.objects.select_for_update().filter(pk=payload["challenge_id"], usuario_id=user.pk,
        recibo_id=receipt_id, purpose=purpose).first()
    now = timezone.now()
    if not challenge or challenge.consumed_at or challenge.expires_at <= now or not secrets.compare_digest(challenge.session_binding, request.session["receipt_binding"]):
        return Response({"detail": "La verificación venció o ya fue utilizada."}, status=400)
    challenge.consumed_at = now
    challenge.save(update_fields=["consumed_at"])
    try:
        if not secrets.compare_digest(challenge.document_hash, _digest(receipt)):
            raise Conflict()
    except Conflict as error:
        return Response({"detail": str(error.detail)}, status=409)
    credential = payload["credential"]
    if purpose == "register":
        if Credencial.objects.filter(usuario_id=user.pk).exists():
            return Response({"detail": "Ya existe una passkey registrada."}, status=409)
        try:
            result = verify_registration_response(credential=credential, expected_challenge=bytes(challenge.challenge),
                expected_rp_id=settings.WEBAUTHN_RP_ID, expected_origin=settings.WEBAUTHN_ORIGIN, require_user_verification=True)
        except (WebAuthnException, ValueError, TypeError, KeyError):
            return Response({"detail": "No se pudo verificar el dispositivo. Intentá nuevamente."}, status=400)
        Credencial.objects.create(usuario_id=user.pk, credential_id=bytes_to_base64url(result.credential_id),
            public_key=result.credential_public_key, sign_count=result.sign_count, creado_en=now)
        record(request, "documentos", "passkey_registrada", user.pk)
        return Response({"ok": True})
    stored = Credencial.objects.select_for_update().filter(usuario_id=user.pk, credential_id=credential.get("id")).first()
    if stored is None:
        return Response({"detail": "La clave no pertenece a este usuario."}, status=403)
    # Solo los errores de verificación y preparación del PDF consumen el desafío
    # sin firma. Los fallos de persistencia/notificación se propagan y revierten
    # TODA la transacción: nunca se devuelve un error dejando una firma parcial.
    try:
        result = verify_authentication_response(credential=credential, expected_challenge=bytes(challenge.challenge),
            expected_rp_id=settings.WEBAUTHN_RP_ID, expected_origin=settings.WEBAUTHN_ORIGIN,
            credential_public_key=bytes(stored.public_key), credential_current_sign_count=stored.sign_count, require_user_verification=True)
        name = " ".join(receipt.empleado.nombre_apellido.split())
        if not name:
            raise ValueError("Missing employee name")
        signed_copy(original_bytes(receipt), name, now, challenge.respuesta, challenge.pk)
    except (WebAuthnException, ValueError, TypeError, KeyError, PyPdfError):
        return Response({"detail": "No se pudo verificar el dispositivo. Intentá nuevamente."}, status=400)
    evidence = {**credential, "talca_receipt": {"version": 1, "signer_name": name, "employee_id": receipt.empleado_id,
        "previous_confirmation": {"response": receipt.respuesta,
            "responded_at": receipt.respondido_en.isoformat() if receipt.respondido_en else None,
            "observation": receipt.observacion_empleado} if receipt.estado != "Pendiente" else None}}
    Firma.objects.create(recibo=receipt, usuario_id=user.pk, credencial=stored, desafio=challenge,
        document_hash=challenge.document_hash, respuesta=challenge.respuesta, observacion=challenge.observacion,
        evidencia=evidence, origin=settings.WEBAUTHN_ORIGIN, rp_id=settings.WEBAUTHN_RP_ID, firmado_en=now)
    stored.sign_count = result.new_sign_count
    stored.save(update_fields=["sign_count"])
    receipt.estado, receipt.respuesta = challenge.respuesta, challenge.respuesta
    receipt.observacion_empleado = challenge.observacion or None
    receipt.respondido_en = now
    receipt.visualizado_en = receipt.visualizado_en or now
    receipt.ip_respuesta = (request.META.get("REMOTE_ADDR") or "")[:64]
    receipt.agente_usuario = request.headers.get("User-Agent", "")[:1000]
    receipt.save(update_fields=["estado", "respuesta", "observacion_empleado", "respondido_en", "visualizado_en", "ip_respuesta", "agente_usuario"])
    record(request, "documentos", "recibo_firmado", receipt.pk)
    notify_hr(user, f"Recibo {receipt.respuesta.lower()}",
        f"{receipt.empleado.nombre_apellido} respondió el recibo del período {receipt.periodo}.", "recibo_sueldo", receipt.pk)
    return Response({"ok": True})


@api_view(["POST"])
def verificar(request, receipt_id=None):
    payload, purpose = _context(request)
    if (receipt_id is None and purpose != "register") or not isinstance(payload.get("challenge_id"), str) or len(payload["challenge_id"]) > 64 or not isinstance(payload.get("credential"), dict):
        raise ValidationError("Solicitud de verificación inválida.")
    try:
        with transaction.atomic():
            return _verify(request, payload, purpose, receipt_id)
    except IntegrityError:
        return Response({"detail": "La operación ya fue registrada. Recargá la página."}, status=409)
