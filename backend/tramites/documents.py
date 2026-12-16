import hashlib
from documentos.files import document_path
from .models import Tramite
from .services import ensure_ready, event


def register_document(document, actor, event_actor=None):
    ensure_ready()
    row = Tramite.objects.create(clase='documento', titulo=document.nombre_documento, usuario_id=actor.pk,
        empleado_id=document.empleado_id, documento_id=document.pk,
        documento_hash=hashlib.sha256(document_path(document.ruta_archivo).read_bytes()).hexdigest(),
        datos={'type_id': document.tipo_id, 'filename': document.nombre_archivo,
               'employee_name': document.empleado.nombre_apellido if document.empleado_id else actor.nombre_mostrar or actor.usuario})
    event(row, event_actor or actor)
    return row
