from usuarios.roles import has_role
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.db import transaction
from core.audit import record
from django.shortcuts import get_object_or_404
from django.http import FileResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from notificaciones.models import Notificacion
from core.company_scope import operational
from usuarios.models import Usuario
from usuarios.roles import users_with_roles

from .models import EmpleadoSupervisor, SolicitudLicencia, TipoLicencia
from .serializers import CrearLicenciaSerializer, ResolucionLicenciaSerializer, SolicitudLicenciaSerializer, TipoLicenciaSerializer
from .supervision import supervised_employee_ids, supervisor_users, supervisor_assigned, resolution_recipients

MANAGEMENT_ROLES = {"administrador", "recursos_humanos"}
ALLOWED_CONTENT_TYPES = {"application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "image/jpeg", "image/png"}


def _supervised_employee_ids(user):
    return supervised_employee_ids(user)


def _notify(users, title, message, reference, reference_type):
    now = timezone.now()
    for user in users:
        Notificacion.objects.get_or_create(
            usuario_id=user.id, referencia_tipo=reference_type, referencia_id=reference,
            defaults={"titulo": title, "mensaje": message, "tipo": "licencia", "leida": False, "creado_en": now},
        )


def _save_attachment(upload):
    if upload.content_type not in ALLOWED_CONTENT_TYPES:
        return None, "unsupported_file_type"
    if upload.size > 10 * 1024 * 1024:
        return None, "file_too_large"
    safe_name = Path(upload.name).name.replace(" ", "_")
    relative = Path("licenses") / f"{uuid4().hex}_{safe_name}"
    target = (settings.MEDIA_ROOT / relative).resolve()
    root = settings.MEDIA_ROOT.resolve()
    if root not in target.parents:
        return None, "invalid_storage_path"
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("xb") as destination:
        for chunk in upload.chunks():
            destination.write(chunk)
    return str(target), None


@api_view(["GET"])
def tipos(request):
    from rest_framework.exceptions import ValidationError
    try:
        year = int(request.query_params.get('year', timezone.localdate().year))
        if not 1900 <= year <= 2200:
            raise ValueError()
    except (TypeError, ValueError):
        raise ValidationError({'detail': 'Indicá un año válido.'})
    dates = None
    if request.query_params.get('date_from') and request.query_params.get('date_to'):
        from datetime import date
        try:
            start, end = (date.fromisoformat(request.query_params[key]) for key in ('date_from', 'date_to'))
            if start <= end and (end-start).days <= 365:
                dates = (start, end)
        except ValueError:
            raise ValidationError({'detail': 'Indicá fechas válidas.'})
    queryset = TipoLicencia.objects.filter(activo=True).order_by("nombre")
    return Response(TipoLicenciaSerializer(queryset, many=True,
        context={'employee_id': request.user.empleado_id, 'year': year, 'dates': dates}).data)


@api_view(["GET"])
def listar(request):
    queryset = SolicitudLicencia.objects.select_related("empleado", "tipo_licencia").order_by("-fecha_desde")
    scope = request.query_params.get('scope')
    if scope == 'mine':
        # La autogestión no depende del rol ni de los filtros del personal.
        queryset = queryset.filter(empleado_id=request.user.empleado_id) if request.user.empleado_id else queryset.none()
    elif not has_role(request.user, *MANAGEMENT_ROLES):
        allowed = _supervised_employee_ids(request.user)
        if request.user.empleado_id and scope != 'team':
            allowed.add(request.user.empleado_id)
        queryset = queryset.filter(empleado_id__in=allowed) if allowed else queryset.none()
    else:
        queryset = operational(queryset, request)
    if scope in {'mine', 'team'}:
        # Vacaciones conserva su módulo y saldo propios. La ruta sin scope
        # sigue siendo compatible con clientes anteriores.
        from vacaciones.services import vacation_requests
        queryset = queryset.exclude(pk__in=vacation_requests().values('pk'))
    return Response(SolicitudLicenciaSerializer(queryset, many=True, context={"request":request}).data)


@api_view(["POST"])
def crear(request):
    from usuarios.employee_link import persist_employee_link
    persist_employee_link(request.user)
    if not request.user.empleado_id:
        return Response({"detail": "user_has_no_employee"}, status=status.HTTP_409_CONFLICT)
    serializer = CrearLicenciaSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    leave_type = TipoLicencia.objects.filter(pk=serializer.validated_data["type_id"], activo=True).first()
    if not leave_type:
        return Response({"detail": "invalid_leave_type"}, status=status.HTTP_400_BAD_REQUEST)
    from vacaciones.services import is_vacation
    if is_vacation(leave_type.nombre):
        from vacaciones.views import create_vacation
        return create_vacation(request,leave_type)
    attachment = request.FILES.get("attachment")
    attachment_path = None
    if attachment:
        attachment_path, error = _save_attachment(attachment)
        if error:
            code = status.HTTP_413_REQUEST_ENTITY_TOO_LARGE if error == "file_too_large" else status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
            return Response({"detail": error}, status=code)
    supervisors = supervisor_users(request.user.empleado_id)
    supervisor_status = "Pendiente" if supervisor_assigned(request.user.empleado_id) else "Sin asignar"
    try:
        with transaction.atomic():
            from .models import EmpleadoLegacy
            from .balances import validate_request
            # Serializa las reservas de la misma persona, incluso entre dos cuentas.
            EmpleadoLegacy.objects.select_for_update().get(pk=request.user.empleado_id)
            validate_request(leave_type, request.user.empleado_id, serializer.validated_data)
            item = SolicitudLicencia.objects.create(
                empleado_id=request.user.empleado_id, tipo_licencia=leave_type,
                fecha_desde=serializer.validated_data["date_from"], fecha_hasta=serializer.validated_data["date_to"],
                cantidad_dias=serializer.validated_data["days"], motivo=serializer.validated_data.get("reason"),
                archivo_adjunto=attachment_path, estado="Pendiente", estado_supervisor=supervisor_status, creado_en=timezone.now(),
            )
            recipients = supervisors if supervisor_status == "Pendiente" else users_with_roles(Usuario.objects.filter(activo=True), "recursos_humanos")
            _notify(recipients.exclude(pk=request.user.pk), "Nueva solicitud de licencia" if supervisor_status == "Pendiente" else "Licencia sin supervisor asignado",
                    f"{item.empleado.nombre_apellido} solicitó {leave_type.nombre}." + (" RRHH debe asignar un supervisor antes de resolverla." if supervisor_status == "Sin asignar" else ""),
                    item.id, "license_supervisor" if supervisor_status == "Pendiente" else "license_no_supervisor")
            if supervisor_status == "Pendiente":
                _notify(users_with_roles(Usuario.objects.filter(activo=True).exclude(empleado_id=item.empleado_id), "recursos_humanos"),
                        "Nueva licencia: pendiente de supervisión",
                        f"{item.empleado.nombre_apellido} solicitó {leave_type.nombre}, del {item.fecha_desde:%d/%m/%Y} al {item.fecha_hasta:%d/%m/%Y}. Todavía requiere la aprobación del supervisor antes de la revisión de RRHH.",
                        item.pk, "license_received")
            if supervisor_status == 'Pendiente' and not supervisors.exists():
                _notify(users_with_roles(Usuario.objects.filter(activo=True),'recursos_humanos'), 'Licencia: revisar acceso del supervisor',
                        'Hay supervisor asignado, pero no tiene una cuenta activa para recibir la solicitud. Revisá la vinculación; no se omite su aprobación.', item.pk,'license_no_supervisor')
            record(request,"licencias","solicitar",item.pk,201)
    except Exception:
        if attachment_path:
            Path(attachment_path).unlink(missing_ok=True)
        raise
    item = SolicitudLicencia.objects.select_related("empleado", "tipo_licencia").get(pk=item.pk)
    return Response(SolicitudLicenciaSerializer(item,context={"request":request}).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
def resolver_supervisor(request, leave_id):
    payload = ResolucionLicenciaSerializer(data=request.data)
    payload.is_valid(raise_exception=True)
    with transaction.atomic():
        item = get_object_or_404(SolicitudLicencia.objects.select_for_update(),pk=leave_id)
        if item.empleado_id == request.user.empleado_id or item.empleado_id not in supervised_employee_ids(request.user) or item.estado != "Pendiente" or item.estado_supervisor not in {"Pendiente","Sin asignar","No requerido"}:
            return Response({"detail": "license_not_available_for_supervisor"}, status=403)
        item.estado_supervisor = payload.validated_data["decision"]
        item.supervisor_resuelto_por = request.user.id
        item.fecha_resolucion_supervisor = timezone.now()
        item.observacion_supervisor = payload.validated_data.get("observation")
        from vacaciones.services import is_vacation
        vacation = is_vacation(item.tipo_licencia.nombre)
        label = 'Vacaciones' if vacation else 'Licencia'
        if item.estado_supervisor == "Rechazada":
            item.estado, item.fecha_resolucion = "Rechazada", timezone.now()
            _notify(resolution_recipients(item.empleado_id), f"{label}: solicitud rechazada por supervisión", f"La solicitud de {item.empleado.nombre_apellido} fue rechazada por supervisión.", item.id, "license_supervisor_result")
        else:
            _notify(users_with_roles(Usuario.objects.filter(activo=True).exclude(empleado_id=item.empleado_id), "recursos_humanos"), "Vacaciones aprobadas por supervisión" if vacation else "Licencia aprobada por supervisión", f"{item.empleado.nombre_apellido} tiene una solicitud pendiente de revisión por RRHH.", item.id, "license_hr")
            _notify(Usuario.objects.filter(empleado_id=item.empleado_id,activo=True), f"Actualización de {label.lower()}", "Tu supervisor aprobó la solicitud. Ahora será revisada por RRHH.", item.id, "license_supervisor_result")
        item.save()
        record(request,"licencias","resolver_supervisor",item.pk)
        if vacation:
            from tramites.vacations import capture
            capture(item)
    return Response(SolicitudLicenciaSerializer(item,context={"request":request}).data)


@api_view(["POST"])
def resolver_rrhh(request, leave_id):
    if not has_role(request.user, *MANAGEMENT_ROLES):
        return Response({"detail": "permission_denied"}, status=status.HTTP_403_FORBIDDEN)
    payload = ResolucionLicenciaSerializer(data=request.data)
    payload.is_valid(raise_exception=True)
    item = SolicitudLicencia.objects.select_related("empleado", "tipo_licencia").filter(pk=leave_id).first()
    if not item:
        return Response({"detail": "license_not_found"}, status=status.HTTP_404_NOT_FOUND)
    from vacaciones.services import is_vacation
    if is_vacation(item.tipo_licencia.nombre):
        from vacaciones.views import resolve_vacation
        return resolve_vacation(request,leave_id)
    get_object_or_404(operational(SolicitudLicencia.objects.all(),request),pk=leave_id)
    if item.empleado_id == request.user.empleado_id:
        return Response({"detail":"No podés resolver tu propia licencia."},status=403)
    with transaction.atomic():
        item = get_object_or_404(SolicitudLicencia.objects.select_for_update(),pk=leave_id)
        if item.estado != "Pendiente" or item.estado_supervisor != "Aprobada":
            return Response({"detail": "Primero debe aprobar la solicitud su supervisor."}, status=409)
        item.estado = payload.validated_data["decision"]
        item.observacion_rrhh = payload.validated_data.get("observation")
        item.aprobado_por, item.fecha_resolucion = request.user.id, timezone.now()
        item.save()
        _notify(resolution_recipients(item.empleado_id), f"Licencia {item.estado.lower()}", f"La solicitud de {item.empleado.nombre_apellido} fue {item.estado.lower()} por RRHH.", item.id, "license")
        record(request,"licencias","resolver_rrhh",item.pk)
    return Response(SolicitudLicenciaSerializer(item,context={"request":request}).data)


@api_view(["GET"])
def adjunto(request, leave_id):
    item = SolicitudLicencia.objects.filter(pk=leave_id).first()
    allowed = item and (has_role(request.user, *MANAGEMENT_ROLES) or request.user.empleado_id == item.empleado_id or item.empleado_id in _supervised_employee_ids(request.user))
    if not allowed or not item.archivo_adjunto:
        return Response({"detail": "attachment_not_found"}, status=status.HTTP_404_NOT_FOUND)
    from core.storage import resolve
    target = resolve(item.archivo_adjunto, ("licencias", "licenses"))
    return FileResponse(target.open("rb"), as_attachment=True, filename=target.name)
