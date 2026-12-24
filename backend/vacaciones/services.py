"""Saldo operativo y alcance de vacaciones; sin reasignar identidades."""
from decimal import Decimal
import unicodedata
from django.db import connection, transaction
from django.db.models import Sum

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


def summary(employee, source, year):
    # Importacion diferida para conservar las funciones de escala existentes.
    from .views import entitled_days, seniority_months
    balance = SaldoVacaciones.objects.filter(empleado_id=source.pk, periodo=year).first() if source else None
    start = employee.fecha_ingreso if employee else source.fecha_ingreso if source else None
    months = balance.antiguedad_meses if balance else seniority_months(start, year)
    entitlement = balance.dias_correspondientes if balance else entitled_days(months)
    requests = vacation_requests().filter(empleado_id=employee.pk, fecha_desde__year=year) if employee else SolicitudLicencia.objects.none()
    approved = [item for item in requests if item.estado == 'Aprobada']
    used = sum((item.cantidad_dias or Decimal(0) for item in approved), Decimal(0))
    if source:
        # Los gozos históricos importados también cuentan como días usados.
        # No sumar dos veces el movimiento asociado a una solicitud del portal.
        historical = MovimientoVacaciones.objects.filter(empleado_id=source.pk,
            fecha_desde__year=year, tipo__in=['GOCE', 'HISTORICO_IMPORTADO']).exclude(
            licencia_id__in=[item.pk for item in approved])
        used += historical.aggregate(total=Sum('dias'))['total'] or Decimal(0)
    reserved = sum((item.cantidad_dias or Decimal(0) for item in requests if item.estado == 'Pendiente'), Decimal(0))
    # Los movimientos ya asentados en el saldo no se descuentan dos veces.
    posted = set(MovimientoVacaciones.objects.filter(empleado_id=source.pk, licencia_id__in=[item.pk for item in approved]).values_list('licencia_id', flat=True)) if source else set()
    unposted = sum((item.cantidad_dias or Decimal(0) for item in approved if item.pk not in posted), Decimal(0))
    current = max(Decimal(0), (balance.saldo_disponible if balance else entitlement or Decimal(0)) - unposted)
    return {'year':year, 'employee_name':employee.nombre_apellido if employee else source.display_name,
            'employee_number':employee.legajo if employee else source.numero_legajo,
            'start_date':start, 'seniority_months':months, 'entitled_days':entitlement,
            'used_days':used, 'reserved_days':reserved, 'current_balance':current,
            'available_to_request':max(Decimal(0), current-reserved), 'source':balance.origen if balance else 'CALCULO'}
