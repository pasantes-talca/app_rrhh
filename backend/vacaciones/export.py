"""Excel de gestión: mismo alcance y saldos que el portal, sin archivos persistentes."""
from datetime import date, datetime
from io import BytesIO

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from openpyxl import Workbook
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from rest_framework.decorators import api_view

from core.access import require
from core.audit import record
from core.company_scope import operational
from core.validation import query_int
from empleados.employment import employment_state
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa, Sector
from .services import summaries, vacation_requests

EXPORT_ROLES = {'administrador', 'recursos_humanos', 'gerencia'}
XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'


def require_export(user):
    require(user, 'vacaciones', 'consultar', EXPORT_ROLES)
    require(user, 'vacaciones', 'exportar', EXPORT_ROLES)


def _row(sheet, values):
    sheet.append([ILLEGAL_CHARACTERS_RE.sub('', value)[:32767] if isinstance(value, str) else value for value in values])
    for cell in sheet[sheet.max_row]:
        if isinstance(cell.value, str):
            # Texto, incluso legajos con cero inicial o nombres que empiezan con '='.
            cell.data_type = 's'
        elif isinstance(cell.value, (date, datetime)):
            cell.number_format = 'dd/mm/yyyy'
        elif isinstance(cell.value, (float, int)) or cell.data_type == 'n':
            cell.number_format = '0.##'


def _style(sheet):
    sheet.freeze_panes = 'A2'
    sheet.auto_filter.ref = sheet.dimensions
    for cell in sheet[1]:
        cell.fill = PatternFill('solid', fgColor='C91821')
        cell.font = Font(color='FFFFFF', bold=True)
        cell.alignment = Alignment(wrap_text=True, vertical='center')
    sheet.row_dimensions[1].height = 32
    for column in sheet.columns:
        width = max((len(str(cell.value or '')) for cell in column), default=10)
        sheet.column_dimensions[get_column_letter(column[0].column)].width = min(45, max(14, width + 2))


@api_view(['GET'])
def export_excel(request):
    require_export(request.user)
    year = query_int(request, 'year', timezone.localdate().year, 1, 9999)
    employees = operational(EmpleadoLegacy.objects.all(), request, 'pk')
    employee_id = None
    if 'employee_id' in request.query_params:
        employee_id = query_int(request, 'employee_id', 0, 1, 2147483647)
        get_object_or_404(employees, pk=employee_id)
        employees = employees.filter(pk=employee_id)
    employees = list(employees.only('id', 'nombre_apellido', 'legajo', 'fecha_ingreso',
        'empresa_id', 'plaza', 'sector_id', 'estado').order_by('nombre_apellido', 'pk'))
    by_id = {employee.pk: employee for employee in employees}
    companies = dict(Empresa.objects.filter(pk__in={e.empresa_id for e in employees}).values_list('pk', 'nombre'))
    sectors = dict(Sector.objects.filter(pk__in={e.sector_id for e in employees}).values_list('pk', 'nombre'))
    totals = summaries(employees, year)
    workbook = Workbook()
    workbook.properties.creator = 'Talca Capital Humano'
    workbook.properties.title = f'Vacaciones {year}'
    workbook.properties.description = 'Saldos del año seleccionado e historial completo de solicitudes del alcance autorizado.'
    balances = workbook.active
    balances.title = 'Saldos'
    _row(balances, ['Empresa', 'Plaza', 'Sector', 'Legajo', 'Empleado', 'Estado laboral',
        'Fecha de ingreso', 'Año', 'Antigüedad (meses)', 'Días correspondientes',
        'Días utilizados', 'Saldo actual', 'Días reservados', 'Disponibles para solicitar', 'Origen del saldo'])
    for employee in employees:
        value = totals[employee.pk]
        _row(balances, [companies.get(employee.empresa_id), employee.plaza, sectors.get(employee.sector_id),
            employee.legajo, employee.nombre_apellido, employment_state(employee.estado),
            value['start_date'], year, value['seniority_months'], value['entitled_days'], value['used_days'],
            value['current_balance'], value['reserved_days'], value['available_to_request'], value['source']])
    requests = workbook.create_sheet('Solicitudes')
    _row(requests, ['Empresa', 'Plaza', 'Sector', 'Legajo', 'Empleado', 'Desde', 'Hasta',
        'Días', 'Estado', 'Estado de supervisión', 'Regreso', 'Feriados inamovibles adicionados', 'Origen del registro'])
    items = list(vacation_requests().filter(empleado_id__in=by_id).order_by('-creado_en', '-pk'))
    from tramites.models import ConstanciaVacaciones
    snapshots = {}
    for row in ConstanciaVacaciones.objects.filter(licencia_id__in=[item.pk for item in items]).order_by('licencia_id', '-pk'):
        snapshots.setdefault(row.licencia_id, row.datos)
    # La pantalla muestra todas las solicitudes, no sólo las del año del saldo.
    for item in items:
        employee = by_id[item.empleado_id]
        data = snapshots.get(item.pk, {})
        plan = data.get('calculation', {})
        _row(requests, [companies.get(employee.empresa_id), employee.plaza, sectors.get(employee.sector_id),
            employee.legajo, employee.nombre_apellido, item.fecha_desde, item.fecha_hasta,
            item.cantidad_dias, item.estado, item.estado_supervisor,
            date.fromisoformat(plan['return_date']) if plan.get('return_date') else None, plan.get('holiday_days'),
            'Manual RRHH' if data.get('registration', {}).get('mode') == 'manual' else 'Solicitud' if data.get('registration') else 'Histórico'])
    for sheet in workbook:
        _style(sheet)
    output = BytesIO()
    workbook.save(output)
    workbook.close()
    record(request, 'vacaciones', 'exportar', employee_id)
    response = HttpResponse(output.getvalue(), content_type=XLSX_TYPE)
    response['Content-Disposition'] = f'attachment; filename="vacaciones-{year}.xlsx"'
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    return response
