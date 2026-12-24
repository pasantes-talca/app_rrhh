"""Audiencia explícita y vigencia; se aplican también a imágenes y notificaciones."""
import json
from django.db import connection, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied
from core.company_scope import authorized_employees
from core.personnel_policy import external_query
from licencias.models import EmpleadoLegacy
from tramites.models import PublicacionNoticia, DestinatarioNoticia


def ready():
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SELECT to_regclass(%s), to_regclass(%s)',
                           ['rrhh.noticias_publicacion', 'rrhh.noticias_destinatarios'])
            return all(cursor.fetchone())
    return {PublicacionNoticia._meta.db_table, DestinatarioNoticia._meta.db_table} <= set(connection.introspection.table_names())


class PublicationInput(serializers.Serializer):
    audience_mode = serializers.ChoiceField(choices=['todos', 'seleccion'])
    included_employee_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), default=list, max_length=5000)
    excluded_employee_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), default=list, max_length=5000)
    publish_from = serializers.DateTimeField(allow_null=True, required=False)
    publish_until = serializers.DateTimeField(allow_null=True, required=False)


def validate_input(request):
    if 'audience_mode' not in request.data:
        return None  # Compatibilidad con publicaciones del portal anterior.
    if not ready():
        error = APIException('Falta aplicar la migración de programación de noticias (tramites 0002).')
        error.status_code = 503
        raise error
    data = {key: request.data.get(key) for key in PublicationInput().fields if key in request.data}
    for key in ['included_employee_ids', 'excluded_employee_ids']:
        if isinstance(data.get(key), str):
            try:
                data[key] = json.loads(data[key])
            except ValueError:
                raise serializers.ValidationError({key: 'La selección de empleados no es válida.'})
    for key in ['publish_from', 'publish_until']:
        if key in data and data[key] == '':
            data[key] = None
    payload = PublicationInput(data=data)
    payload.is_valid(raise_exception=True)
    values = payload.validated_data
    included, excluded = (set(values[key]) for key in ['included_employee_ids', 'excluded_employee_ids'])
    if included & excluded:
        raise serializers.ValidationError('Una persona no puede estar seleccionada y excluida a la vez.')
    if values['audience_mode'] == 'seleccion' and not included:
        raise serializers.ValidationError('Seleccioná al menos un empleado destinatario.')
    if values['audience_mode'] == 'todos' and included:
        raise serializers.ValidationError('Para elegir personas usá «Solo empleados seleccionados».')
    allowed = authorized_employees(request.user).exclude(external_query()).filter(estado__iexact='Activo')
    if (included | excluded) - set(allowed.filter(pk__in=included | excluded).values_list('pk', flat=True)):
        raise serializers.ValidationError('Hay empleados fuera de tu alcance, inactivos o no disponibles. Revisá la selección.')
    values['publish_from'] = values.get('publish_from') or timezone.now()
    end = values.get('publish_until')
    if end is not None and end <= values['publish_from']:
        raise serializers.ValidationError({'publish_until': 'La finalización debe ser posterior al inicio.'})
    return values


def save_publication(item, values):
    if values is None:
        return None
    pub, _ = PublicacionNoticia.objects.update_or_create(noticia_id=item.pk, defaults={
        'audiencia': values['audience_mode'], 'desde': values['publish_from'],
        'hasta': values.get('publish_until'), 'notificada': False,
    })
    pub.destinatarios.all().delete()
    DestinatarioNoticia.objects.bulk_create([
        DestinatarioNoticia(publicacion=pub, empleado_id=pk, excluido=excluded)
        for key, excluded in [('included_employee_ids', False), ('excluded_employee_ids', True)]
        for pk in set(values[key])
    ])
    return pub


def eligible_employees(pub):
    employees = EmpleadoLegacy.objects.filter(estado__iexact='Activo').exclude(external_query())
    if pub.audiencia == 'seleccion':
        employees = employees.filter(pk__in=pub.destinatarios.filter(excluido=False).values('empleado_id'))
    return employees.exclude(pk__in=pub.destinatarios.filter(excluido=True).values('empleado_id'))


