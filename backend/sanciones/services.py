from pathlib import Path
from uuid import uuid4
from django.conf import settings
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from documentos.services import notify
from usuarios.models import Usuario


def view(item, internal=True):
    return {"id": item.pk, "employee_id": item.empleado_id, "employee_name": item.empleado.nombre_apellido,
        "employee_number": item.empleado.legajo, "kind": item.tipo, "date": item.fecha,
        "date_from": item.fecha_desde, "date_to": item.fecha_hasta, "days": item.cantidad_dias,
        "remaining_days": max((item.fecha_hasta - timezone.localdate()).days, 0) if item.fecha_hasta else None,
        "reason": item.motivo, "description": item.descripcion, "observations": item.observaciones if internal else None,
        "state": item.estado, "has_file": bool(item.ruta_archivo), "original_filename": item.nombre_archivo,
        "notified_at": item.notificado_en}


def notify_employee(item):
    notify(Usuario.objects.filter(activo=True, empleado_id=item.empleado_id), "Nueva medida disciplinaria notificada",
        f"Se notificó una medida de tipo {item.tipo} del {item.fecha:%d/%m/%Y}.", "sancion", item.pk)


def save_file(upload):
    suffix = Path(upload.name).suffix.lower()
    if suffix not in {".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png"} or upload.size > 20 * 1024 * 1024:
        raise ValidationError("Archivo no permitido o superior a 20 MB.")
    root = Path(settings.PRIVATE_UPLOAD_ROOT).resolve() / "sanciones_privadas"
    root.mkdir(parents=True, exist_ok=True)
    path = root / (uuid4().hex + suffix)
    with path.open("xb") as target:
        for chunk in upload.chunks():
            target.write(chunk)
    return Path(upload.name.replace("\\", "/")).name[:255], path


def file_path(stored):
    from core.storage import resolve
    return resolve(stored, ("sanciones_privadas", "sanctions_private"))
