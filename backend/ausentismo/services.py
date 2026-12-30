from django.db.models import Q
from django.db import connection
from rest_framework.exceptions import APIException
from rest_framework.exceptions import PermissionDenied
from usuarios.roles import has_role
from core.company_scope import scoped_employees, source_records


def manual_ready():
    if connection.vendor == 'sqlite':
        return True
    with connection.cursor() as cursor:
        cursor.execute('SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=%s AND table_name=%s AND column_name=%s)', ['rrhh', 'ausencias', 'empleado_id'])
        return cursor.fetchone()[0]


def require_ready():
    if not manual_ready():
        error = APIException('La carga manual de ausentismo está pendiente de habilitación de la base de datos. La consulta histórica sigue disponible.')
        error.status_code = 503
        raise error


def require_create(user):
    if not has_role(user, 'recursos_humanos', 'administrador'):
        raise PermissionDenied('Sólo RR. HH. puede cargar ausentismos.')
    if not has_role(user, 'administrador') and user.permisos_asignados.filter(
        modulo='ausentismo', accion='crear', permitido=False
    ).exists():
        raise PermissionDenied('Tu cuenta no tiene habilitada la carga de ausentismos.')


def absence_records(queryset, request):
    """La ficha maestra prevalece; los importados conservan su vínculo histórico."""
    if request is None:
        return queryset if manual_ready() else queryset.defer('empleado')
    if not manual_ready():
        return source_records(queryset.defer('empleado'), request)
    legacy = source_records(queryset.filter(empleado_id__isnull=True), request).values('pk')
    return queryset.filter(Q(empleado_id__in=scoped_employees(request).values('pk')) | Q(pk__in=legacy))
