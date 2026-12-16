from usuarios.roles import has_role
from django.db import connection
from django.http import FileResponse
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from notificaciones.models import Notificacion
from usuarios.models import Usuario
from usuarios.roles import users_with_roles
from .files import Conflict, original_bytes
from .models import Firma, ConfirmacionNominal
from .pdf import signed_copy
from .release import require_receipts_enabled


def management(user):
    return has_role(user, "administrador", "recursos_humanos")


def table_exists(name):
    if name not in {"recibo_credenciales", "recibo_desafios", "recibo_firmas", "recibo_confirmaciones_nominales"}:
        raise ValueError("Unsupported table")
    with connection.cursor() as cursor:
        cursor.execute("SELECT to_regclass(%s)", ["rrhh." + name])
        return cursor.fetchone()[0] is not None


def signature_for(receipt):
    signature = Firma.objects.filter(recibo_id=receipt.pk).first() if table_exists("recibo_firmas") else None
    if not signature and table_exists("recibo_confirmaciones_nominales"):
        signature = ConfirmacionNominal.objects.filter(recibo_id=receipt.pk).first()
    return signature


def notify(users, title, message, reference_type, reference_id):
    for user_id in users.values_list("id", flat=True):
        Notificacion.objects.get_or_create(usuario_id=user_id, referencia_tipo=reference_type, referencia_id=reference_id,
            defaults={"titulo": title, "mensaje": message, "tipo": "recibo" if reference_type == "recibo_sueldo" else "documento",
                      "leida": False, "creado_en": timezone.now()})


def notify_hr(actor, title, message, reference_type, reference_id):
    notify(users_with_roles(Usuario.objects.filter(activo=True), "recursos_humanos", "administrador").exclude(pk=actor.pk),
           title, message, reference_type, reference_id)


def can_access(document, user):
    return management(user) or document.cargador_id == user.pk or bool(
        user.empleado_id and document.empleado_id == user.empleado_id and document.visible_empleado and document.estado == "Activo")


def document_view(item):
    from tramites.models import Tramite
    from tramites.services import tables_ready
    review = Tramite.objects.filter(documento_id=item.pk).order_by('-pk').first() if tables_ready() else None
    return {"id": item.pk, "employee_id": item.empleado_id,
        "employee_name": item.empleado.nombre_apellido if item.empleado else None,
        "employee_number": item.empleado.legajo if item.empleado else None,
        "type_id": item.tipo_id, "type_name": item.tipo.nombre, "name": item.nombre_documento,
        "original_filename": item.nombre_archivo, "visible_to_employee": item.visible_empleado,
        "observations": item.observaciones, "state": item.estado,
        "source": "employee" if item.cargador.rol.nombre == "empleado" else "hr", "created_at": item.creado_en,
        'review_request_id': review.pk if review else None, 'review_status': review.estado if review else None}


def receipt_view(item, user, signed=False):
    owner = bool(user.empleado_id and user.empleado_id == item.empleado_id)
    return {"id": item.pk, "employee_id": item.empleado_id, "employee_name": item.empleado.nombre_apellido,
        "employee_number": item.empleado.legajo, "period": item.periodo, "deadline": item.fecha_limite,
        "state": item.estado, "viewed_at": item.visualizado_en, "responded_at": item.respondido_en,
        "response": item.respuesta, "employee_observation": item.observacion_empleado,
        "original_filename": item.documento.nombre_archivo, "file_hash": item.hash_archivo,
        "created_at": item.creado_en, "signed": signed,
        "can_view": signed or (management(user) and not owner), "can_sign": owner and not signed}


def receipt_file(receipt, user, attachment=False):
    require_receipts_enabled()
    owner = bool(user.empleado_id and user.empleado_id == receipt.empleado_id)
    if not owner and not management(user):
        raise PermissionDenied()
    signature = signature_for(receipt)
    data = original_bytes(receipt) if signature or management(user) and not owner else None
    if not signature:
        if owner or not management(user):
            raise PermissionDenied("Confirmá el recibo antes de ver el PDF.")
        from io import BytesIO
        output = BytesIO(data)
        name = f"recibo-{receipt.periodo}.pdf"
    else:
        if signature.document_hash != receipt.hash_archivo:
            raise Conflict("La firma no corresponde al PDF actual.")
        metadata = signature.evidencia.get("talca_receipt", {}) if isinstance(signature.evidencia, dict) else {}
        if not metadata.get("signer_name"):
            raise Conflict("Esta constancia histórica requiere revisión de RR. HH. para incorporar una firma visible.")
        from pypdf.errors import PyPdfError
        try:
            output = signed_copy(data, metadata["signer_name"], signature.firmado_en,
                                 signature.respuesta, signature.desafio_id,
                                 method="name" if isinstance(signature, ConfirmacionNominal) else "passkey")
        except (ValueError, OSError, PyPdfError) as error:
            raise Conflict("No se pudo generar la copia firmada. Contactá a RR. HH.") from error
        name = f"recibo-{receipt.periodo}-firmado.pdf"
        if owner and receipt.visualizado_en is None:
            receipt.visualizado_en = timezone.now()
            receipt.save(update_fields=["visualizado_en"])
    response = FileResponse(output, as_attachment=attachment, filename=name, content_type="application/pdf")
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response
