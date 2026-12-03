from django.db.models import Q, Count, Sum
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from usuarios.permissions import GestionPersonas
from core.company_scope import source_records
from .models import Ausencia, TipoAusencia
from .serializers import FiltrosAusencia, absence_view


@api_view(["GET"])
@permission_classes([GestionPersonas])
def listar(request):
    serializer = FiltrosAusencia(data=request.query_params)
    serializer.is_valid(raise_exception=True)
    filters = serializer.validated_data
    items = Ausencia.objects.select_related("tipo").filter(
        fecha_inicio__lte=filters["date_to"], fecha_fin__gte=filters["date_from"])
    items = source_records(items, request)
    if query := filters["q"]:
        items = items.filter(Q(nombre_origen__icontains=query) | Q(legajo_origen__icontains=query)
            | Q(empleado2__nombre_completo__icontains=query) | Q(empleado2__nombre__icontains=query)
            | Q(empleado2__apellido__icontains=query) | Q(empleado2__numero_legajo__icontains=query))
    if "type_code" in filters:
        items = items.filter(tipo_id=filters["type_code"])
    if filters.get("plant"):
        items = items.filter(planta_origen=filters["plant"])
    totals = items.aggregate(records=Count("pk"), people=Count("legajo_origen", distinct=True), days=Sum("dias_calendario"))
    start = (filters["page"] - 1) * filters["page_size"]
    page = items.order_by("-fecha_inicio", "-id")[start:start + filters["page_size"]]
    return Response({"items": [absence_view(item) for item in page],
        "total_records": totals["records"], "total_people": totals["people"], "total_days": totals["days"] or 0,
        "page": filters["page"], "page_size": filters["page_size"]})


@api_view(["GET"])
@permission_classes([GestionPersonas])
def tipos(request):
    return Response([{"code": item.codigo, "category": item.categoria, "description": item.descripcion,
        "productivity_impact": item.impacto_productividad} for item in TipoAusencia.objects.order_by("descripcion")])
