from django.db.models import Q, Count, Sum, Case, When, Value, CharField
from django.db.models.functions import Cast, Concat
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from core.audit import record
from core.company_scope import scoped_employees
from perfil.models import Sector
from usuarios.permissions import GestionPersonas
from .models import Ausencia, TipoAusencia
from .serializers import FiltrosAusencia, CargarAusencia, absence_view
from .services import absence_records, require_create, manual_ready, require_ready


@api_view(["GET", "POST"])
@permission_classes([GestionPersonas])
def listar(request):
    if request.method == 'POST':
        return cargar(request)
    serializer = FiltrosAusencia(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    filters = serializer.validated_data
    items = Ausencia.objects.select_related("tipo").filter(
        fecha_inicio__lte=filters["date_to"], fecha_fin__gte=filters["date_from"])
    items = absence_records(items, request)
    if query := filters["q"]:
        items = items.filter(Q(nombre_origen__icontains=query) | Q(legajo_origen__icontains=query)
            | Q(empleado2__nombre_completo__icontains=query) | Q(empleado2__nombre__icontains=query)
            | Q(empleado2__apellido__icontains=query) | Q(empleado2__numero_legajo__icontains=query))
    if "type_code" in filters:
        items = items.filter(tipo_id=filters["type_code"])
    if filters.get("plant"):
        items = items.filter(planta_origen=filters["plant"])
    identity = Case(When(empleado_id__isnull=False, then=Concat(Value('empleado:'), Cast('empleado_id', CharField()))),
                    default=Concat(Value('legajo:'), 'legajo_origen'), output_field=CharField()) if manual_ready() else 'legajo_origen'
    totals = items.aggregate(records=Count("pk"), people=Count(identity, distinct=True), days=Sum("dias_calendario"))
    start = (filters["page"] - 1) * filters["page_size"]
    page = items.order_by("-fecha_inicio", "-id")[start:start + filters["page_size"]]
    return Response({"items": [absence_view(item) for item in page],
        "total_records": totals["records"], "total_people": totals["people"], "total_days": totals["days"] or 0,
        "page": filters["page"], "page_size": filters["page_size"],
        "can_create": can_create(request.user) and manual_ready()})


def can_create(user):
    try:
        require_create(user)
    except PermissionDenied:
        return False
    return True


def cargar(request):
    require_create(request.user)
    require_ready()
    serializer = CargarAusencia(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    employee = get_object_or_404(scoped_employees(request), pk=data['employee_id'])
    kind = get_object_or_404(TipoAusencia, pk=data['type_code'])
    reference = f'usuario:{request.user.pk}:{data["reference"]}'
    with transaction.atomic():
        # Serializa la carga de esta ficha y evita duplicar un reintento/doble clic.
        employee = scoped_employees(request).select_for_update().get(pk=employee.pk)
        previous = Ausencia.objects.filter(origen='MANUAL_RRHH', referencia_origen=reference).first()
        if previous:
            if (previous.empleado_id, previous.tipo_id, previous.fecha_inicio, previous.dias_calendario) != (
                employee.pk, kind.pk, data['date_from'], data['days']
            ):
                raise ValidationError({'reference': 'Este envío ya fue utilizado para otra carga.'})
            return Response(absence_view(previous))
        sector = Sector.objects.filter(pk=employee.sector_id).values_list('nombre', flat=True).first() if employee.sector_id else None
        item = Ausencia.objects.create(
            empleado=employee, empleado2_id=None, tipo=kind,
            fecha_inicio=data['date_from'], fecha_fin=data['date_to'], dias_calendario=data['days'],
            legajo_origen=employee.legajo or '', nombre_origen=employee.nombre_apellido,
            area_origen=sector or employee.sector or employee.area, planta_origen=employee.plaza,
            tipo_descripcion_origen=kind.descripcion, origen='MANUAL_RRHH', referencia_origen=reference,
        )
        record(request, 'ausentismo', 'crear', item.pk, 201)
    return Response(absence_view(item), status=201)


@api_view(['GET'])
@permission_classes([GestionPersonas])
def empleados(request):
    require_create(request.user)
    require_ready()
    rows = scoped_employees(request).order_by('nombre_apellido', 'pk')
    return Response([{'id': row.pk, 'display_name': row.nombre_apellido,
                      'employee_number': row.legajo, 'state': row.estado}
                     for row in rows])


@api_view(["GET"])
@permission_classes([GestionPersonas])
def tipos(request):
    return Response([{"code": item.codigo, "category": item.categoria, "description": item.descripcion,
        "productivity_impact": item.impacto_productividad} for item in TipoAusencia.objects.order_by("descripcion")])
