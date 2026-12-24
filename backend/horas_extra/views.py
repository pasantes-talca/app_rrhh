from usuarios.roles import has_role
from django.db import transaction
from django.db.models import Q
from django.core import signing
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from core.access import require
from core.audit import record
from core.company_scope import operational
from licencias.models import EmpleadoLegacy
from usuarios.models import Usuario
from usuarios.roles import users_with_roles
from .models import HoraExtra
from .serializers import ClearSerializer, DecisionSerializer, DeleteSerializer, ManualSerializer
from .services import notify, view
from .reports import export_archive, import_report
from .eligibility import require_overtime_access
from .workflow import (HR_PENDING, ready_rows, supervisor_id_for, supervisor_rows,
                       can_review_overtime, can_supervisor_resolve, can_hr_resolve)
from licencias.supervision import supervisor_users, resolution_recipients

MANAGEMENT = {"administrador", "recursos_humanos"}


@api_view(["GET", "POST"])
def listar(request):
    require(request.user, "horas_extra", "consultar" if request.method == "GET" else "crear")
    require_overtime_access(request.user, create=request.method == 'POST')
    if request.method == "GET":
        rows = HoraExtra.objects.select_related("empleado", "cargador__rol").order_by("-fecha", "-id")
        if not has_role(request.user, *MANAGEMENT):
            from .eligibility import is_operator
            condition = Q(empleado_id=request.user.empleado_id) if is_operator(request.user) else Q(pk__in=[])
            if can_review_overtime(request.user):
                condition |= Q(pk__in=supervisor_rows(request.user, rows).values('pk'))
            rows = rows.filter(condition)
        else:
            rows = operational(rows, request)
        items = [view(row, request.user) for row in rows]
        return Response({"items": items, "pending_manual": sum(row['state'] in {'Pendiente',HR_PENDING} and row['manually_loaded_by_employee'] for row in items)})
    if has_role(request.user, *MANAGEMENT):
        raise PermissionDenied("La carga manual corresponde al empleado.")
    if not request.user.empleado_id:
        return Response({"detail": "user_has_no_employee"}, status=409)
    serializer = ManualSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    with transaction.atomic():
        employee = get_object_or_404(EmpleadoLegacy.objects.select_for_update(), pk=request.user.empleado_id)
        if HoraExtra.objects.filter(empleado=employee, fecha=data["date"]).exclude(estado='Rechazado').exists():
            return Response({"detail": "overtime_already_submitted_for_date"}, status=409)
        item = HoraExtra.objects.create(empleado=employee, cargador=request.user, fecha=data["date"], cantidad_horas=data["hours"],
            motivo=data.get("reason"), supervisor_id=supervisor_id_for(employee), sector_id=employee.sector_id, creado_en=timezone.now())
        supervisors = supervisor_users(employee.pk)
        notify(supervisors, 'Nueva solicitud de horas extra para supervisión',
            f'{employee.nombre_apellido} informó {item.cantidad_horas} horas extra del {item.fecha:%d/%m/%Y}.', item.pk, 'horas_extra_supervisor')
        # Shared supervision has several valid reviewers and no single ID.
        if not supervisors.exists():
            notify(users_with_roles(Usuario.objects.filter(activo=True), 'recursos_humanos'),
                'Horas extra: revisar supervisor', 'La solicitud necesita un supervisor vinculado y con acceso activo. No se omite su aprobación.',
                item.pk, 'horas_extra_sin_supervisor')
        record(request, "horas_extra", "crear", item.pk, 201)
    return Response(view(item, request.user), status=201)


@api_view(['POST'])
def resolver_supervisor(request, item_id, decision):
    require(request.user, 'horas_extra', 'editar')
    serializer = DecisionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    with transaction.atomic():
        item = get_object_or_404(HoraExtra.objects.select_for_update(), pk=item_id)
        if not can_supervisor_resolve(item, request.user):
            raise PermissionDenied('Solo el supervisor actual puede resolver esta solicitud pendiente; no se permite aprobar las propias.')
        item.supervisor_id = request.user.empleado_id
        item.estado = HR_PENDING if decision == 'approve' else 'Rechazado'
        item.observaciones = serializer.validated_data.get('observation')
        item.save(update_fields=['supervisor_id', 'estado', 'observaciones'])
        if decision == 'approve':
            notify(users_with_roles(Usuario.objects.filter(activo=True), 'recursos_humanos').exclude(empleado_id=item.empleado_id).exclude(pk=request.user.pk),
                'Horas extra aprobadas por supervisión', f'{item.empleado.nombre_apellido}: {item.cantidad_horas} horas del {item.fecha:%d/%m/%Y}, pendientes de aprobación final de RRHH.', item.pk, 'horas_extra_rrhh')
        notify(resolution_recipients(item.empleado_id), 'Resultado de supervisión de horas extra',
            'El supervisor aprobó las horas y las envió a RRHH.' if decision == 'approve' else 'El supervisor rechazó la solicitud de horas extra.', item.pk, 'horas_extra_resultado')
        record(request, 'horas_extra', 'supervisor_' + decision, item.pk)
    return Response(view(item, request.user))


