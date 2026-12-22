"""Avisos de nuevas altas de Trilay, privados y sin credenciales."""
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from core.access import require
from core.company_scope import authorized_employees
from core.personnel_policy import external_employee
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from notificaciones.models import Notificacion
from perfil.models import Empresa
from usuarios.employment import employment_inactive
from usuarios.models import Usuario
from usuarios.roles import has_role, users_with_roles

NEW_EMPLOYEE = 'alta_trilay'


def notice_employee_scope(user):
    """Revalidar rol, permisos y alcance al entregar/abrir el aviso."""
    if not has_role(user, 'recursos_humanos', 'administrador'):
        return EmpleadoLegacy.objects.none()
    try:
        require(user, 'empleados', roles={'recursos_humanos', 'administrador'})
    except PermissionDenied:
        return EmpleadoLegacy.objects.none()
    return authorized_employees(user)


def notify_new_employees(records, operational_links):
    """Solo IDs nuevos de origen con ficha comprobada, dentro de la transacción."""
    if not operational_links:
        return 0
    masters = {row.pk: row for row in EmpleadoLegacy.objects.filter(pk__in=set(operational_links.values())).only(
        'id', 'nombre_apellido', 'dni', 'cuil', 'legajo', 'fecha_ingreso', 'empresa_id', 'plaza', 'estado', 'correo', 'telefono')}
    companies = dict(Empresa.objects.values_list('pk', 'nombre'))
    sources = dict(Empleado.objects.filter(id_usuario__in=operational_links).values_list('id_usuario', 'pk'))
    accounts = {row.empleado2_id: row for row in Usuario.objects.filter(empleado2_id__in=sources.values()).only(
        'id', 'empleado2_id', 'empleado_id', 'usuario')}
    recipients = []
    for user in users_with_roles(Usuario.objects.filter(activo=True).select_related('rol'), 'recursos_humanos', 'administrador'):
        if employment_inactive(user) or external_employee(user):
            continue
        allowed = set(notice_employee_scope(user).filter(pk__in=masters).values_list('pk', flat=True))
        if allowed:
            recipients.append((user.pk, allowed))
    created = 0
    for row in records:
        master = masters.get(operational_links.get(row['id_usuario']))
        if master is None:
            continue
        account = accounts.get(sources.get(row['id_usuario']))
        account_linked = bool(account and account.empleado_id == master.pk)
        def value(data):
            return str(data) if data is not None and str(data).strip() else 'Sin informar'
        lines = [
            'Se incorporó un nuevo registro de Trilay a la tabla de empleados de RRHH.',
            f'Nombre y apellido: {master.nombre_apellido}',
            f'Ficha: {master.pk} · ID de origen Trilay: {row["id_usuario"]}',
            f'DNI: {value(master.dni)}', f'CUIL: {value(master.cuil)}',
            f'Legajo: {value(master.legajo)}',
            f'Fecha de ingreso: {master.fecha_ingreso.strftime("%d/%m/%Y") if master.fecha_ingreso else "Sin informar"}',
            f'Empresa: {companies.get(master.empresa_id, "Sin empresa; pendiente de clasificación por RRHH")}',
            f'Plaza laboral: {value(master.plaza)}', f'Estado laboral: {value(master.estado)}',
            f'Correo: {value(master.correo)}', f'Teléfono: {value(master.telefono)}',
            f'Usuario del sistema: {account.usuario if account_linked else "Pendiente de vinculación o revisión"}',
        ]
        if account_linked:
            lines.append('Cuenta vinculada a esta ficha. El acceso conserva las restricciones por estado laboral y empresa.')
        else:
            lines.append('La incorporación de la ficha no confirma un acceso habilitado. Revisar los resultados de sincronización.')
        for user_id, allowed in recipients:
            if master.pk not in allowed:
                continue
            # Una ficha puede coincidir con más de un ID de origen en el lote.
            # El bloqueo de sincronización y la transacción evitan carreras.
            _, was_created = Notificacion.objects.get_or_create(
                usuario_id=user_id, tipo=NEW_EMPLOYEE, referencia_tipo=NEW_EMPLOYEE, referencia_id=master.pk,
                defaults={'titulo': 'Nuevo empleado incorporado desde Trilay', 'mensaje': '\n'.join(lines),
                          'leida': False, 'creado_en': timezone.now()})
            created += int(was_created)
    return created
