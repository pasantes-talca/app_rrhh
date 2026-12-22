from django.core.paginator import Paginator
from django.db.models import Q, OuterRef, Subquery
from django.shortcuts import get_object_or_404
from django.db import IntegrityError, transaction
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from django.utils import timezone
from usuarios.models import Usuario
from usuarios.roles import has_role
from administracion.services import close_user_sessions

from usuarios.permissions import GestionPersonas
from core.validation import query_int

from licencias.models import EmpleadoLegacy
from core.company_scope import assigned_employees, scoped_employees, can_view_unassigned, roster_filter, selected_company
from core.access import require
from core.audit import record
from .serializers import EmpleadoAltaSerializer, EmpleadoDetalleSerializer, EmpleadoListaSerializer, catalog_context


@api_view(["GET", "POST"])
@permission_classes([GestionPersonas])
def listar(request):
    if request.method == "POST":
        require(request.user, "empleados", "crear", roles={"administrador", "recursos_humanos"})
        serializer = EmpleadoAltaSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                employee = serializer.save()
                record(request, "empleados", "crear", employee.pk, 201)
        except IntegrityError:
            return Response({"detail": "No se pudo crear la ficha: revisá que DNI, CUIL y legajo no estén registrados."}, status=409)
        return Response(EmpleadoDetalleSerializer(employee, context=catalog_context()).data, status=201)
    query = request.query_params.get("q", "").strip()
    page_number = query_int(request, "page", 1, 1, 1000000)
    page_size = query_int(request, "page_size", 30, 1, 100)
    include_unassigned = request.query_params.get("include_unassigned") == "true"
    # Compatibilidad con clientes anteriores, sin permitir eludir la opción
    # exclusiva de RRHH enviando manualmente el parámetro antiguo.
    if include_unassigned and not can_view_unassigned(request.user):
        raise PermissionDenied('Sólo RRHH puede consultar empleados sin empresa.')
    # En la nómina completa de RRHH, «Todas» incluye también las fichas aún
    # pendientes de empresa. No ampliar directorios globales ni otros roles.
    companies = selected_company(request)
    all_hr_roster = roster_filter(request) and can_view_unassigned(request.user) and not companies
    includes_unassigned = include_unassigned or all_hr_roster or 'unassigned' in companies
    queryset = (scoped_employees(request) if includes_unassigned else assigned_employees(request)).order_by("nombre_apellido", "id")
    state = request.query_params.get("state", "")
    if state:
        if state not in {"Activo", "Inactivo", "Baja"}:
            raise serializers.ValidationError({"state": "Estado laboral inválido."})
        queryset = queryset.filter(estado=state)
    if query:
        queryset = queryset.filter(
            Q(nombre_apellido__icontains=query)
            | Q(legajo__icontains=query)
            | Q(dni__icontains=query)
        )
    if has_role(request.user, 'recursos_humanos', 'administrador'):
        from .photos import photo_accounts
        queryset = queryset.annotate(profile_photo_storage=Subquery(
            photo_accounts().filter(empleado_id=OuterRef('pk')).values('foto_perfil')[:1]))
    paginator = Paginator(queryset, page_size)
    page = paginator.get_page(page_number)
    return Response({
        "items": EmpleadoListaSerializer(page.object_list, many=True, context=catalog_context()).data,
        "total": paginator.count,
        "page": page.number,
        "page_size": page_size,
        "includes_unassigned": includes_unassigned,
    })


@api_view(["GET"])
@permission_classes([GestionPersonas])
def detalle(request, employee_id):
    employee = get_object_or_404(scoped_employees(request), pk=employee_id)
    return Response(EmpleadoDetalleSerializer(employee, context=catalog_context()).data)


class EmploymentStatusInput(serializers.Serializer):
    estado = serializers.ChoiceField(choices=["Activo", "Inactivo", "Baja"])


@api_view(["PATCH"])
@permission_classes([GestionPersonas])
def cambiar_estado(request, employee_id):
    require(request.user, "empleados", "editar", roles={"administrador", "recursos_humanos"})
    payload = EmploymentStatusInput(data=request.data)
    payload.is_valid(raise_exception=True)
    estado = payload.validated_data["estado"]
    # Respetar la selección de empresa, sin JOIN en el bloqueo PostgreSQL.
    get_object_or_404(scoped_employees(request), pk=employee_id)
    with transaction.atomic():
        linked = list(Usuario.objects.select_for_update().filter(empleado_id=employee_id).order_by("pk"))
        employee = get_object_or_404(EmpleadoLegacy.objects.select_for_update(), pk=employee_id)
        if estado != "Activo" and any(user.pk == request.user.pk or user.cuenta_protegida or user.rol.nombre == "administrador" for user in linked):
            raise PermissionDenied("No podés dar de baja tu propia ficha ni una cuenta protegida desde aquí.")
        if employee.estado != estado:
            employee.estado = estado
            employee.actualizado_en = timezone.now()
            employee.save(update_fields=["estado", "actualizado_en"])
            if estado != "Activo":
                for user in linked:
                    close_user_sessions(user.pk, request.user.pk, "Baja del empleado" if estado == "Baja" else "Empleado inactivo")
            record(request, "empleados", {"Baja":"empleado_baja", "Inactivo":"empleado_inactivo", "Activo":"empleado_alta"}[estado], employee.pk)
    return Response(EmpleadoDetalleSerializer(employee, context=catalog_context()).data)
