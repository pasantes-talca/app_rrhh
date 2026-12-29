import hashlib
import json
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view
from core.audit import record
from core.access import require
from core.company_scope import operational
from licencias.models import SolicitudLicencia
from licencias.supervision import supervised_employee_ids
from usuarios.roles import has_role
from vacaciones.services import vacation_requests
from .models import ConstanciaVacaciones
from .services import ensure_ready, plain
from .pdf import pdf_bytes, response


def capture(row, *, calculation=None, registration=None):
    ensure_ready()
    # Conservar el cálculo archivado al pasar por supervisor/RRHH. Nunca volver
    # a aplicar feriados ni extender nuevamente una solicitud ya guardada.
    previous = ConstanciaVacaciones.objects.filter(licencia_id=row.pk).order_by('-pk').values_list('datos', flat=True).first() or {}
    data = plain({'employee': row.empleado.nombre_apellido, 'legajo': row.empleado.legajo,
        'request_id': row.pk, 'from': row.fecha_desde, 'to': row.fecha_hasta, 'days': row.cantidad_dias,
        'state': row.estado, 'supervisor_state': row.estado_supervisor, 'created': row.creado_en,
        'resolved': row.fecha_resolucion, 'reviewer_id': row.aprobado_por, 'observation': row.observacion_rrhh,
        'supervisor_id': row.supervisor_resuelto_por})
    for key, value in [('calculation', calculation), ('registration', registration)]:
        if value is not None or key in previous:
            data[key] = plain(value if value is not None else previous[key])
    digest = hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    return ConstanciaVacaciones.objects.get_or_create(licencia_id=row.pk, version_hash=digest, defaults={'datos': data})[0]


@api_view(['POST'])
def certificate(request, pk):
    ensure_ready()
    require(request.user, 'vacaciones')
    rows = vacation_requests()
    if has_role(request.user, 'administrador', 'recursos_humanos', 'gerencia'):
        from django.db.models import Q
        authorized = operational(rows, request).values('pk')
        rows = rows.filter(Q(pk__in=authorized) | Q(empleado_id=request.user.empleado_id))
    else:
        from django.db.models import Q
        rows = rows.filter(Q(empleado_id=request.user.empleado_id) | Q(empleado_id__in=supervised_employee_ids(request.user)))
    with transaction.atomic():
        row = get_object_or_404(rows.select_for_update(), pk=pk)
        snapshot = ConstanciaVacaciones.objects.filter(licencia_id=pk).order_by('-pk').first()
        if snapshot is None:
            snapshot = capture(row)
        record(request, 'vacaciones', 'constancia_descargada', snapshot.pk)
    data = snapshot.datos
    fields = [('Empleado', data['employee']), ('Legajo', data['legajo']), ('Solicitud', data['request_id']),
        ('Desde', data['from']), ('Hasta (último día de vacaciones)', data['to']), ('Días de saldo', data['days']),
        ('Estado', data['state']), ('Revisión del supervisor', data['supervisor_state']),
        ('Creación', data['created']), ('Resolución', data['resolved']), ('Responsable de resolución (ID)', data['reviewer_id']),
        ('Observación', data['observation'])]
    if calculation := data.get('calculation'):
        fields += [('Hasta ingresado', calculation['requested_date_to']), ('Regreso', calculation['return_date']),
                   ('Feriados inamovibles adicionados', calculation['holiday_days']),
                   ('Detalle de feriados', '; '.join(f"{h['date']}: {h['name']}" for h in calculation['holidays'])),
                   ('Período del saldo', calculation['balance_year'])]
    if data.get('registration', {}).get('mode') == 'manual':
        fields += [('Origen', 'Registro manual de RRHH; no requiere aprobación de supervisor')]
    notes = ['Solo el estado Aprobada acredita una autorización registrada en el portal. Una solicitud pendiente o rechazada no autoriza el goce de vacaciones.',
             'Copia del registro archivado. No constituye firma digital certificada.', 'Referencia de integridad: ' + snapshot.version_hash]
    return response(pdf_bytes('Constancia de vacaciones', fields, notes), f'vacaciones-{pk}.pdf')
