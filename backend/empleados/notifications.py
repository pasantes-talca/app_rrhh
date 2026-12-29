"""Avisos de pérdida de supervisión; el alcance se verifica al crear y al leer."""
from django.db.models import Q
from django.utils import timezone
from licencias.models import EmpleadoLegacy, EmpleadoSupervisor
from licencias.supervision import supervisor_users
from notificaciones.models import Notificacion
from usuarios.models import Usuario
from usuarios.roles import users_with_roles, has_role
from usuarios.employment import employment_inactive
from core.access import require
from core.company_scope import authorized_employees
from core.personnel_policy import external_employee
from rest_framework.exceptions import PermissionDenied

EMPLOYEE_NOTICE = 'sin_supervisor'
HR_NOTICE = 'sin_supervisor_rrhh'


def hr_notice_scope(user):
    if not has_role(user, 'recursos_humanos'):
        return EmpleadoLegacy.objects.none()
    try:
        require(user, 'empleados', roles={'recursos_humanos'})
    except PermissionDenied:
        return EmpleadoLegacy.objects.none()
    return authorized_employees(user)


def affected_employees(supervisor_id):
    source_ids = Usuario.objects.filter(empleado_id=supervisor_id, empleado2_id__isnull=False).values('empleado2_id')
    shared_sources = EmpleadoSupervisor.objects.filter(supervisor_empleado2_id__in=source_ids, activo=True).values('empleado2_id')
    shared_ids = Usuario.objects.filter(empleado2_id__in=shared_sources, empleado_id__isnull=False).values('empleado_id')
    return EmpleadoLegacy.objects.filter(estado__iexact='Activo').filter(
        Q(supervisor_id=supervisor_id) | Q(supervisor_id=None, pk__in=shared_ids)).exclude(pk=supervisor_id).distinct()


def notify_supervisor_loss(employee_ids):
    recipients = []
    for user in users_with_roles(Usuario.objects.filter(activo=True).select_related('rol'), 'recursos_humanos'):
        if not employment_inactive(user) and not external_employee(user):
            recipients.append((user.pk, set(hr_notice_scope(user).filter(pk__in=employee_ids).values_list('pk', flat=True))))
    now = timezone.now()
    for employee in EmpleadoLegacy.objects.filter(pk__in=employee_ids, estado__iexact='Activo'):
        if supervisor_users(employee.pk).exists():
            continue
        for user in Usuario.objects.filter(empleado_id=employee.pk, activo=True):
            if external_employee(user):
                continue
            Notificacion.objects.create(usuario_id=user.pk, titulo='Sin supervisor disponible',
                mensaje='Tu supervisor dejó de estar activo. Actualmente no tenés un supervisor disponible para revisar tus solicitudes. Contactá a RRHH para revisar la asignación.',
                tipo=EMPLOYEE_NOTICE, referencia_tipo=EMPLOYEE_NOTICE, referencia_id=employee.pk, creado_en=now)
        for user_id, allowed in recipients:
            if employee.pk in allowed:
                Notificacion.objects.create(usuario_id=user_id, titulo='Empleado sin supervisor disponible',
                    mensaje=f'{employee.nombre_apellido} quedó sin supervisor disponible tras la inactivación de su supervisor. Revisá su ficha y asigná un supervisor activo para sus solicitudes.',
                    tipo=HR_NOTICE, referencia_tipo=HR_NOTICE, referencia_id=employee.pk, creado_en=now)
