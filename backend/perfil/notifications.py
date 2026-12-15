"""Avisos privados a RRHH. Nunca incluir claves, credenciales ni imágenes."""
from django.utils import timezone
from core.personnel_policy import limited_management, management_company_keys
from core.company_scope import names_query
from rest_framework.exceptions import PermissionDenied
from core.access import require
from notificaciones.models import Notificacion
from usuarios.models import Usuario
from usuarios.roles import users_with_roles
from .columns import EDITABLE_EXTRA
from .models import Empresa, Sector, Puesto, Jornada
from licencias.models import EmpleadoLegacy

LABELS = {
    'display_name': 'Nombre y apellido', 'email': 'Correo', 'phone': 'Teléfono',
    'birth_date': 'Fecha de nacimiento', 'gender': 'Género', 'address': 'Domicilio',
    'province': 'Provincia', 'postal_code': 'Código postal', 'driver_license': 'Licencia de conducir',
    'document_number': 'DNI', 'cuil': 'CUIL', 'employee_number': 'Legajo',
    'start_date': 'Fecha de ingreso', 'company_id': 'Empresa', 'sector_id': 'Sector',
    'position_id': 'Puesto', 'supervisor_id': 'Supervisor', 'schedule_id': 'Jornada',
    'workday_hours': 'Horas de jornada',
}
CATALOGS = {'company_id': Empresa, 'sector_id': Sector, 'position_id': Puesto,
            'supervisor_id': EmpleadoLegacy, 'schedule_id': Jornada}
PROFILE_CHANGE = 'cambio_perfil_rrhh'


def profile_notice_employee_ids(user):
    """None es alcance global; las restricciones nominales también rigen los avisos."""
    if not limited_management(user):
        return None
    companies = Empresa.objects.filter(names_query('nombre', management_company_keys(user))).values('pk')
    return EmpleadoLegacy.objects.filter(empresa_id__in=companies).values_list('pk', flat=True)


def _value(key, value):
    if value is None or value == '':
        return 'Sin informar'
    if key in CATALOGS:
        item = CATALOGS[key].objects.filter(pk=value).first()
        if item:
            name = item.nombre_apellido if key == 'supervisor_id' else item.nombre
            return f'{name} (ID {value})'
    return str(value)


def notify_profile_changes(user, before, after):
    changes = []
    for key, label in LABELS.items():
        old, new = _value(key, before.get(key)), _value(key, after.get(key))
        if old != new:
            changes.append(f'{label}: «{old}» → «{new}»')
    for key, field in EDITABLE_EXTRA.items():
        old = _value(key, before.get('employee_data', {}).get(key))
        new = _value(key, after.get('employee_data', {}).get(key))
        if old != new:
            changes.append(f'{field["label"]} [{key}]: «{old}» → «{new}»')
    if not changes:
        return
    message = (f'{after["display_name"]} (@{user.usuario}, ficha {user.empleado_id or "sin vincular"}) '
               'actualizó su perfil.\n' + '\n'.join(changes))
    # Cada guardado es un evento distinto; no deduplicar por empleado.
    recipients = users_with_roles(Usuario.objects.filter(activo=True), 'recursos_humanos')
    for recipient in recipients:
        try:
            require(recipient, 'empleados', roles={'recursos_humanos'})
        except PermissionDenied:
            continue
        scope = profile_notice_employee_ids(recipient)
        if scope is not None and not scope.filter(pk=user.empleado_id).exists():
            continue
        Notificacion.objects.create(usuario_id=recipient.pk, titulo='Cambio de datos de un empleado',
            mensaje=message, tipo=PROFILE_CHANGE, referencia_tipo=PROFILE_CHANGE,
            referencia_id=user.empleado_id, creado_en=timezone.now())
