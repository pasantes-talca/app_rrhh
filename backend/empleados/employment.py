"""Movimientos laborales explícitos en auditoría existente, sin alterar el ingreso original."""
import json
from datetime import date
from django.utils import timezone
from administracion.models import Auditoria

EVENT_ACTION = 'movimiento_laboral'
INACTIVE_STATES = ('Inactivo', 'Baja', 'Dado de baja')


def employment_state(value):
    return 'Inactivo' if (value or '').strip().casefold() in {item.casefold() for item in INACTIVE_STATES} else value


def employment_history(employee_id):
    rows = Auditoria.objects.filter(modulo='empleados', accion=EVENT_ACTION,
        detalle__contains=f'"record_id": {employee_id},').order_by('creado_en', 'pk')
    result = []
    for row in rows:
        try:
            data = json.loads(row.detalle)
            if data.get('record_id') != employee_id or data.get('version') != 1:
                continue
            for key in ['fecha', 'ingreso_original', 'ingreso_periodo', 'egreso_anterior']:
                if data.get(key):
                    date.fromisoformat(data[key])
            if data.get('movimiento') not in {'egreso', 'reingreso', 'correccion_egreso'}:
                continue
            result.append({key: data.get(key) for key in ['movimiento', 'fecha', 'ingreso_original', 'ingreso_periodo', 'egreso_anterior']})
        except (ValueError, TypeError, AttributeError):
            continue
    return result


def employment_metadata(employee):
    history = employment_history(employee.pk)
    reentry = next((item['fecha'] for item in reversed(history) if item['movimiento'] == 'reingreso'), None)
    return {'historial_laboral': history, 'fecha_reingreso': reentry}


def record_movement(request, employee, movement, effective_date, period_start, previous_exit):
    # Sólo fechas laborales aprobadas; nunca copiar formularios o datos bancarios.
    detail = {'record_id': employee.pk, 'version': 1, 'movimiento': movement,
              'fecha': effective_date.isoformat(),
              'ingreso_original': employee.fecha_ingreso.isoformat() if employee.fecha_ingreso else None,
              'ingreso_periodo': period_start.isoformat() if period_start else None,
              'egreso_anterior': previous_exit.isoformat() if previous_exit else None}
    Auditoria.objects.create(usuario_id=request.user.pk, usuario_nombre=request.user.usuario[:100],
        modulo='empleados', accion=EVENT_ACTION, endpoint=request.path[:150], metodo=request.method[:10],
        detalle=json.dumps(detail), ip=(request.META.get('REMOTE_ADDR') or '')[:64],
        estado_http=200, creado_en=timezone.now())
