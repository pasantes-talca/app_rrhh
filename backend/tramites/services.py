import hashlib
import json
from copy import deepcopy
from django.core.serializers.json import DjangoJSONEncoder
from django.db import connection, transaction
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError, PermissionDenied
from core.audit import record
from core.access import require
from documentos.files import Conflict, document_path
from documentos.models import Documento
from licencias.models import EmpleadoLegacy
from notificaciones.models import Notificacion
from usuarios.models import Usuario
from usuarios.roles import users_with_roles
from perfil.columns import EDITABLE_EXTRA
from perfil.notifications import LABELS, _value, profile_notice_employee_ids
from perfil.services import profile_view, apply_profile, validate_profile
from perfil.serializers import PerfilSerializer
from perfil.policy import equivalent
from .models import Tramite, EventoTramite, RequisitoLegajo

OPEN = ['Pendiente', 'En revisión', 'Falta documentación']


class NeedsMigration(APIException):
    status_code = 503
    default_detail = 'Falta instalar la migración de trámites. Contactá a Sistemas.'


def tables_ready():
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SELECT to_regclass(%s)', ['rrhh.tramites_personal'])
            ready = cursor.fetchone()[0] is not None
    else:
        ready = Tramite._meta.db_table in connection.introspection.table_names()
    return ready


def ensure_ready():
    if not tables_ready():
        raise NeedsMigration()


def plain(value):
    return json.loads(json.dumps(value, cls=DjangoJSONEncoder))


def notify(item, *, hr=False):
    if hr:
        recipients = users_with_roles(Usuario.objects.filter(activo=True), 'recursos_humanos')
    else:
        recipients = Usuario.objects.filter(pk=item.usuario_id, activo=True)
    for user in recipients:
        if hr:
            try:
                require(user, 'empleados', roles={'recursos_humanos'})
            except PermissionDenied:
                continue
            scope = profile_notice_employee_ids(user)
            if scope is not None and not scope.filter(pk=item.empleado_id).exists():
                continue
        Notificacion.objects.create(usuario_id=user.pk, titulo='Solicitud para revisar' if hr else 'Estado de tu trámite',
            mensaje=f'{item.titulo}: {item.estado}. Abrí el trámite para ver el detalle.', tipo='tramite_rrhh' if hr else 'tramite_personal',
            referencia_tipo='tramite', referencia_id=item.pk, creado_en=timezone.now())


def event(item, actor, note=''):
    EventoTramite.objects.create(tramite=item, actor_id=actor.pk, estado=item.estado, observacion=note)


def propose_profile(request, user, employee, data, *, reason=''):
    ensure_ready()
    conflict = validate_profile(user, employee, data)
    if conflict:
        raise Conflict('Hay un correo, DNI, CUIL o legajo ya utilizado.')
    before = plain(profile_view(user, employee))
    changes, payload = [], {}
    for key, label in LABELS.items():
        if key in data and not equivalent(plain(data[key]), before.get(key)):
            payload[key] = plain(data[key])
            changes.append({'key': key, 'label': label, 'before': before.get(key), 'after': plain(data[key]),
                            'before_label': _value(key, before.get(key)), 'after_label': _value(key, data[key])})
    for key, value in data.get('employee_data', {}).items():
        old = before['employee_data'].get(key)
        if not equivalent(plain(value), old):
            payload.setdefault('employee_data', {})[key] = plain(value)
            changes.append({'key': key, 'extra': True, 'label': EDITABLE_EXTRA[key]['label'], 'before': old, 'after': plain(value),
                            'before_label': _value(key, old), 'after_label': _value(key, value)})
    if not changes:
        return None
    if Tramite.objects.filter(usuario_id=user.pk, clase='perfil', estado__in=OPEN).exists():
        raise Conflict('Ya tenés una actualización de datos pendiente. Consultala en Mis solicitudes o cancelala antes de enviar otra.')
    item = Tramite.objects.create(clase='perfil', titulo='Solicitud de corrección de datos' if reason else 'Actualización de datos personales', usuario_id=user.pk,
        empleado_id=user.empleado_id, datos={'payload': payload, 'employee_name': before['display_name'], **({'reason': reason} if reason else {})}, cambios=changes)
    event(item, user, reason)
    notify(item, hr=True)
    record(request, 'perfil', 'cambio_solicitado', item.pk)
    return item


def applicable(employee):
    from django.db.models import Q
    return RequisitoLegajo.objects.filter(activo=True).filter(Q(empresa_id=None) | Q(empresa_id=employee.empresa_id)).order_by('pk')