@api_view(["POST"])
def resolver(request, item_id, decision):
    require(request.user, "horas_extra", "editar", MANAGEMENT)
    serializer = DecisionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    with transaction.atomic():
        item = get_object_or_404(operational(HoraExtra.objects.select_for_update(), request), pk=item_id)
        if item.empleado_id == request.user.empleado_id:
            raise PermissionDenied('No podés resolver tus propias horas extra.')
        if not can_hr_resolve(item, request.user):
            return Response({'detail':'La solicitud no está disponible para RRHH: debe aprobarla primero su supervisor.'}, status=409)
        item.estado = "Aprobado" if decision == "approve" else "Rechazado"
        if decision == "reject":
            item.observaciones = serializer.validated_data.get("observation")
        item.save(update_fields=["estado", "observaciones"])
        notify(resolution_recipients(item.empleado_id), "Resolución de horas extra",
            f"Tus horas extra del {item.fecha:%d/%m/%Y}: {item.estado}.", item.pk)
        record(request, "horas_extra", decision, item.pk)
    return Response(view(item, request.user))


@api_view(["POST"])
def eliminar(request):
    require(request.user, "horas_extra", "anular", MANAGEMENT)
    serializer = DeleteSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    with transaction.atomic():
        operational(HoraExtra.objects.filter(pk__in=serializer.validated_data["ids"]), request).delete()
        record(request, "horas_extra", "anular", None, 204)
    return Response(status=204)


@api_view(["POST"])
def vaciar(request):
    require(request.user, "horas_extra", "anular", MANAGEMENT)
    serializer = ClearSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    with transaction.atomic():
        operational(HoraExtra.objects.all(), request).delete()
        record(request, "horas_extra", "vaciar", None, 204)
    return Response(status=204)


@api_view(["POST"])
def importar(request):
    require(request.user, "horas_extra", "crear", MANAGEMENT)
    upload = request.FILES.get("report")
    if not upload or not upload.name.lower().endswith((".csv", ".xls", ".xlsx", ".html", ".htm")):
        return Response({"detail": "Formato no permitido."}, status=400)
    if upload.size > 20 * 1024 * 1024:
        return Response({"detail": "Archivo demasiado grande."}, status=413)
    try:
        with transaction.atomic():
            result = import_report(upload.read(), upload.name, request.user)
            record(request, "horas_extra", "importar", None)
    except (ValueError, OSError, ImportError, UnicodeError):
        return Response({"detail": "El reporte no tiene el formato esperado."}, status=400)
    ids = result.pop('record_ids', [])
    result['download_url'] = ''
    if ids:
        from .downloads import selection_url
        result['download_url'] = selection_url(request.user.pk, ids)
    return Response(result)


@api_view(["GET"])
def exportar(request):
    require(request.user, "horas_extra", "exportar", MANAGEMENT)
    rows = ready_rows(HoraExtra.objects.select_related("empleado", "cargador__rol")).order_by("fecha", "pk")
    rows = operational(rows, request)
    if request.query_params.get('report'):
        try:
            from .downloads import selection_ids
            ids = selection_ids(request.query_params['report'], request.user.pk)
        except (signing.BadSignature, KeyError, TypeError):
            return Response({'detail':'La descarga de esta importación venció o no corresponde a tu cuenta. Podés volver a exportar las planillas.'}, status=403)
        rows = rows.filter(pk__in=ids)
    from datetime import date
    try:
        start = date.fromisoformat(request.query_params['from']) if request.query_params.get('from') else None
        end = date.fromisoformat(request.query_params['to']) if request.query_params.get('to') else None
        if start and end and start > end:
            raise ValueError()
    except ValueError:
        return Response({'detail':'Revisá el período de las planillas.'}, status=400)
    if start: rows = rows.filter(fecha__gte=start)
    if end: rows = rows.filter(fecha__lte=end)
    source = request.query_params.get('source')
    if source not in {None, 'manual', 'veotime'}:
        return Response({'detail':'Origen de horas extra inválido.'}, status=400)
    if source:
        rows = rows.filter(hora_desde__isnull=source=='manual')
    records = list(rows)
    if not records:
        return Response({"detail": "No hay registros para exportar."}, status=404)
    response = FileResponse(export_archive(records), as_attachment=True, filename=f"HorasExtra_{timezone.localdate():%Y%m%d}.zip", content_type="application/zip")
    response["Cache-Control"] = "no-store"
    return response
