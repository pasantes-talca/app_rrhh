"""Calendario de solicitudes según el sector de la ficha maestra."""
import unicodedata
from calendar import monthrange
from datetime import date

from perfil.models import Sector
from rest_framework.exceptions import ValidationError


EXEMPT_SECTORS = frozenset({
    'administracion', 'sistemas', 'compras', 'ventas',
    'finanzas', 'contabilidad', 'gerencia',
})
MESSAGE = 'No se pueden solicitar vacaciones que incluyan días de noviembre o diciembre. Sólo los sectores Administración, Sistemas, Compras, Ventas, Finanzas, Contabilidad y Gerencia están exceptuados.'


def blocked_months(employee):
    # No inferir el sector desde el rol, puesto, texto histórico ni desde Trilay.
    name = Sector.objects.filter(pk=employee.sector_id).values_list('nombre', flat=True).first() if employee and employee.sector_id else ''
    normalized = ''.join(c for c in unicodedata.normalize('NFKD', name or '') if not unicodedata.combining(c)).strip().casefold()
    return [] if normalized in EXEMPT_SECTORS else [11, 12]


def validate_dates(employee, start, end):
    months = blocked_months(employee)
    # Inclusive overlap, including a period starting before the closed months.
    if any(start <= date(year, month, monthrange(year, month)[1]) and end >= date(year, month, 1)
           for year in range(start.year, end.year + 1) for month in months):
        raise ValidationError(MESSAGE)
