from usuarios.roles import has_role
from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal
from contextlib import contextmanager
from pathlib import Path
from django.http import FileResponse
from core.storage import resolve

from django.db.models import Q
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from empleados.models import Empleado
from core.validation import query_int
from core.company_scope import source_records, operational
from core.access import require
from core.audit import record
from django.shortcuts import get_object_or_404
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from licencias.models import EmpleadoLegacy, EmpleadoSupervisor
from licencias.serializers import SolicitudLicenciaSerializer, ResolucionLicenciaSerializer
from licencias.views import _notify, _save_attachment
from usuarios.models import Usuario
from usuarios.roles import users_with_roles
from .services import summary, source_for, vacation_requests, request_type
from licencias.models import SolicitudLicencia
from licencias.supervision import supervisor_users, supervisor_assigned, resolution_recipients, supervised_employee_ids

from .models import MovimientoVacaciones
from .holidays import vacation_plan

MANAGEMENT_ROLES = {"administrador", "recursos_humanos", "gerencia"}


def seniority_months(start_date, year):
    if start_date is None:
        return None
    end = date(year, 12, 31)
    if start_date > end:
        return 0
    return (end.year - start_date.year) * 12 + end.month - start_date.month - (1 if end.day < start_date.day else 0)


def entitled_days(months):
    if months is None or months < 6:
        return None
    if months <= 60:
        return Decimal("14")
    if months <= 120:
        return Decimal("21")
    if months <= 240:
        return Decimal("28")
    return Decimal("35")


@api_view(["GET"])
def resumen(request):
    year = query_int(request, "year", date.today().year, 1, 9999)
    if request.query_params.get('employee_id'):
        require(request.user, 'vacaciones', 'consultar', MANAGEMENT_ROLES)
        employee = get_object_or_404(operational(EmpleadoLegacy.objects.all(), request, 'pk'), pk=query_int(request, 'employee_id', 0, 1, 2147483647))
        return Response(summary(employee, source_for(employee.pk), year))
    if request.user.empleado_id:
        employee = get_object_or_404(EmpleadoLegacy, pk=request.user.empleado_id)
        return Response(summary(employee, source_for(employee.pk, request.user), year))
    if request.user.empleado2_id is None:
        return Response({"detail": "user_has_no_employee2"}, status=status.HTTP_409_CONFLICT)
    try:
        employee = Empleado.objects.get(pk=request.user.empleado2_id)
    except Empleado.DoesNotExist:
        return Response({"detail": "employee_not_found"}, status=status.HTTP_404_NOT_FOUND)
    return Response(summary(None, employee, year))


@api_view(["GET"])
def calendario(request):
    year = query_int(request, "year", date.today().year, 1, 9999)
    month = query_int(request, "month", date.today().month, 1, 12)
    management = has_role(request.user, *MANAGEMENT_ROLES) and request.query_params.get('scope') != 'mine'
    team = not management and request.query_params.get('scope') == 'all'
    if not management and request.user.empleado2_id is None and request.user.empleado_id is None:
        return Response({"detail": "user_has_no_employee2"}, status=status.HTTP_409_CONFLICT)
    first = date(year, month, 1)
    last = date(year, month, monthrange(year, month)[1])
    queryset = MovimientoVacaciones.objects.select_related("empleado").filter(
        fecha_desde__isnull=False,
        fecha_hasta__isnull=False,
        fecha_desde__lte=last,
        fecha_hasta__gte=first,
    )
    if team:
        # Supervisión consulta solicitudes del equipo, no históricos ajenos.
        queryset = queryset.none()
    elif not management:
        queryset = queryset.filter(empleado_id=request.user.empleado2_id)
    elif query := request.query_params.get("q", "").strip():
        queryset = queryset.filter(
            Q(empleado__nombre_completo__icontains=query)
            | Q(empleado__nombre__icontains=query)
            | Q(empleado__apellido__icontains=query)
            | Q(empleado__numero_legajo__icontains=query)
        )
    if management:
        queryset = source_records(queryset, request, "empleado_id")
    events = []
    for movement in queryset.order_by("fecha_desde"):
        visual_to = movement.fecha_hasta
        span = (movement.fecha_hasta - movement.fecha_desde).days + 1
        informed = int(movement.dias or 0)
        if span > 60 and 0 < informed <= 60:
            visual_to = movement.fecha_desde + timedelta(days=informed - 1)
        if movement.fecha_desde > last or visual_to < first:
            continue
        events.append({
            "key": f"movement-{movement.id}",
            "employee2_id": movement.empleado_id,
            "employee_name": movement.empleado.display_name,
            "employee_number": movement.empleado.numero_legajo,
            "date_from": movement.fecha_desde,
            "date_to": visual_to,
            "original_date_to": movement.fecha_hasta,
            "inconsistent_date": visual_to != movement.fecha_hasta,
            "days": movement.dias,
            "status": "Histórica",
            "kind": "historical",
            "detail": None,
        })
    requests = vacation_requests().select_related('empleado', 'tipo_licencia').filter(fecha_desde__lte=last, fecha_hasta__gte=first, estado__in=['Pendiente','Aprobada'])
    if management:
        requests = operational(requests, request)
    elif team:
        requests = requests.filter(empleado_id__in=supervised_employee_ids(request.user))
    else:
        requests = requests.filter(empleado_id=request.user.empleado_id) if request.user.empleado_id else requests.none()
    if query := request.query_params.get('q', '').strip():
        requests = requests.filter(empleado__nombre_apellido__icontains=query)
    posted_ids = set(MovimientoVacaciones.objects.filter(licencia_id__in=requests.values('pk')).values_list('licencia_id',flat=True))
    for item in requests:
        if item.pk not in posted_ids:
            events.append({'key':f'request-{item.pk}','employee2_id':None,'employee_name':item.empleado.nombre_apellido,
                           'employee_number':item.empleado.legajo,'date_from':item.fecha_desde,'date_to':item.fecha_hasta,
                           'days':item.cantidad_dias,'status':item.estado,'kind':'request','detail':None})
    return Response({
        "year": year,
        "month": month,
        "management_view": management,
        "people_count": len({event["employee_name"] for event in events}),
        "events": events,
    })


