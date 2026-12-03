from datetime import date
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from core.validation import query_int
from usuarios.permissions import TieneRol
from .services import resumen_ausentismo, resumen_tendencia, resumen_vacaciones


class PuedeVerIndicadores(TieneRol):
    roles = {"gerencia", "administrador"}


def _filters(request):
    return (query_int(request, "year", date.today().year, 2000, 2200),
            query_int(request, "month", 0, 0, 12), request.query_params.get("plant", "").strip()[:150])


@api_view(["GET"])
@permission_classes([PuedeVerIndicadores])
def ausentismo(request):
    year, month, plant = _filters(request)
    value = resumen_ausentismo(year, month, plant, request=request)
    return Response({"date_from": value["desde"], "date_to": value["hasta"],
        "active_employees": value["empleados_activos"], "absent_employees": value["empleados_ausentes"],
        "absent_workdays": value["dias_habiles"], "rate": value["tasa"], "unjustified_days": value["injustificadas"],
        "average_per_absent_employee": value["promedio"], "variation": value["variacion"],
        "categories": value["categorias"], "people": value["personas"], "areas": value["areas"],
        "weekdays": value["semana"], "detail": [{"id": row["id"], "employee_number": row["legajo"],
            "employee_name": row["nombre"], "area": row["area"], "plant": row["planta"],
            "type_code": row["type_code"], "category": row["categoria"], "description": row["descripcion"],
            "date_from": row["desde"], "date_to": row["hasta"], "calendar_days": row["calendar_days"]}
            for row in value["detalle"]]})


@api_view(["GET"])
@permission_classes([PuedeVerIndicadores])
def tendencia(request):
    year, _, plant = _filters(request)
    value = resumen_tendencia(year, plant, request=request)
    return Response({"labels": value["labels"], "days": value["dias"], "rates": value["tasas"],
                     "heatmap": value["heatmap"], "weekdays": value["dias_semana"]})


@api_view(["GET"])
@permission_classes([PuedeVerIndicadores])
def vacaciones(request):
    year, month, plant = _filters(request)
    return Response(resumen_vacaciones(year, month, plant, request=request))