def visible(queryset, user, legacy):
    """El privilegio de editar no convierte a un gestor en destinatario."""
    if not ready():
        return legacy
    pubs = PublicacionNoticia.objects.all()
    now = timezone.now()
    active = pubs.filter(desde__lte=now).filter(Q(hasta=None) | Q(hasta__gt=now))
    if user.empleado_id:
        selected = DestinatarioNoticia.objects.filter(empleado_id=user.empleado_id, excluido=False).values('publicacion_id')
        excluded = DestinatarioNoticia.objects.filter(empleado_id=user.empleado_id, excluido=True).values('publicacion_id')
        active = active.filter(Q(audiencia='todos') | Q(pk__in=selected)).exclude(pk__in=excluded)
        active_employee = EmpleadoLegacy.objects.filter(pk=user.empleado_id, estado__iexact='Activo').exclude(external_query()).exists()
        if not active_employee:
            active = active.none()
    else:
        # Cuentas técnicas sin ficha sólo reciben las comunicaciones para todos.
        active = active.filter(audiencia='todos')
    return queryset.filter(Q(pk__in=legacy.exclude(pk__in=pubs.values('noticia_id')).values('pk')) |
                           Q(pk__in=active.values('noticia_id')))


def metadata(rows, management=False):
    if not ready():
        return {}
    now = timezone.now()
    result = {}
    for pub in PublicacionNoticia.objects.filter(noticia_id__in=[item.pk for item in rows]).prefetch_related('destinatarios'):
        state = 'scheduled' if pub.desde > now else 'expired' if pub.hasta and pub.hasta <= now else 'published'
        result[pub.noticia_id] = {
            'audience_mode': pub.audiencia, 'publish_from': pub.desde, 'publish_until': pub.hasta,
            'publication_status': state,
            'included_employee_ids': [r.empleado_id for r in pub.destinatarios.all() if not r.excluido] if management else [],
            'excluded_employee_ids': [r.empleado_id for r in pub.destinatarios.all() if r.excluido] if management else [],
        }
    return result


@transaction.atomic
def notify_due(pub_id, actor_id=None):
    from .models import Noticia
    from notificaciones.models import Notificacion
    from usuarios.models import Usuario
    from core.access import require
    pub = PublicacionNoticia.objects.select_for_update().filter(pk=pub_id, notificada=False).first()
    now = timezone.now()
    if not pub or pub.desde > now or (pub.hasta and pub.hasta <= now):
        return 0
    item = Noticia.objects.filter(pk=pub.noticia_id, estado='Publicada').first()
    if item is None:
        return 0
    audience = Q(empleado_id__in=eligible_employees(pub).values('pk'))
    if pub.audiencia == 'todos':
        audience |= Q(empleado_id=None)
    users = Usuario.objects.filter(activo=True).filter(audience).exclude(pk=actor_id or item.publicado_por)
    total = 0
    from .design import content_text
    for user in users:
        try:
            require(user, 'noticias')
        except PermissionDenied:
            continue
        _, created = Notificacion.objects.get_or_create(usuario_id=user.pk, referencia_tipo='noticia', referencia_id=item.pk,
            defaults={'titulo': item.titulo, 'mensaje': ' '.join(content_text(item).split())[:180],
                      'tipo': 'noticia', 'leida': False, 'creado_en': now})
        total += created
    pub.notificada = True
    pub.save(update_fields=['notificada'])
    return total


def publish_due():
    if not ready():
        return 0
    now = timezone.now()
    ids = PublicacionNoticia.objects.filter(notificada=False, desde__lte=now).filter(Q(hasta=None) | Q(hasta__gt=now)).values_list('pk', flat=True)
    return sum(notify_due(pk) for pk in list(ids))
