from django.db import connection
from rest_framework.exceptions import APIException
from tramites.models import NotificacionOculta


def ready():
    if connection.vendor == 'postgresql':
        with connection.cursor() as cursor:
            cursor.execute('SELECT to_regclass(%s)', ['rrhh.notificaciones_ocultas'])
            return cursor.fetchone()[0] is not None
    return NotificacionOculta._meta.db_table in connection.introspection.table_names()


def ensure_ready():
    if not ready():
        error = APIException('Falta aplicar la migración de preferencias de notificaciones (tramites 0003). El historial sigue disponible.')
        error.status_code = 503
        raise error


def hidden_ids(user):
    return NotificacionOculta.objects.filter(usuario_id=user.pk).values_list('notificacion_id', flat=True)
