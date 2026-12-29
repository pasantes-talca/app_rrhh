"""Destinos internos resueltos por referencia y permisos actuales, nunca por URL libre."""
from urllib.parse import urlencode
from rest_framework.exceptions import PermissionDenied
from core.access import require
from usuarios.roles import has_role

DOCUMENTS={'documento','documento_empleado','documento_rrhh'}
LICENSES={'licencia','licencia_rrhh','licencia_supervisor','licencia_supervisor_resultado','licencia_sin_supervisor',
          'license','license_received','license_hr','license_supervisor','license_supervisor_result','license_supervisor_resultado','license_no_supervisor'}


def destination(item,user):
    try:
        return resolve_destination(item,user)
    except PermissionDenied:
        return None


def link(path,pk,label,**params):
    return {'url':path+'?'+urlencode({'referencia':pk,**params}),'label':label}


def resolve_destination(item,user):
    pk=item.referencia_id
    if not pk or pk<1:
        return None
    kind=item.referencia_tipo
    if kind == 'sin_supervisor_rrhh':
        from empleados.notifications import hr_notice_scope
        employee = hr_notice_scope(user).filter(pk=pk).first()
        return {'url': f'/nomina?employee={pk}&employee_view=supervisor', 'label': 'Asignar supervisor a ' + employee.nombre_apellido} if employee else None
    if kind == 'sin_supervisor':
        return {'url': '/perfil', 'label': 'Ver mi perfil'} if user.empleado_id == pk else None
    if kind == 'alta_trilay':
        from integraciones.notifications import notice_employee_scope
        employee = notice_employee_scope(user).filter(pk=pk).first()
        if employee:
            # Limpiar únicamente los filtros de presentación; no el alcance de
            # la cuenta. La ficha vuelve a verificar los permisos en el backend.
            return {'url': f'/empleados/{pk}?company=', 'label': 'Ver ficha de ' + employee.nombre_apellido}
        return None
    if kind == 'tramite':
        from tramites.models import Tramite
        from tramites.services import tables_ready
        if not tables_ready():
            return None
        from tramites.access import scoped_requests
        row = Tramite.objects.filter(pk=pk).first()
        if row and row.usuario_id == user.pk:
            return {'url': f'/mis-solicitudes?tramite={pk}', 'label': row.titulo}
        if row and has_role(user, 'recursos_humanos', 'administrador'):
            from types import SimpleNamespace
            from django.http import QueryDict
            request = SimpleNamespace(user=user, session={}, query_params=QueryDict())
            if scoped_requests(request, Tramite.objects.filter(pk=pk), True).exists():
                return {'url': f'/mis-solicitudes?vista=gestion&tramite={pk}', 'label': row.titulo}
        return None
    if kind == 'cambio_perfil_rrhh':
        if not has_role(user, 'recursos_humanos'):
            return None
        require(user, 'empleados', roles={'recursos_humanos'})
        from licencias.models import EmpleadoLegacy
        employee = EmpleadoLegacy.objects.filter(pk=pk).first()
        return {'url': f'/empleados/{pk}', 'label': 'Ficha de ' + employee.nombre_apellido} if employee else None
    management=has_role(user,'administrador','recursos_humanos')
    if kind in DOCUMENTS:
        from documentos.models import Documento,Recibo
        from documentos.services import can_access
        require(user,'documentos')
        document=Documento.objects.select_related('empleado').filter(pk=pk).first()
        if not document or not can_access(document,user):
            return None
        receipt=Recibo.objects.filter(documento_id=pk).first()
        if receipt:
            if not management and receipt.empleado_id!=user.empleado_id:
                return None
            return link('/recibos',receipt.pk,'Recibo · '+receipt.periodo)
        label='Documento: '+document.nombre_documento
        if document.empleado:
            label+=' · '+document.empleado.nombre_apellido
        return link('/documentos',pk,label,empleado=document.empleado_id or '',estado=document.estado)
    if kind=='recibo_sueldo':
        from documentos.models import Recibo
        require(user,'documentos')
        receipt=Recibo.objects.select_related('empleado').filter(pk=pk).first()
        if receipt and (management or receipt.empleado_id==user.empleado_id):
            return link('/recibos',pk,'Recibo '+receipt.periodo+' · '+receipt.empleado.nombre_apellido)
    elif kind in LICENSES:
        from licencias.models import SolicitudLicencia
        from licencias.views import _supervised_employee_ids
        from vacaciones.services import is_vacation
        leave=SolicitudLicencia.objects.select_related('tipo_licencia','empleado').filter(pk=pk).first()
        if not leave:
            return None
        vacation=is_vacation(leave.tipo_licencia.nombre)
        require(user,'vacaciones' if vacation else 'licencias')
        own=bool(user.empleado_id and leave.empleado_id==user.empleado_id)
        manage_vacation=vacation and has_role(user,'administrador','recursos_humanos','gerencia')
        if not (own or management or manage_vacation or leave.empleado_id in _supervised_employee_ids(user)):
            return None
        label=leave.tipo_licencia.nombre+' · '+leave.empleado.nombre_apellido
        if vacation:
            return link('/vacaciones',pk,label,vista='personal' if own else 'gestion',year=leave.fecha_desde.year,month=leave.fecha_desde.month)
        return link('/licencias',pk,label,vista='personal' if own else 'gestion')
    elif kind in {'horas_extra','horas_extra_rrhh','horas_extra_supervisor','horas_extra_resultado','horas_extra_sin_supervisor'}:
        from horas_extra.models import HoraExtra
        from horas_extra.workflow import supervisor_rows, can_review_overtime
        require(user,'horas_extra')
        overtime=HoraExtra.objects.select_related('empleado').filter(pk=pk).first()
        if overtime and (management or overtime.empleado_id==user.empleado_id or
                         (can_review_overtime(user) and supervisor_rows(user, HoraExtra.objects.filter(pk=pk)).exists())):
            return link('/horas-extra',pk,'Horas extra · '+overtime.empleado.nombre_apellido)
    elif kind=='sancion':
        from sanciones.models import Sancion
        require(user,'sanciones')
        sanction=Sancion.objects.select_related('empleado').filter(pk=pk).first()
        if sanction and (management or (sanction.empleado_id==user.empleado_id and sanction.estado=='Notificada')):
            return link('/sanciones',pk,'Medida disciplinaria · '+sanction.empleado.nombre_apellido)
    elif kind=='noticia':
        from noticias.views import _visible
        require(user,'noticias')
        news=_visible(user).filter(pk=pk).first()
        if news:
            return link('/noticias',pk,news.titulo)
    elif kind in {'empleado','employee'}:
        from licencias.models import EmpleadoLegacy
        require(user,'empleados',roles={'administrador','recursos_humanos','gerencia'})
        employee=EmpleadoLegacy.objects.filter(pk=pk).first()
        if employee:
            return {'url':f'/empleados/{pk}','label':employee.nombre_apellido}
    return None