@api_view(['GET'])
def personas(request):
    require(request.user,'vacaciones','consultar',MANAGEMENT_ROLES)
    employees = operational(EmpleadoLegacy.objects.all(),request,'pk').order_by('nombre_apellido','id')
    return Response([{'id':e.pk,'name':e.nombre_apellido,'employee_number':e.legajo} for e in employees])


class VacationInput(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    reason = serializers.CharField(max_length=2000,allow_blank=True,required=False)


def require_manual(user):
    for action in ('consultar', 'crear'):
        require(user, 'vacaciones', action, {'administrador', 'recursos_humanos'})


@api_view(['GET'])
def preview(request):
    require(request.user, 'vacaciones', 'consultar', personal=True)
    payload = VacationInput(data=request.query_params)
    payload.is_valid(raise_exception=True)
    return Response(vacation_plan(payload.validated_data['date_from'], payload.validated_data['date_to']))


def validate_overlap(employee, start, end):
    if vacation_requests().filter(empleado_id=employee.pk, estado__in=['Pendiente', 'Aprobada'], fecha_desde__lte=end, fecha_hasta__gte=start).exists():
        raise ValidationError('Ya existe una solicitud pendiente o aprobada que se superpone con esas fechas.')
    source = source_for(employee.pk)
    if source:
        movements = MovimientoVacaciones.objects.filter(empleado_id=source.pk, tipo__in=['GOCE', 'HISTORICO_IMPORTADO'], fecha_desde__lte=end, fecha_hasta__gte=start)
        for movement in movements:
            visual_end = movement.fecha_hasta
            span, informed = (visual_end - movement.fecha_desde).days + 1, int(movement.dias or 0)
            if span > 60 and 0 < informed <= 60:
                visual_end = movement.fecha_desde + timedelta(days=informed - 1)
            if visual_end >= start:
                raise ValidationError('El período se superpone con vacaciones históricas ya registradas.')


@api_view(['POST'])
def manual(request):
    require_manual(request.user)
    class ManualInput(VacationInput):
        employee_id = serializers.IntegerField(min_value=1, max_value=2147483647)
    payload = ManualInput(data=request.data)
    payload.is_valid(raise_exception=True)
    employee_id = payload.validated_data['employee_id']
    get_object_or_404(operational(EmpleadoLegacy.objects.all(), request, 'pk'), pk=employee_id)
    if employee_id == request.user.empleado_id:
        raise PermissionDenied('Otra persona de RRHH debe registrar tus vacaciones; no podés aprobarlas para vos mismo.')
    plan = vacation_plan(payload.validated_data['date_from'], payload.validated_data['date_to'])
    start, end, days = date.fromisoformat(plan['date_from']), date.fromisoformat(plan['date_to']), Decimal(plan['days']).quantize(Decimal('0.01'))
    with transaction.atomic():
        employee = get_object_or_404(EmpleadoLegacy.objects.select_for_update(), pk=employee_id)
        from empleados.employment import employment_state
        if employment_state(employee.estado) != 'Activo':
            raise ValidationError('Seleccioná un empleado activo para registrar vacaciones.')
        if employee.fecha_ingreso and start < employee.fecha_ingreso:
            raise ValidationError('El período no puede comenzar antes de la fecha de ingreso del empleado.')
        from .policy import validate_dates
        validate_dates(employee, start, end)
        validate_overlap(employee, start, end)
        balance = summary(employee, source_for(employee.pk), start.year)
        if days > balance['available_to_request']:
            raise ValidationError('El empleado no tiene saldo disponible suficiente para ese período.')
        now = timezone.now()
        item = SolicitudLicencia.objects.create(empleado=employee, tipo_licencia=request_type(), fecha_desde=start, fecha_hasta=end,
            cantidad_dias=days, motivo=payload.validated_data.get('reason'), estado='Aprobada', estado_supervisor='No requerido',
            aprobado_por=request.user.pk, fecha_resolucion=now, creado_en=now)
        from tramites.vacations import capture
        capture(item, calculation=plan, registration={'mode': 'manual', 'registered_by': request.user.pk})
        record(request, 'vacaciones', 'registro_manual', item.pk, 201)
        # Aviso al empleado, nunca una tarea de aprobación al supervisor.
        _notify(Usuario.objects.filter(activo=True, empleado_id=employee.pk), 'Vacaciones registradas por RRHH',
            f'RRHH registró tus vacaciones del {start:%d/%m/%Y} al {end:%d/%m/%Y}. Regreso: {date.fromisoformat(plan["return_date"]):%d/%m/%Y}.', item.pk, 'license')
    return Response(SolicitudLicenciaSerializer(item, context={'request': request}).data, status=201)


@contextmanager
def vacation_attachment(request):
    upload=request.FILES.get('attachment')
    # El adjunto de vacaciones siempre es opcional, también si el catálogo
    # conserva una configuración histórica de requiere_adjunto=True.
    path=None
    if upload:
        path,error=_save_attachment(upload)
        if error:
            raise ValidationError('El adjunto debe ser PDF, Word o imagen y no superar 10 MB.')
    try:
        yield path
    except Exception:
        if path:
            Path(path).unlink(missing_ok=True)
        raise


@api_view(['GET','POST'])
def solicitudes(request):
    if request.method == 'GET':
        requests = vacation_requests().select_related('empleado','tipo_licencia').order_by('-creado_en','-id')
        management = has_role(request.user,*MANAGEMENT_ROLES) and request.query_params.get('scope')!='mine'
        if management:
            requests = operational(requests, request)
        elif request.query_params.get('scope') == 'all':
            requests = requests.filter(empleado_id__in=supervised_employee_ids(request.user))
        else:
            requests = requests.filter(empleado_id=request.user.empleado_id) if request.user.empleado_id else requests.none()
        if request.query_params.get('employee_id'):
            if not management:
                raise PermissionDenied()
            requests = requests.filter(empleado_id=query_int(request,'employee_id',0,1,2147483647))
        requests = list(requests)
        from tramites.models import ConstanciaVacaciones
        snapshots = {}
        for row in ConstanciaVacaciones.objects.filter(licencia_id__in=[item.pk for item in requests]).order_by('licencia_id', '-pk'):
            snapshots.setdefault(row.licencia_id, row.datos)
        return Response(SolicitudLicenciaSerializer(requests,many=True,context={'request':request, 'vacation_snapshots': {item.pk: snapshots.get(item.pk, {}) for item in requests}}).data)
    return create_vacation(request)


def create_vacation(request,leave_type=None):
    require(request.user,'vacaciones','crear',personal=True)
    from usuarios.employee_link import persist_employee_link
    persist_employee_link(request.user)
    if not request.user.empleado_id:
        raise ValidationError('RRHH debe vincular tu cuenta con tu ficha de empleado antes de solicitar vacaciones.')
    payload=VacationInput(data=request.data)
    payload.is_valid(raise_exception=True)
    plan=vacation_plan(payload.validated_data['date_from'],payload.validated_data['date_to'])
    start,end=date.fromisoformat(plan['date_from']),date.fromisoformat(plan['date_to'])
    days=Decimal(plan['days']).quantize(Decimal('0.01'))
    with vacation_attachment(request) as attachment_path, transaction.atomic():
        employee=get_object_or_404(EmpleadoLegacy.objects.select_for_update(),pk=request.user.empleado_id)
        from .policy import validate_dates
        validate_dates(employee,start,end)
        validate_overlap(employee,start,end)
        balance=summary(employee,source_for(employee.pk,request.user),start.year)
        if days>balance['available_to_request']:
            raise ValidationError('No tenés saldo disponible suficiente para ese período.')
        vacation_type=leave_type if leave_type is not None else request_type()
        supervisors=supervisor_users(employee.pk)
        supervisor_state='Pendiente' if supervisor_assigned(employee.pk) else 'Sin asignar'
        item=SolicitudLicencia.objects.create(empleado=employee,tipo_licencia=vacation_type,fecha_desde=start,fecha_hasta=end,
            cantidad_dias=days,motivo=payload.validated_data.get('reason'),archivo_adjunto=attachment_path,estado='Pendiente',estado_supervisor=supervisor_state,creado_en=timezone.now())
        from tramites.vacations import capture
        capture(item, calculation=plan, registration={'mode': 'request'})
        recipients=supervisors if supervisor_state=='Pendiente' else users_with_roles(Usuario.objects.filter(activo=True),'recursos_humanos')
        _notify(recipients.exclude(pk=request.user.pk),
                'Nueva solicitud de vacaciones' if supervisor_state=='Pendiente' else 'Vacaciones sin supervisor asignado',
                f'{employee.nombre_apellido} solicitó vacaciones para el {start:%d/%m/%Y}.' + (' RRHH debe asignar un supervisor antes de resolverla.' if supervisor_state=='Sin asignar' else ''),
                item.pk,'license_supervisor' if supervisor_state=='Pendiente' else 'license_no_supervisor')
        if supervisor_state=='Pendiente' and not supervisors.exists():
            _notify(users_with_roles(Usuario.objects.filter(activo=True),'recursos_humanos').exclude(pk=request.user.pk),
                    'Vacaciones: revisar acceso del supervisor',
                    'Hay supervisor asignado, pero no tiene una cuenta activa. Revisá la vinculación; no se omite su aprobación.',item.pk,'license_no_supervisor')
        record(request,'vacaciones','solicitar',item.pk,201)
    return Response(SolicitudLicenciaSerializer(item,context={'request':request}).data,status=201)


@api_view(['POST'])
def resolver(request,leave_id):
    return resolve_vacation(request,leave_id)


def resolve_vacation(request,leave_id):
    require(request.user,'vacaciones','editar',MANAGEMENT_ROLES)
    if not has_role(request.user, 'administrador', 'recursos_humanos') and not request.user.permisos_asignados.filter(
            modulo='vacaciones', accion='editar', permitido=True).exists():
        raise PermissionDenied('RRHH debe validar y habilitar expresamente tu permiso de aprobación de vacaciones.')
    payload=ResolucionLicenciaSerializer(data=request.data)
    payload.is_valid(raise_exception=True)
    visible=get_object_or_404(operational(vacation_requests(),request),pk=leave_id)
    if visible.empleado_id==request.user.empleado_id:
        raise PermissionDenied('Otra persona de RRHH o Gerencia debe resolver tus propias vacaciones.')
    with transaction.atomic():
        employee=get_object_or_404(EmpleadoLegacy.objects.select_for_update(),pk=visible.empleado_id)
        item=get_object_or_404(vacation_requests().select_for_update(),pk=leave_id)
        if item.estado!='Pendiente':
            return Response({'detail':'La solicitud ya fue resuelta.'},status=409)
        if item.estado_supervisor != 'Aprobada':
            return Response({'detail': 'Primero debe aprobar la solicitud su supervisor. RRHH debe completar su asignación; no se puede omitir esa etapa.'}, status=409)
        if payload.validated_data['decision']=='Aprobada':
            balance=summary(employee,source_for(employee.pk),item.fecha_desde.year)
            if (item.cantidad_dias or Decimal(0))>balance['current_balance']:
                raise ValidationError('El saldo actual no alcanza para aprobar esta solicitud.')
        item.estado=payload.validated_data['decision']
        item.observacion_rrhh=payload.validated_data.get('observation')
        item.aprobado_por=request.user.pk
        item.fecha_resolucion=timezone.now()
        item.save(update_fields=['estado','observacion_rrhh','aprobado_por','fecha_resolucion'])
        from tramites.vacations import capture
        capture(item)
        _notify(resolution_recipients(item.empleado_id),'Resolución de vacaciones',
                f'Tu solicitud fue {item.estado.lower()}.',item.pk,'license')
        record(request,'vacaciones','resolver',item.pk)
    return Response(SolicitudLicenciaSerializer(item,context={'request':request}).data)


@api_view(['GET'])
def adjunto(request,leave_id):
    require(request.user,'vacaciones','exportar')
    requests=vacation_requests()
    if has_role(request.user,*MANAGEMENT_ROLES):
        requests=operational(requests,request)
    else:
        requests=requests.filter(empleado_id=request.user.empleado_id) if request.user.empleado_id else requests.none()
    item=get_object_or_404(requests,pk=leave_id,archivo_adjunto__isnull=False)
    path=resolve(item.archivo_adjunto,('licencias','licenses'))
    response=FileResponse(path.open('rb'),as_attachment=True,filename=path.name)
    response['Cache-Control']='private, no-store'
    return response
