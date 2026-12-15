"""Cantidades registradas; no inventar liquidaciones regionales sin fórmula de RRHH."""
from collections import defaultdict
from decimal import Decimal
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response
from core.access import require
from core.validation import query_int
from core.company_scope import operational, REGION_PLAZAS
from horas_extra.models import HoraExtra
from perfil.models import Sector


@api_view(["GET"])
def overview(request):
    require(request.user, "indicadores", "consultar", {"administrador", "recursos_humanos", "gerencia"})
    year = query_int(request, "year", timezone.localdate().year, 2000, 2200)
    month = query_int(request, "month", timezone.localdate().month, 0, 12)
    rows = HoraExtra.objects.select_related("empleado").filter(fecha__year=year).exclude(estado="Rechazado")
    if month:
        rows = rows.filter(fecha__month=month)
    rows = operational(rows, request)
    sectors = dict(Sector.objects.values_list("pk", "nombre"))
    by_sector, by_region = defaultdict(Decimal), defaultdict(Decimal)
    people, total, count = set(), Decimal(0), 0
    for row in rows:
        hours = row.cantidad_horas or Decimal(0)
        if hours <= 0:
            continue
        plaza = (row.empleado.plaza or "").strip().casefold()
        region = next((key for key, places in REGION_PLAZAS.items() if plaza in {name.casefold() for name in places}), "sin_region")
        by_region[region] += hours
        by_sector[sectors.get(row.empleado.sector_id, "Sin sector")] += hours
        people.add(row.empleado_id)
        total += hours
        count += 1
    return Response({"year": year, "month": month, "hours": total, "employees": len(people), "records": count,
                     "by_region": dict(by_region), "by_sector": dict(by_sector), "amount": None,
                     "notice": "Cantidades registradas, incluidas pendientes; no equivalen a horas pagadas. Importe pendiente de validar fórmulas y tarifas regionales con RRHH."})
