"""Bandeja de revisión: solo metadatos de la etapa que puede resolver el usuario."""
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from core.access import require
from core.company_scope import operational
from core.validation import query_int
from licencias.models import EmpleadoLegacy, SolicitudLicencia, TipoLicencia
from licencias.supervision import supervised_employee_ids
from usuarios.roles import has_role
from .access import scoped_requests
from .models import Tramite
from .services import tables_ready


def allowed(user, module, action='consultar'):
    try:
        require(user, module, action)
        return True
    except PermissionDenied:
        return False


@api_view(['GET'])
def inbox(request):
    page = query_int(request, 'page', 1, 1, 10000)
    size = query_int(request, 'page_size', 6, 1, 100)
    end = page * size
    user = request.user
    hr = has_role(user, 'recursos_humanos', 'administrador')
    result, total = [], 0
    available = tables_ready()
    can_review = False
    if hr and allowed(user, 'empleados') and allowed(user, 'empleados', 'editar'):
        can_review = True
        if available:
            rows = scoped_requests(request, Tramite.objects.filter(estado__in=['Pendiente', 'En revisión']), True).exclude(usuario_id=user.pk)
            if user.empleado_id:
                rows = rows.exclude(empleado_id=user.empleado_id)
            total += rows.count()
            rows = list(rows.order_by('-creado_en', '-pk')[:end])
            names = {row.pk: row.nombre_apellido for row in EmpleadoLegacy.objects.filter(pk__in=[row.empleado_id for row in rows]).only('id', 'nombre_apellido')}
            for row in rows:
                result.append(dict(key=f'tramite-{row.pk}', title=row.titulo, employee_name=names.get(row.empleado_id, 'Sin ficha vinculada'),
                    status=row.estado, stage='Revisión de RRHH', created_at=row.creado_en,
                    url=f'/mis-solicitudes?tramite={row.pk}&vista=gestion'))

    from vacaciones.services import is_vacation
    supervisor_ids = supervised_employee_ids(user)
    license_edit = allowed(user, 'licencias', 'editar')
    for vacation in [False, True]:
        module = 'vacaciones' if vacation else 'licencias'
        if not allowed(user, module):
            continue
        supervisor = bool(supervisor_ids) and license_edit
        delegated = vacation and has_role(user, 'gerencia') and user.permisos_asignados.filter(modulo='vacaciones', accion='editar', permitido=True).exists()
        final = (hr or delegated) and allowed(user, module, 'editar')
        can_review |= supervisor or final
        types = [pk for pk, name in TipoLicencia.objects.values_list('pk', 'nombre') if is_vacation(name) == vacation]
        rows = SolicitudLicencia.objects.select_related('empleado').filter(estado='Pendiente', tipo_licencia_id__in=types)
        if user.empleado_id:
            rows = rows.exclude(empleado_id=user.empleado_id)
        condition = Q(pk__in=[])
        if supervisor:
            condition |= Q(empleado_id__in=supervisor_ids, estado_supervisor__in=['Pendiente', 'Sin asignar', 'No requerido'])
        if final:
            condition |= Q(pk__in=operational(rows.filter(estado_supervisor='Aprobada'), request).values('pk'))
        rows = rows.filter(condition)
        total += rows.count()
        for row in rows.order_by('-creado_en', '-pk')[:end]:
            url = (f'/vacaciones?vista=gestion&year={row.fecha_desde.year}&month={row.fecha_desde.month}&' if vacation else '/licencias?vista=gestion&') + f'referencia={row.pk}'
            result.append(dict(key=f'licencia-{row.pk}', title='Vacaciones' if vacation else 'Licencia', employee_name=row.empleado.nombre_apellido,
                status=row.estado, stage='Revisión de RRHH' if row.estado_supervisor == 'Aprobada' else 'Revisión del supervisor', created_at=row.creado_en, url=url))

    if allowed(user, 'horas_extra') and allowed(user, 'horas_extra', 'editar'):
        from horas_extra.models import HoraExtra
        from horas_extra.workflow import HR_PENDING, supervisor_rows, can_review_overtime
        supervisor = can_review_overtime(user)
        can_review |= hr or supervisor
        base = HoraExtra.objects.select_related('empleado').filter(hora_desde=None)
        condition = Q(pk__in=[])
        if supervisor:
            condition |= Q(pk__in=supervisor_rows(user, base.filter(estado='Pendiente')).values('pk'))
        if hr:
            condition |= Q(pk__in=operational(base.filter(estado=HR_PENDING),request).values('pk'))
        rows = base.filter(condition).exclude(cargador_id=user.pk)
        if user.empleado_id:
            rows = rows.exclude(empleado_id=user.empleado_id)
        total += rows.count()
        for row in rows.order_by('-creado_en', '-pk')[:end]:
            result.append(dict(key=f'horas-{row.pk}', title='Horas extra', employee_name=row.empleado.nombre_apellido,
                status=row.estado, stage='Revisión del supervisor' if row.estado=='Pendiente' else 'Aprobación final de RRHH', created_at=row.creado_en, url=f'/horas-extra?referencia={row.pk}'))
    result.sort(key=lambda row: (str(row['created_at']), row['key']), reverse=True)
    response = Response(dict(items=result[(page-1)*size:end], total=total, page=page, page_size=size, can_review=can_review,
        notice='' if available else 'Los trámites de perfil y documentación requieren habilitar sus tablas. Licencias y vacaciones siguen disponibles.'))
    response['Cache-Control'] = 'private, no-store'
    return response
