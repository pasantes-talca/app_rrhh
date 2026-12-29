"""Relaciones explícitas: ficha maestra primero; Trilay sólo como respaldo."""
from django.db.models import Q
from usuarios.models import Usuario
from .models import EmpleadoLegacy, EmpleadoSupervisor


def supervised_employee_ids(user):
    direct = EmpleadoLegacy.objects.filter(supervisor_id=user.empleado_id).exclude(pk=user.empleado_id) if user.empleado_id else EmpleadoLegacy.objects.none()
    source_ids = EmpleadoSupervisor.objects.filter(supervisor_empleado2_id=user.empleado2_id,activo=True).values('empleado2_id') if user.empleado2_id else []
    legacy_ids = Usuario.objects.filter(empleado2_id__in=source_ids,empleado_id__isnull=False).values('empleado_id')
    legacy = EmpleadoLegacy.objects.filter(pk__in=legacy_ids,supervisor_id=None).exclude(pk=user.empleado_id)
    return set(direct.values_list('pk',flat=True)) | set(legacy.values_list('pk',flat=True))


def supervisor_users(employee_id):
    supervisor_id = EmpleadoLegacy.objects.filter(pk=employee_id).values_list('supervisor_id',flat=True).first()
    from core.personnel_policy import external_query, external_user_ids
    unavailable = EmpleadoLegacy.objects.filter(Q(estado__iregex=r'^(Baja|Dado de baja|Inactivo)$') | external_query()).values('pk')
    users = Usuario.objects.filter(activo=True).exclude(empleado_id=employee_id).exclude(empleado_id__in=unavailable)
    if supervisor_id:
        matches = users.filter(empleado_id=supervisor_id)
        return matches.exclude(pk__in=external_user_ids(matches))
    sources = Usuario.objects.filter(empleado_id=employee_id,empleado2_id__isnull=False).values('empleado2_id')
    ids = EmpleadoSupervisor.objects.filter(empleado2_id__in=sources,activo=True).values('supervisor_empleado2_id')
    matches = users.filter(empleado2_id__in=ids)
    return matches.exclude(pk__in=external_user_ids(matches))


def supervisor_assigned(employee_id):
    # Una relación histórica sin cuenta disponible no debe omitir la primera
    # revisión: se conserva pendiente y se informa a RRHH para reasignar.
    if EmpleadoLegacy.objects.filter(pk=employee_id,supervisor_id__isnull=False).exists():
        return True
    sources=Usuario.objects.filter(empleado_id=employee_id,empleado2_id__isnull=False).values('empleado2_id')
    return EmpleadoSupervisor.objects.filter(empleado2_id__in=sources,activo=True).exists()


def resolution_recipients(employee_id):
    return Usuario.objects.filter(activo=True).filter(Q(empleado_id=employee_id)|Q(pk__in=supervisor_users(employee_id).values('pk'))).distinct()
