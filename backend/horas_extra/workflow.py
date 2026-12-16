"""Dos orígenes: declaración personal con supervisión, o marcaciones de Veotime.

La carga manual no admite horarios de marcación; la importación siempre guarda
hora_desde. Esto permite reconocer también el histórico sin reclasificarlo por
el rol actual del usuario que lo cargó.
"""
from django.db.models import Q
from rest_framework.exceptions import PermissionDenied
from core.access import require
from licencias.supervision import supervised_employee_ids, supervisor_users
from usuarios.roles import has_role

SUPERVISOR_PENDING = 'Pendiente'
HR_PENDING = 'Pendiente RRHH'
IMPORTED = 'Importado'


def is_manual(item):
    return item.hora_desde is None


def supervisor_id_for(employee):
    if employee.supervisor_id and employee.supervisor_id != employee.pk:
        return employee.supervisor_id
    ids = set(supervisor_users(employee.pk).exclude(empleado_id=None).values_list('empleado_id', flat=True)) - {employee.pk}
    return next(iter(ids)) if len(ids) == 1 else None


def supervisor_rows(user, rows):
    return rows.filter(empleado_id__in=supervisor_ids(user), hora_desde=None).exclude(empleado_id=user.empleado_id)


def supervisor_ids(user):
    if not hasattr(user, '_overtime_supervised_ids'):
        user._overtime_supervised_ids = supervised_employee_ids(user)
    return user._overtime_supervised_ids


def can_review_overtime(user):
    if hasattr(user, '_overtime_can_review'):
        return user._overtime_can_review
    if not supervisor_ids(user):
        return False
    try:
        require(user, 'horas_extra', 'consultar')
        require(user, 'horas_extra', 'editar')
    except PermissionDenied:
        user._overtime_can_review = False
        return False
    user._overtime_can_review = True
    return True


def can_supervisor_resolve(item, user):
    return bool(is_manual(item) and item.estado == SUPERVISOR_PENDING and item.empleado_id != user.empleado_id
                and can_review_overtime(user) and item.empleado_id in supervisor_ids(user))


def can_hr_resolve(item, user):
    if not has_role(user, 'recursos_humanos', 'administrador') or item.empleado_id == user.empleado_id:
        return False
    if not hasattr(user, '_overtime_can_hr_edit'):
        try:
            require(user, 'horas_extra', 'editar')
            user._overtime_can_hr_edit = True
        except PermissionDenied:
            user._overtime_can_hr_edit = False
    if not user._overtime_can_hr_edit:
        return False
    return (is_manual(item) and item.estado == HR_PENDING) or (not is_manual(item) and item.estado in {SUPERVISOR_PENDING, IMPORTED})


def ready_rows(rows):
    # Aprobación final obligatoria de RRHH para declaraciones manuales.
    return rows.filter(Q(hora_desde__isnull=True, estado='Aprobado') |
                       (Q(hora_desde__isnull=False) & ~Q(estado='Rechazado')))
