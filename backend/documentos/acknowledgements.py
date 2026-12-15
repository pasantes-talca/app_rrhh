"""Confirmación nominal autenticada. No verifica biometría ni certificación digital."""
from uuid import uuid4
from django.conf import settings
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.response import Response
from core.audit import record
from .files import Conflict, original_bytes
from .models import Recibo, ConfirmacionNominal
from .pdf import signed_copy
from .services import table_exists, signature_for, notify_hr
from .release import require_receipts_enabled


class ConfirmationSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=200)
    consent = serializers.BooleanField()
    response = serializers.ChoiceField(choices=["Conforme", "Disconforme"])
    observation = serializers.CharField(max_length=2000, allow_blank=True, default="")


@api_view(["POST"])
def confirm(request, receipt_id):
    require_receipts_enabled()
    if settings.RECEIPT_SIGNATURE_MODE != "name":
        raise PermissionDenied("La confirmación nominal no está habilitada.")
    if not table_exists("recibo_confirmaciones_nominales"):
        error = APIException("Falta aplicar la migración de confirmaciones nominales.")
        error.status_code = 503
        raise error
    serializer = ConfirmationSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    if not data["consent"] or (data["response"] == "Disconforme" and not data["observation"].strip()):
        raise ValidationError("Confirmá tu consentimiento y completá la observación si estás disconforme.")
    try:
        with transaction.atomic():
            receipt = get_object_or_404(Recibo.objects.select_for_update(), pk=receipt_id)
            if not request.user.empleado_id or request.user.empleado_id != receipt.empleado_id:
                raise PermissionDenied()
            if receipt.documento.estado != "Activo" or receipt.estado not in {"Pendiente", "Conforme", "Disconforme"} or signature_for(receipt):
                raise Conflict("El recibo ya está confirmado o no está disponible.")
            name = " ".join(receipt.empleado.nombre_apellido.split())
            if " ".join(data["full_name"].split()).casefold() != name.casefold():
                raise ValidationError({"full_name": "Ingresá tu nombre y apellido tal como figura en tu ficha."})
            now, reference = timezone.now(), uuid4().hex
            # Integridad y generación de PDF antes de guardar cualquier confirmación.
            signed_copy(original_bytes(receipt), name, now, data["response"], reference, method="name")
            evidence = {"method": "name", "consent": True, "consent_version": 1,
                        "ip": (request.META.get("REMOTE_ADDR") or "")[:64],
                        "user_agent": request.headers.get("User-Agent", "")[:1000],
                        "talca_receipt": {"version": 1, "signer_name": name, "employee_id": receipt.empleado_id,
                            "previous_confirmation": {"response": receipt.respuesta, "observation": receipt.observacion_empleado,
                                "responded_at": receipt.respondido_en.isoformat() if receipt.respondido_en else None}}}
            ConfirmacionNominal.objects.create(recibo=receipt, usuario=request.user, referencia=reference,
                document_hash=receipt.hash_archivo, respuesta=data["response"], observacion=data["observation"] or None,
                evidencia=evidence, firmado_en=now)
            receipt.estado = receipt.respuesta = data["response"]
            receipt.respondido_en = now
            receipt.observacion_empleado = data["observation"] or None
            receipt.ip_respuesta = evidence["ip"]
            receipt.agente_usuario = evidence["user_agent"]
            receipt.save(update_fields=["estado", "respuesta", "respondido_en", "observacion_empleado", "ip_respuesta", "agente_usuario"])
            record(request, "documentos", "recibo_confirmado_nominalmente", receipt.pk)
            notify_hr(request.user, "Recibo confirmado", f"{name} confirmó el recibo {receipt.periodo}.", "recibo_sueldo", receipt.pk)
    except IntegrityError:
        raise Conflict("La operación ya fue registrada. Recargá la página.")
    return Response({"ok": True})
