"""Cupos del catálogo y reservas personales; no modifica saldos ni inventa cupos."""
from datetime import date, timedelta
from decimal import Decimal
import unicodedata

from rest_framework.exceptions import ValidationError
from noticias.models import Feriado
from .models import SolicitudLicencia


def day_basis(kind):
    value = ''.join(c for c in unicodedata.normalize('NFD', kind.tipo_dias or '') if not unicodedata.combining(c)).strip().lower()
    if value in {'habil', 'habiles', 'dias habiles'}:
        return 'working'
    if value in {'corrido', 'corridos', 'dias corridos', 'naturales'}:
        return 'calendar'
    return None


def counted_days(kind, start, end):
    basis = day_basis(kind)
    if basis != 'working':
        return (end - start).days + 1
    holidays = set(Feriado.objects.filter(fecha__range=(start, end)).values_list('fecha', flat=True))
    return sum(1 for n in range((end - start).days + 1)
               if (current := start + timedelta(days=n)).weekday() < 5 and current not in holidays)


def year_amount(kind, start, end, amount, year):
    first, last = max(start, date(year, 1, 1)), min(end, date(year, 12, 31))
    if last < first:
        return Decimal(0)
    total = counted_days(kind, start, end)
    portion = counted_days(kind, first, last)
    return Decimal(amount if amount is not None else total) * Decimal(portion) / Decimal(total or 1)


def balance(kind, employee_id, year):
    used = pending = Decimal(0)
    if employee_id:
        rows = SolicitudLicencia.objects.filter(empleado_id=employee_id, tipo_licencia_id=kind.pk,
            fecha_desde__lte=date(year, 12, 31), fecha_hasta__gte=date(year, 1, 1),
            estado__in=['Aprobada', 'Pendiente']).exclude(estado_supervisor='Rechazada')
        for row in rows:
            amount = year_amount(kind, row.fecha_desde, row.fecha_hasta, row.cantidad_dias, year)
            if row.estado == 'Aprobada':
                used += amount
            else:
                pending += amount
    available = max(Decimal(0), Decimal(kind.saldo_anual) - used - pending) if kind.saldo_anual is not None and employee_id else None
    return {'year': year, 'used_days': used.quantize(Decimal('.01')),
            'pending_days': pending.quantize(Decimal('.01')),
            'available_days': available.quantize(Decimal('.01')) if available is not None else None}


def validate_request(kind, employee_id, data):
    start, end, days = data['date_from'], data['date_to'], data['days']
    if (end - start).days > 365:
        raise ValidationError({'detail': 'La solicitud no puede abarcar más de 366 días.'})
    if day_basis(kind) and days != counted_days(kind, start, end):
        raise ValidationError({'detail': 'La cantidad de días no coincide con las fechas y el tipo de días configurado para esta licencia.'})
    if kind.dias_por_solicitud is not None and days > kind.dias_por_solicitud:
        raise ValidationError({'detail': f'Esta licencia permite hasta {kind.dias_por_solicitud} días por solicitud.'})
    if kind.saldo_anual is not None:
        for year in range(start.year, end.year + 1):
            available = balance(kind, employee_id, year)['available_days']
            if available is not None and year_amount(kind, start, end, days, year) > available:
                raise ValidationError({'detail': f'El saldo disponible para {year} es de {available} días; incluye las solicitudes pendientes.'})
