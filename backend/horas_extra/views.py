from usuarios.roles import has_role
from django.db import transaction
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

MANAGEMENT = {"administrador", "recursos_humanos"}


@api_view(["GET", "POST"])
def listar(request):
    require(request.user, "horas_extra", "consultar" if request.method == "GET" else "crear")
    if request.method == "GET":
        rows = HoraExtra.objects.select_related("empleado", "cargador__rol").order_by("-fecha", "-id")
        if not has_role(request.user, *MANAGEMENT):
            rows = rows.filter(empleado_id=request.user.empleado_id) if request.user.empleado_id else rows.none()
        else:
            rows = operational(rows, request)
        items = [view(row) for row in rows]
        return Response({"items": items, "pending_manual": sum(row["state"] == "Pendiente" and row["manually_loaded_by_employee"] for row in items)})
    if has_role(request.user, *MANAGEMENT):
        raise PermissionDenied("La carga manual corresponde al empleado.")
    if not request.user.empleado_id:
        return Response({"detail": "user_has_no_employee"}, status=409)
    serializer = ManualSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    with transaction.atomic():
        employee = get_object_or_404(EmpleadoLegacy.objects.select_for_update(), pk=request.user.empleado_id)
        if HoraExtra.objects.filter(empleado=employee, cargador=request.user, fecha=data["date"], estado__in=["Pendiente", "Aprobado"]).exists():
            return Response({"detail": "overtime_already_submitted_for_date"}, status=409)
        item = HoraExtra.objects.create(empleado=employee, cargador=request.user, fecha=data["date"], cantidad_horas=data["hours"],
            motivo=data.get("reason"), creado_en=timezone.now())
        notify(users_with_roles(Usuario.objects.filter(activo=True), "recursos_humanos").exclude(pk=request.user.pk),
            "Nueva solicitud de horas extra", f"Solicitud para el {item.fecha:%d/%m/%Y}.", item.pk, "horas_extra_rrhh")
        record(request, "horas_extra", "crear", item.pk, 201)
    return Response(view(item), status=201)


@api_view(["POST"])
def resolver(request, item_id, decision):
    require(request.user, "horas_extra", "editar", MANAGEMENT)
    serializer = DecisionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    with transaction.atomic():
        item = get_object_or_404(HoraExtra.objects.select_for_update(), pk=item_id)
        item.estado = "Aprobado" if decision == "approve" else "Rechazado"
        if decision == "reject":
            item.observaciones = serializer.validated_data.get("observation")
        item.save(update_fields=["estado", "observaciones"])
        notify(Usuario.objects.filter(activo=True, empleado_id=item.empleado_id), "Resolución de horas extra",
            f"Tus horas extra del {item.fecha:%d/%m/%Y}: {item.estado}.", item.pk)
        record(request, "horas_extra", decision, item.pk)
    return Response(view(item))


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
    return Response(result)


@api_view(["GET"])
def exportar(request):
    require(request.user, "horas_extra", "exportar", MANAGEMENT)
    rows = HoraExtra.objects.select_related("empleado", "cargador__rol").exclude(estado="Rechazado").order_by("fecha", "pk")
    rows = operational(rows, request)
    records = [row for row in rows if not row.cargador or row.cargador.rol.nombre != "empleado" or row.estado == "Aprobado"]
    if not records:
        return Response({"detail": "No hay registros para exportar."}, status=404)
    response = FileResponse(export_archive(records), as_attachment=True, filename=f"HorasExtra_{timezone.localdate():%Y%m%d}.zip", content_type="application/zip")
    response["Cache-Control"] = "no-store"
    return response
