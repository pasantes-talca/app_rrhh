from django.utils import timezone
from notificaciones.models import Notificacion


def view(item):
    return {"id": item.pk, "employee_id": item.empleado_id, "employee_name": item.empleado.nombre_apellido,
        "employee_number": item.empleado.legajo, "date": item.fecha, "time_from": item.hora_desde,
        "time_to": item.hora_hasta, "hours": item.cantidad_horas, "reason": item.motivo,
        "state": item.estado, "observations": item.observaciones, "created_at": item.creado_en,
        "manually_loaded_by_employee": bool(item.cargador and item.cargador.rol.nombre == "empleado")}


def notify(users, title, message, reference, kind="horas_extra"):
    for user in users:
        Notificacion.objects.get_or_create(usuario_id=user.pk, referencia_tipo=kind, referencia_id=reference,
            defaults={"titulo": title, "mensaje": message, "tipo": "horas_extra", "leida": False, "creado_en": timezone.now()})