def checklist(employee):
    latest = {}
    for item in Tramite.objects.filter(empleado_id=employee.pk, clase='legajo').exclude(estado='Cancelada').order_by('-pk'):
        latest.setdefault(item.requisito_id, item)
    rows = []
    active_files = set(Documento.objects.filter(pk__in=[row.documento_id for row in latest.values() if row.documento_id], estado='Activo').values_list('pk', flat=True))
    for rule in applicable(employee):
        item = latest.get(rule.pk)
        current = bool(item and item.datos.get('version') == rule.version)
        state = item.estado if current else 'Faltante'
        if current and item.documento_id and item.documento_id not in active_files:
            state = 'Archivo no vigente'
        rows.append({'requirement': rule_view(rule), 'status': state, 'request_id': item.pk if current else None,
                     'observation': item.observacion if current else '', 'complete': state == 'Aprobada'})
    required = [row for row in rows if row['requirement']['obligatorio']]
    return {'employee_id': employee.pk, 'employee_name': employee.nombre_apellido, 'items': rows,
            'configured': bool(required), 'complete': bool(required) and all(row['complete'] for row in required),
            'missing': sum(not row['complete'] for row in required)}


def rule_view(rule):
    keys = ['id', 'titulo', 'clase', 'empresa_id', 'tipo_documento_id', 'obligatorio', 'requiere_archivo',
            'activo', 'instrucciones', 'texto', 'campos', 'referencia_validacion', 'version']
    return {key: getattr(rule, key) for key in keys}


def request_view(item, detail=False):
    employee = EmpleadoLegacy.objects.filter(pk=item.empleado_id).only('id', 'nombre_apellido').first() if item.empleado_id else None
    result = {'id': item.pk, 'kind': item.clase, 'title': item.titulo, 'employee_id': item.empleado_id,
        'employee_name': employee.nombre_apellido if employee else item.datos.get('employee_name', 'Sin ficha vinculada'),
        'user_id': item.usuario_id, 'status': item.estado, 'created_at': item.creado_en, 'resolved_at': item.resuelto_en,
        'observation': item.observacion, 'has_attachment': bool(item.documento_id), 'reviewer_id': item.revisado_por}
    if detail:
        result.update(data={key: value for key, value in item.datos.items() if key != 'payload'}, changes=item.cambios,
                      events=list(item.eventos.order_by('pk').values('actor_id', 'estado', 'observacion', 'creado_en')))
    return result


def resolve_request(request, item, state, note):
    if item.usuario_id == request.user.pk or (item.empleado_id and item.empleado_id == request.user.empleado_id):
        raise PermissionDenied('Otra persona de RRHH debe revisar tu propia solicitud.')
    if item.estado not in OPEN:
        raise Conflict('Este trámite ya está resuelto.')
    if item.estado == state and item.observacion == note:
        return
    if item.documento_id and state == 'Aprobada':
        document = Documento.objects.filter(pk=item.documento_id).first()
        if not document or document.estado != 'Activo' or hashlib.sha256(document_path(document.ruta_archivo).read_bytes()).hexdigest() != item.documento_hash:
            raise Conflict('El archivo cambió o está archivado. No se puede validar esta versión.')
    if state == 'Aprobada' and item.clase == 'perfil':
        user = Usuario.objects.select_for_update().get(pk=item.usuario_id)
        if user.empleado_id != item.empleado_id:
            raise Conflict('Cambió la vinculación de esta cuenta. Debe generarse una solicitud nueva.')
        employee = EmpleadoLegacy.objects.select_for_update().filter(pk=user.empleado_id).first() if user.empleado_id else None
        current = plain(profile_view(user, employee))
        for change in item.cambios:
            value = current['employee_data'].get(change['key']) if change.get('extra') else current.get(change['key'])
            if not equivalent(value, change['before']):
                raise Conflict('La ficha cambió después de la solicitud. No se sobrescribió ningún dato; pedí una actualización nueva.')
        payload = deepcopy(item.datos['payload'])
        payload.setdefault('display_name', current['display_name'])
        serializer = PerfilSerializer(data=payload)
        serializer.is_valid(raise_exception=True)
        if apply_profile(user, employee, serializer.validated_data):
            raise Conflict('La actualización entra en conflicto con otra ficha. No se guardaron cambios.')
    if state == 'Aprobada' and item.clase == 'legajo':
        rule = RequisitoLegajo.objects.select_for_update().get(pk=item.requisito_id)
        employee = EmpleadoLegacy.objects.filter(pk=item.empleado_id).first()
        if not rule.activo or rule.version != item.datos.get('version') or not employee or (rule.empresa_id and rule.empresa_id != employee.empresa_id):
            raise Conflict('Cambió el requisito o la empresa. Pedí una presentación con la versión vigente.')
    item.estado, item.observacion, item.revisado_por = state, note, request.user.pk
    item.actualizado_en = timezone.now()
    item.resuelto_en = timezone.now() if state in {'Aprobada', 'Rechazada'} else None
    item.save(update_fields=['estado', 'observacion', 'revisado_por', 'actualizado_en', 'resuelto_en'])
    event(item, request.user, note)
    notify(item)
    record(request, 'tramites', 'revision_registrada', item.pk)
