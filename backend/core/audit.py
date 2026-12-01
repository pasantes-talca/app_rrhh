"""Trazas mínimas: jamás serializar formularios, credenciales o contraseñas."""
import json
from django.utils import timezone
from administracion.models import Auditoria


def record(request, module, action, record_id, http_status=200, *, actor=None):
    actor = actor or request.user
    Auditoria.objects.create(usuario_id=actor.pk, usuario_nombre=actor.usuario[:100],
        modulo=module, accion=action, endpoint=request.path[:150], metodo=request.method[:10],
        detalle=json.dumps({"record_id": record_id}), ip=(request.META.get("REMOTE_ADDR") or "")[:64],
        estado_http=http_status, creado_en=timezone.now())
