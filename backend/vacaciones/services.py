"""Saldo operativo y alcance de vacaciones; sin reasignar identidades."""
from decimal import Decimal
from collections import defaultdict
import unicodedata
from django.db import connection, transaction
from django.db.models import Q, Sum

from empleados.models import Empleado
from licencias.models import SolicitudLicencia, TipoLicencia
from usuarios.models import Usuario
from .models import MovimientoVacaciones, SaldoVacaciones


def is_vacation(name):
    normalized = ''.join(c for c in unicodedata.normalize('NFKD', name) if not unicodedata.combining(c)).casefold()
    return 'vacacion' in normalized


@transaction.atomic
def request_type():
    """Referencia técnica del esquema compartido, no una habilitación de RRHH."""
    def existing():
        # Conservar los IDs históricos y no activar ni alterar el catálogo.
        return next((kind for kind in TipoLicencia.objects.order_by('-activo', 'pk')
                     if is_vacation(kind.nombre)), None)

    kind = existing()
    if kind is not None:
        return kind
    if connection.vendor == 'postgresql':
        # El nombre legacy no es único. Serializar la primera creación entre
        # distintos empleados/procesos y liberar el bloqueo al cerrar la transacción.
        with connection.cursor() as cursor:
            cursor.execute('SELECT pg_advisory_xact_lock(%s, %s)', [1413565507, 1])
    kind = existing()
    if kind is not None:
        return kind
    return TipoLicencia.objects.create(
        nombre='Vacaciones', tipo_dias='corridos', requiere_adjunto=False, activo=True,
    )


def vacation_requests():
    type_ids=[pk for pk,name in TipoLicencia.objects.values_list('pk','nombre') if is_vacation(name)]
    return SolicitudLicencia.objects.filter(tipo_licencia_id__in=type_ids)


def source_for(employee_id, user=None):
    if user and user.empleado_id == employee_id and user.empleado2_id:
        return Empleado.objects.filter(pk=user.empleado2_id).first()
    ids = set(Usuario.objects.filter(empleado_id=employee_id, empleado2_id__isnull=False).values_list('empleado2_id', flat=True))
    return Empleado.objects.filter(pk=next(iter(ids))).first() if len(ids) == 1 else None


def _summary(employee, source, year, balance, requests, historical_days, posted):
    # Importacion diferida para conservar las funciones de escala existentes.
    from .views import entitled_days, seniority_months
    start = employee.fecha_ingreso if employee else source.fecha_ingreso if source else None
    months = balance.antiguedad_meses if balance else seniority_months(start, year)
    entitlement = balance.dias_correspondientes if balance else entitled_days(months)
    approved = [item for item in requests if item.estado == 'Aprobada']
    used = sum((item.cantidad_dias or Decimal(0) for item in approved), Decimal(0))
    used += historical_days
    reserved = sum((item.cantidad_dias or Decimal(0) for item in requests if item.estado == 'Pendiente'), Decimal(0))
    # Los movimientos ya asentados en el saldo no se descuentan dos veces.
    unposted = sum((item.cantidad_dias or Decimal(0) for item in approved if item.pk not in posted), Decimal(0))
    current = max(Decimal(0), (balance.saldo_disponible if balance else entitlement or Decimal(0)) - unposted)
    return {'year':year, 'employee_name':employee.nombre_apellido if employee else source.display_name,
            'employee_number':employee.legajo if employee else source.numero_legajo,
            'start_date':start, 'seniority_months':months, 'entitled_days':entitlement,
            'used_days':used, 'reserved_days':reserved, 'current_balance':current,
            'available_to_request':max(Decimal(0), current-reserved), 'source':balance.origen if balance else 'CALCULO'}


def summary(employee, source, year):
    balance = SaldoVacaciones.objects.filter(empleado_id=source.pk, periodo=year).first() if source else None
    requests = list(vacation_requests().filter(empleado_id=employee.pk, fecha_desde__year=year)) if employee else []
    approved = [item.pk for item in requests if item.estado == 'Aprobada']
    historical = Decimal(0)
    posted = set()
    if source:
        historical = MovimientoVacaciones.objects.filter(empleado_id=source.pk,
            fecha_desde__year=year, tipo__in=['GOCE', 'HISTORICO_IMPORTADO']).exclude(
            licencia_id__in=approved).aggregate(total=Sum('dias'))['total'] or Decimal(0)
        posted = set(MovimientoVacaciones.objects.filter(empleado_id=source.pk,
            licencia_id__in=approved).values_list('licencia_id', flat=True))
    return _summary(employee, source, year, balance, requests, historical, posted)


def summaries(employees, year):
    """Mismo cálculo que la pantalla, en lote y sólo con vínculos explícitos."""
    employees = list(employees)
    ids = [employee.pk for employee in employees]
    links = defaultdict(set)
    for employee_id, source_id in Usuario.objects.filter(empleado_id__in=ids,
            empleado2_id__isnull=False).values_list('empleado_id', 'empleado2_id'):
        links[employee_id].add(source_id)
    unique = {pk: next(iter(values)) for pk, values in links.items() if len(values) == 1}
    sources = Empleado.objects.only('id', 'fecha_ingreso', 'nombre_completo', 'nombre', 'apellido',
        'numero_legajo').in_bulk(set(unique.values()))
    balances = {}
    for balance in SaldoVacaciones.objects.filter(empleado_id__in=sources, periodo=year).order_by('pk'):
        balances.setdefault(balance.empleado_id, balance)
    requests = defaultdict(list)
    approved = set()
    for item in vacation_requests().filter(empleado_id__in=ids, fecha_desde__year=year):
        requests[item.empleado_id].append(item)
        if item.estado == 'Aprobada':
            approved.add(item.pk)
    movements = defaultdict(list)
    for movement in MovimientoVacaciones.objects.filter(empleado_id__in=sources).filter(
            Q(fecha_desde__year=year, tipo__in=['GOCE', 'HISTORICO_IMPORTADO']) |
            Q(licencia_id__in=approved)):
        movements[movement.empleado_id].append(movement)
    result = {}
    for employee in employees:
        source = sources.get(unique.get(employee.pk))
        items = requests[employee.pk]
        accepted = {item.pk for item in items if item.estado == 'Aprobada'}
        rows = movements[source.pk] if source else []
        historical = sum((row.dias for row in rows if row.fecha_desde and row.fecha_desde.year == year
            and row.tipo in {'GOCE', 'HISTORICO_IMPORTADO'} and row.licencia_id not in accepted), Decimal(0))
        posted = {row.licencia_id for row in rows if row.licencia_id in accepted}
        result[employee.pk] = _summary(employee, source, year,
            balances.get(source.pk) if source else None, items, historical, posted)
    return result
