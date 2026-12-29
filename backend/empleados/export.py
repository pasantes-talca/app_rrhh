"""XLSX configurable de la ficha maestra, sin tablas ni archivos persistentes."""
from datetime import date, datetime
from io import BytesIO

from django.http import HttpResponse
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response

from core.access import require
from core.audit import record
from licencias.models import EmpleadoLegacy
from perfil.columns import EXTRA_FIELDS
from perfil.models import Empresa, Sector, Puesto, Jornada
from .employment import employment_state
from .roster import roster_queryset

MAX_EMPLOYEES = 20000
BASE_FIELDS = [
    ('nombre_apellido', 'Nombre y apellido', 'Identificación'), ('legajo', 'Legajo', 'Identificación'),
    ('dni', 'DNI', 'Identificación'), ('cuil', 'CUIL', 'Identificación'),
    ('fecha_nacimiento', 'Fecha de nacimiento', 'Identificación'), ('genero', 'Género', 'Identificación'),
    ('empresa_id', 'Empresa', 'Datos laborales'), ('plaza', 'Plaza', 'Datos laborales'),
    ('sector_id', 'Sector', 'Datos laborales'), ('puesto_id', 'Puesto', 'Datos laborales'),
    ('estado', 'Estado laboral', 'Datos laborales'), ('fecha_ingreso', 'Fecha de ingreso original', 'Datos laborales'),
    ('fecha_egreso', 'Fecha de egreso', 'Datos laborales'),
    ('supervisor_id', 'Supervisor asignado', 'Datos laborales'), ('jornada_id', 'Jornada', 'Datos laborales'),
    ('jornada_horas', 'Horas de jornada', 'Datos laborales'),
    ('correo', 'Correo', 'Contacto y domicilio'), ('telefono', 'Teléfono', 'Contacto y domicilio'),
    ('domicilio', 'Domicilio', 'Contacto y domicilio'), ('provincia', 'Provincia', 'Contacto y domicilio'),
    ('codigo_postal', 'Código postal', 'Contacto y domicilio'),
    ('licencia_conducir', 'Licencia de conducir', 'Identificación'),
]
FIELDS = {key: {'key': key, 'label': label, 'group': group} for key, label, group in BASE_FIELDS}
for field in EXTRA_FIELDS:
    FIELDS.setdefault(field['column'], {'key': field['column'], 'label': field['label'], 'group': field['group']})
DEFAULT_FIELDS = ['nombre_apellido', 'legajo', 'empresa_id', 'plaza', 'sector_id', 'puesto_id', 'estado']


def require_export(user):
    for action in ('consultar', 'exportar'):
        require(user, 'empleados', action, {'administrador', 'recursos_humanos'})


class ExportInput(serializers.Serializer):
    selection = serializers.ChoiceField(choices=['filtered', 'selected'])
    fields = serializers.ListField(child=serializers.ChoiceField(choices=list(FIELDS)), allow_empty=False, max_length=len(FIELDS))
    employee_ids = serializers.ListField(child=serializers.IntegerField(min_value=1, max_value=2147483647), required=False, max_length=MAX_EMPLOYEES)

    def validate(self, data):
        if len(set(data['fields'])) != len(data['fields']):
            raise serializers.ValidationError({'fields': 'No repitas los campos seleccionados.'})
        if data['selection'] == 'selected' and not data.get('employee_ids'):
            raise serializers.ValidationError({'employee_ids': 'Seleccioná al menos un empleado.'})
        if data['selection'] == 'filtered' and data.get('employee_ids'):
            raise serializers.ValidationError({'employee_ids': 'Elegí todos los filtrados o empleados puntuales, no ambas opciones.'})
        return data


@api_view(['GET'])
def export_options(request):
    require_export(request.user)
    return Response({'fields': list(FIELDS.values()), 'defaults': DEFAULT_FIELDS})


def append_row(sheet, values):
    sheet.append([ILLEGAL_CHARACTERS_RE.sub('', value)[:32767] if isinstance(value, str) else value for value in values])
    for cell in sheet[sheet.max_row]:
        if isinstance(cell.value, str):
            cell.data_type = 's'  # Identificadores con ceros iniciales y fórmulas como texto literal.
        elif isinstance(cell.value, datetime):
            cell.number_format = 'dd/mm/yyyy hh:mm'
        elif isinstance(cell.value, date):
            cell.number_format = 'dd/mm/yyyy'


@api_view(['POST'])
def export_excel(request):
    require_export(request.user)
    serializer = ExportInput(data=request.data)
    serializer.is_valid(raise_exception=True)
    options = serializer.validated_data
    rows, _ = roster_queryset(request, **({'search': ''} if options['selection'] == 'selected' else {}))
    if options['selection'] == 'selected':
        ids = set(options['employee_ids'])
        rows = rows.filter(pk__in=ids)
        if set(rows.values_list('pk', flat=True)) != ids:
            raise serializers.ValidationError({'employee_ids': 'Hay empleados que ya no están disponibles dentro de los filtros autorizados. Revisá la selección.'})
    if rows.count() > MAX_EMPLOYEES:
        raise serializers.ValidationError({'detail': f'La descarga admite hasta {MAX_EMPLOYEES} empleados. Acotá los filtros.'})
    if not rows.exists():
        raise serializers.ValidationError({'detail': 'No hay empleados para descargar con esta selección.'})
    fields = options['fields']
    # Consultar únicamente las columnas elegidas; nunca credenciales ni otras tablas personales.
    employees = list(rows.values('pk', *[key for key in fields if key != 'id']))
    catalogs = {}
    for key, model in [('empresa_id', Empresa), ('sector_id', Sector), ('puesto_id', Puesto), ('jornada_id', Jornada), ('supervisor_id', EmpleadoLegacy)]:
        if key in fields:
            name = 'nombre_apellido' if key == 'supervisor_id' else 'nombre'
            catalogs[key] = dict(model.objects.filter(pk__in={row[key] for row in employees if row[key] is not None}).values_list('pk', name))
    workbook = Workbook()
    workbook.properties.creator = 'Talca Capital Humano'
    workbook.properties.title = 'Nómina de empleados'
    sheet = workbook.active
    sheet.title = 'Nómina'
    append_row(sheet, [FIELDS[key]['label'] for key in fields])
    for employee in employees:
        values = []
        for key in fields:
            value = employee['pk'] if key == 'id' else employee[key]
            if key in catalogs:
                value = catalogs[key].get(value)
            elif key == 'estado':
                value = employment_state(value)
            elif isinstance(value, datetime) and timezone.is_aware(value):
                value = timezone.localtime(value).replace(tzinfo=None)
            values.append(value)
        append_row(sheet, values)
    sheet.freeze_panes = 'A2'
    sheet.auto_filter.ref = sheet.dimensions
    for cell in sheet[1]:
        cell.fill = PatternFill('solid', fgColor='C91821')
        cell.font = Font(color='FFFFFF', bold=True)
        cell.alignment = Alignment(wrap_text=True, vertical='center')
    for column in sheet.columns:
        sheet.column_dimensions[get_column_letter(column[0].column)].width = min(50, max(16, max(len(str(cell.value or '')) for cell in column) + 2))
    output = BytesIO()
    workbook.save(output)
    workbook.close()
    record(request, 'empleados', 'exportar', None)
    response = HttpResponse(output.getvalue(), content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    response['Content-Disposition'] = 'attachment; filename="nomina.xlsx"'
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    return response
