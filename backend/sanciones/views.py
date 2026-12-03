from usuarios.roles import has_role
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response
from core.access import require
from core.audit import record
from core.company_scope import operational
from licencias.models import EmpleadoLegacy
from .models import Sancion
from .serializers import SanctionSerializer
from .services import file_path, notify_employee, save_file, view

MANAGEMENT = {"administrador", "recursos_humanos"}


def save(request, item_id=None):
    require(request.user, "sanciones", "editar" if item_id else "crear", MANAGEMENT)
    serializer = SanctionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    # El formulario original solo permite seleccionar empleados activos.
    employee = get_object_or_404(EmpleadoLegacy, pk=data["employee_id"], estado="Activo")
    new_file = None
    try:
        with transaction.atomic():
            item = get_object_or_404(Sancion.objects.select_for_update(), pk=item_id) if item_id else Sancion(creado_por=request.user.pk, creado_en=timezone.now())
            previous = item.estado
            item.empleado = employee
            item.tipo, item.fecha, item.motivo, item.estado = data["kind"], data["sanction_date"], data["reason"], data["state"]
            item.descripcion, item.observaciones = data.get("description"), data.get("observations")
            item.fecha_desde, item.fecha_hasta, item.cantidad_dias = (data.get("date_from"), data.get("date_to"), data.get("days")) if item.tipo == "Suspensión" else (None, None, None)
            if data.get("attachment"):
                item.nombre_archivo, new_file = save_file(data["attachment"])
                item.ruta_archivo = new_file.name  # Legible también por Flask.
            if item.estado == "Notificada" and previous != "Notificada":
                item.notificado_en = timezone.now()
            item.actualizado_en = timezone.now() if item_id else None
            item.save()
            if item.estado == "Notificada":
                notify_employee(item)
            record(request, "sanciones", "editar" if item_id else "crear", item.pk, 200 if item_id else 201)
    except Exception:
        if new_file:
            new_file.unlink(missing_ok=True)
        raise
    # Los adjuntos anteriores se conservan para reversión.
    return Response(view(item), status=200 if item_id else 201)


@api_view(["GET", "POST"])
def listar(request):
    if request.method == "POST":
        return save(request)
    require(request.user, "sanciones", roles=MANAGEMENT)
    base = operational(Sancion.objects.all(), request)
    rows = base.select_related("empleado")
    query = request.query_params.get("q", "").strip()
    if query:
        rows = rows.filter(Q(empleado__nombre_apellido__icontains=query) | Q(empleado__legajo__icontains=query) | Q(empleado__dni__icontains=query) | Q(motivo__icontains=query))
    for key, field in (("kind", "tipo"), ("state", "estado")):
        if request.query_params.get(key):
            rows = rows.filter(**{field: request.query_params[key]})
    return Response({"total": base.count(), "drafts": base.filter(estado="Borrador").count(),
        "notified": base.filter(estado="Notificada").count(), "suspensions": base.filter(tipo="Suspensión").count(),
        "items": [view(row) for row in rows.order_by("-fecha", "-creado_en")]})


@api_view(["PUT"])
def editar(request, item_id):
    return save(request, item_id)


@api_view(["GET"])
def empleados(request):
    require(request.user, "sanciones", roles=MANAGEMENT)
    return Response([{"id": row.pk, "display_name": row.nombre_apellido, "employee_number": row.legajo}
        for row in operational(EmpleadoLegacy.objects.filter(estado="Activo"), request, "pk").order_by("nombre_apellido")])


@api_view(["GET"])
def activas(request):
    require(request.user, "sanciones")
    rows = Sancion.objects.select_related("empleado").filter(estado="Notificada").filter(Q(fecha_hasta__isnull=True) | Q(fecha_hasta__gte=timezone.localdate()))
    internal = has_role(request.user, *MANAGEMENT)
    if not internal:
        rows = rows.filter(empleado_id=request.user.empleado_id) if request.user.empleado_id else rows.none()
    else:
        rows = operational(rows, request)
    return Response([view(row, internal) for row in rows.order_by("fecha_hasta", "-notificado_en")])


@api_view(["GET"])
def archivo(request, item_id):
    require(request.user, "sanciones", "exportar", MANAGEMENT)
    item = get_object_or_404(Sancion.objects.exclude(ruta_archivo__isnull=True), pk=item_id)
    response = FileResponse(file_path(item.ruta_archivo).open("rb"), as_attachment=True, filename=item.nombre_archivo)
    response["Cache-Control"] = "no-store"
    return response
