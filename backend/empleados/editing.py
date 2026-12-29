"""Edición administrativa de la ficha maestra; nunca de la réplica ni credenciales."""
import hashlib
import json
from collections.abc import Mapping
from django.core.serializers.json import DjangoJSONEncoder
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from core.access import require
from core.audit import record
from core.company_scope import scoped_employees, names_query
from core.personnel_policy import limited_management, management_company_keys, external_query
from licencias.models import EmpleadoLegacy
from perfil.columns import EXTRA_FIELDS
from perfil.models import Empresa, Sector, Puesto, Jornada
from usuarios.permissions import GestionPersonas
from usuarios.models import Usuario
from .serializers import EmpleadoEdicionSerializer


def _require(request, action='consultar'):
    require(request.user, 'empleados', action, roles={'recursos_humanos', 'administrador'})


def _values(employee):
    return EmpleadoEdicionSerializer(employee).data


def _version(employee):
    value = {'values': _values(employee), 'supervisor': employee.supervisor_id, 'estado': employee.estado, 'updated': employee.actualizado_en}
    return hashlib.sha256(json.dumps(value, cls=DjangoJSONEncoder, sort_keys=True).encode()).hexdigest()


def _view(request, employee):
    editable = True
    try:
        _require(request, 'editar')
    except PermissionDenied:
        editable = False
    companies = Empresa.objects.all()
    if limited_management(request.user):
        companies = companies.filter(names_query('nombre', management_company_keys(request.user)))
    catalogs = {}
    for key, model, field in [('companies', companies, 'empresa_id'), ('sectors', Sector.objects.all(), 'sector_id'),
                              ('positions', Puesto.objects.all(), 'puesto_id'), ('schedules', Jornada.objects.all(), 'jornada_id')]:
        catalogs[key] = [{'id': pk, 'name': name} for pk, name in model.filter(Q(activo=True) | Q(pk=getattr(employee, field))).order_by('nombre', 'pk').values_list('pk', 'nombre')]
    people = scoped_employees(request)
    candidates = people.filter(estado__iexact='Activo').exclude(external_query()).exclude(pk=employee.pk)
    catalogs['supervisors'] = [{'id': pk, 'name': name} for pk, name in candidates.order_by('nombre_apellido', 'pk').values_list('pk', 'nombre_apellido')]
    catalogs['employee_fields'] = EXTRA_FIELDS
    supervisor = people.filter(pk=employee.supervisor_id).values_list('nombre_apellido', flat=True).first() if employee.supervisor_id else None
    from licencias.supervision import supervisor_users
    from .employment import employment_state, employment_metadata
    has_account = supervisor_users(employee.pk).exists()
    shared = []
    if employee.supervisor_id is None:
        from licencias.supervision import supervisor_users
        supervisor_ids = supervisor_users(employee.pk).exclude(empleado_id=None).values('empleado_id')
        shared = [{'id': pk, 'name': name} for pk, name in people.filter(pk__in=supervisor_ids).order_by('nombre_apellido', 'pk').values_list('pk', 'nombre_apellido')]
        has_account = bool(shared)
    return {'id': employee.pk, 'values': _values(employee), 'version': _version(employee), 'can_edit': editable,
            'catalogs': catalogs, 'supervisor_id': employee.supervisor_id, 'supervisor_name': supervisor,
            'supervisor_has_account': has_account, 'shared_supervisors': shared, 'estado': employment_state(employee.estado), **employment_metadata(employee)}


class EditInput(serializers.Serializer):
    version = serializers.CharField(min_length=64, max_length=64)
    data = serializers.JSONField()

    def to_internal_value(self, data):
        if not isinstance(data, Mapping) or set(data) - set(self.fields):
            raise serializers.ValidationError('Formato de edición inválido.')
        return super().to_internal_value(data)


@api_view(['GET', 'PATCH'])
@permission_classes([GestionPersonas])
def editar(request, employee_id):
    _require(request, 'editar' if request.method == 'PATCH' else 'consultar')
    employee = get_object_or_404(scoped_employees(request), pk=employee_id)
    if request.method == 'GET':
        return Response(_view(request, employee))
    payload = EditInput(data=request.data)
    payload.is_valid(raise_exception=True)
    try:
        with transaction.atomic():
            employee = get_object_or_404(EmpleadoLegacy.objects.select_for_update(), pk=employee_id)
            get_object_or_404(scoped_employees(request), pk=employee_id)
            if payload.validated_data['version'] != _version(employee):
                return Response({'detail': 'La ficha cambió mientras la editabas. Recargá los datos antes de guardar; tus cambios no se aplicaron.'}, status=409)
            value = EmpleadoEdicionSerializer(employee, data=payload.validated_data['data'], partial=True)
            value.is_valid(raise_exception=True)
            company = value.validated_data.get('empresa_id', employee.empresa_id)
            if limited_management(request.user) and (not company or not Empresa.objects.filter(pk=company).filter(names_query('nombre', management_company_keys(request.user))).exists()):
                raise PermissionDenied('La empresa seleccionada está fuera de tu alcance.')
            before = _version(employee)
            employee = value.save()
            if _version(employee) != before:
                record(request, 'empleados', 'datos_actualizados', employee.pk)
    except IntegrityError:
        return Response({'detail': 'No se pudieron guardar los datos. Revisá que DNI, CUIL y legajo no estén registrados en otra ficha.'}, status=409)
    return Response(_view(request, employee))


class SupervisorInput(serializers.Serializer):
    supervisor_id = serializers.IntegerField(min_value=1, allow_null=True)

    def to_internal_value(self, data):
        if not isinstance(data, Mapping) or set(data) != {'supervisor_id'}:
            raise serializers.ValidationError('Indicá únicamente el supervisor que querés asignar.')
        return super().to_internal_value(data)


@api_view(['PATCH'])
@permission_classes([GestionPersonas])
def supervisor(request, employee_id):
    _require(request, 'editar')
    payload = SupervisorInput(data=request.data)
    payload.is_valid(raise_exception=True)
    value = payload.validated_data['supervisor_id']
    get_object_or_404(scoped_employees(request), pk=employee_id)
    if value:
        get_object_or_404(scoped_employees(request), pk=value)
    with transaction.atomic():
        # Mismo orden global de bloqueos que la ruta histórica, para evitar ciclos concurrentes.
        rows = list(EmpleadoLegacy.objects.select_for_update().only('id', 'supervisor_id', 'estado', 'empresa_id').order_by('pk'))
        parents = {row.pk: row.supervisor_id for row in rows}
        seen, cursor = {employee_id}, value
        while cursor:
            if cursor in seen:
                raise serializers.ValidationError('Esta asignación formaría un ciclo de supervisión.')
            seen.add(cursor)
            cursor = parents.get(cursor)
        employee = get_object_or_404(scoped_employees(request), pk=employee_id)
        if value and value != employee.supervisor_id:
            get_object_or_404(scoped_employees(request).filter(estado__iexact='Activo').exclude(external_query()), pk=value)
        if employee.supervisor_id != value:
            from django.utils import timezone
            employee.supervisor_id = value
            employee.actualizado_en = timezone.now()
            employee.save(update_fields=['supervisor_id', 'actualizado_en'])
            record(request, 'empleados', 'supervisor_asignado', employee_id)
    return Response(_view(request, employee))
