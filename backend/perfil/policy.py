"""La autogestión sólo completa vacíos; una corrección requiere revisión de RRHH."""
from rest_framework.exceptions import PermissionDenied, ValidationError
from .columns import EDITABLE_EXTRA
from .notifications import LABELS
from .serializers import PerfilSerializer

CORRECTABLE = set(LABELS) - {'supervisor_id'}


def empty(value):
    return value is None or (isinstance(value, str) and not value.strip())


def equivalent(left, right):
    if empty(left) and empty(right):
        return True
    left = left.isoformat() if hasattr(left, 'isoformat') else left
    right = right.isoformat() if hasattr(right, 'isoformat') else right
    return left == right


def ensure_fill_only(before, data):
    locked = [key for key in CORRECTABLE if key in data and not empty(before.get(key))
              and not equivalent(before[key], data[key])]
    for key, value in data.get('employee_data', {}).items():
        old = before['employee_data'].get(key)
        if not empty(old) and not equivalent(old, value):
            locked.append(f'employee_data.{key}')
    if locked:
        raise PermissionDenied({'detail': 'Los datos ya cargados son de solo lectura. Solicitá autorización de cambio a RRHH.',
                                'fields': sorted(locked)})


def correction_data(before, field, value):
    if field.startswith('employee_data.'):
        column = field.removeprefix('employee_data.')
        if column not in EDITABLE_EXTRA:
            raise ValidationError({'field': 'Este dato sólo puede gestionarlo RRHH desde su módulo correspondiente.'})
        current = before['employee_data'].get(column)
        payload = {'employee_data': {column: value}}
    elif field in CORRECTABLE:
        current = before.get(field)
        payload = {field: value}
    else:
        raise ValidationError({'field': 'Dato no habilitado para solicitudes de corrección.'})
    if empty(current):
        raise ValidationError({'field': 'Este dato está vacío: completalo desde el formulario de tu perfil.'})
    serializer = PerfilSerializer(data=payload, partial=True)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data
