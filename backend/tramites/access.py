from django.db.models import Q
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from core.access import require
from core.company_scope import scoped_employees
from core.personnel_policy import limited_management
from usuarios.roles import has_role


def require_hr(request, action='consultar'):
    if not has_role(request.user, 'recursos_humanos', 'administrador'):
        raise PermissionDenied('Esta gestión corresponde a RRHH.')
    require(request.user, 'empleados', action, roles={'recursos_humanos', 'administrador'})


def scoped_requests(request, rows, management=False):
    if not management:
        return rows.filter(usuario_id=request.user.pk)
    require_hr(request)
    ids = scoped_employees(request).values('pk')
    condition = Q(empleado_id__in=ids)
    if not limited_management(request.user):
        condition |= Q(empleado_id__isnull=True)
    return rows.filter(condition)


def unavailable():
    return Response({'detail': 'Falta instalar la migración de trámites. Contactá a Sistemas.'}, status=503)
