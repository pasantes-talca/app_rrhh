"""Una misma selección autorizada para consultar y descargar la nómina."""
from django.db.models import Q
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from core.company_scope import assigned_employees, scoped_employees, can_view_unassigned, roster_filter, selected_company
from .employment import INACTIVE_STATES


def roster_queryset(request, *, search=None):
    include_unassigned = request.query_params.get('include_unassigned') == 'true'
    if include_unassigned and not can_view_unassigned(request.user):
        raise PermissionDenied('Sólo RRHH puede consultar empleados sin empresa.')
    companies = selected_company(request)
    all_hr_roster = roster_filter(request) and can_view_unassigned(request.user) and not companies
    includes_unassigned = include_unassigned or all_hr_roster or 'unassigned' in companies
    queryset = scoped_employees(request) if includes_unassigned else assigned_employees(request)
    state = request.query_params.get('state', '')
    if state:
        if state not in {'Activo', 'Inactivo', 'Baja'}:
            raise serializers.ValidationError({'state': 'Estado laboral inválido.'})
        queryset = queryset.filter(estado__iregex=r'^(Inactivo|Baja|Dado de baja)$') if state in INACTIVE_STATES else queryset.filter(estado=state)
    query = request.query_params.get('q', '').strip() if search is None else search
    if query:
        queryset = queryset.filter(Q(nombre_apellido__icontains=query) | Q(legajo__icontains=query) | Q(dni__icontains=query))
    return queryset.order_by('nombre_apellido', 'id'), includes_unassigned
