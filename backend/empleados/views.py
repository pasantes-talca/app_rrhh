from django.core.paginator import Paginator
from django.db.models import OuterRef, Subquery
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
from core.company_scope import scoped_employees
from core.access import require
from core.audit import record
from .serializers import EmpleadoAltaSerializer, EmpleadoDetalleSerializer, EmpleadoListaSerializer, catalog_context
from .employment import employment_state, employment_metadata, record_movement
from .roster import roster_queryset
from .notifications import affected_employees, notify_supervisor_loss
from datetime import date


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
                if employee.estado == 'Inactivo':
                    record_movement(request, employee, 'egreso', employee.fecha_egreso, employee.fecha_ingreso, None)
                record(request, "empleados", "crear", employee.pk, 201)
        except IntegrityError:
            return Response({"detail": "No se pudo crear la ficha: revisá que DNI, CUIL y legajo no estén registrados."}, status=409)
        return Response(EmpleadoDetalleSerializer(employee, context=catalog_context()).data, status=201)
    page_number = query_int(request, "page", 1, 1, 1000000)
    page_size = query_int(request, "page_size", 30, 1, 100)
    queryset, includes_unassigned = roster_queryset(request)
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
    fecha_egreso = serializers.DateField(required=False, input_formats=['%Y-%m-%d'], error_messages={
        'invalid': 'Ingresá una fecha de egreso válida (AAAA-MM-DD).',
        'null': 'Indicá la fecha de egreso para dar de baja al empleado.',
    })
    fecha_reingreso = serializers.DateField(required=False, input_formats=['%Y-%m-%d'], error_messages={
        'invalid': 'Ingresá una fecha de reingreso válida (AAAA-MM-DD).',
    })

    def validate(self, data):
        data['estado'] = employment_state(data['estado'])
        if data['estado'] == 'Inactivo' and 'fecha_egreso' not in data:
            raise serializers.ValidationError({'fecha_egreso': 'Indicá la fecha de egreso para dar de baja al empleado.'})
        if data['estado'] != 'Inactivo' and 'fecha_egreso' in data:
            raise serializers.ValidationError({'fecha_egreso': 'La fecha de egreso se registra al dar de baja al empleado.'})
        if data['estado'] != 'Activo' and 'fecha_reingreso' in data:
            raise serializers.ValidationError({'fecha_reingreso': 'El reingreso se registra al volver a Activo.'})
        return data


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
        # Compartir el orden con la asignación de supervisores. Serializa dos
        # bajas simultáneas de superiores compartidos, evitando perder avisos.
        list(EmpleadoLegacy.objects.select_for_update().only('id', 'estado').order_by('pk'))
        linked = list(Usuario.objects.select_for_update().filter(empleado_id=employee_id).order_by("pk"))
        employee = get_object_or_404(EmpleadoLegacy.objects.select_for_update(), pk=employee_id)
        if estado != "Activo" and any(user.pk == request.user.pk or user.cuenta_protegida or user.rol.nombre == "administrador" for user in linked):
            raise PermissionDenied("No podés dar de baja tu propia ficha ni una cuenta protegida desde aquí.")
        previous_state = employment_state(employee.estado)
        status_changed = previous_state != estado
        changed = ['estado'] if employee.estado != estado else []
        previous_exit = employee.fecha_egreso
        metadata = employment_metadata(employee)
        period_start = date.fromisoformat(metadata['fecha_reingreso']) if metadata['fecha_reingreso'] else employee.fecha_ingreso
        movement = None
        if estado == 'Inactivo':
            fecha_egreso = payload.validated_data['fecha_egreso']
            if period_start and fecha_egreso < period_start:
                raise serializers.ValidationError({'fecha_egreso': 'La fecha de egreso no puede ser anterior al ingreso o reingreso del período actual.'})
            if employee.fecha_egreso != fecha_egreso:
                employee.fecha_egreso = fecha_egreso
                changed.append('fecha_egreso')
            if status_changed or previous_exit != fecha_egreso:
                movement = 'egreso' if status_changed else 'correccion_egreso'
                effective_date = fecha_egreso
        elif previous_state == 'Inactivo':
            reentry = payload.validated_data.get('fecha_reingreso')
            if not reentry:
                raise serializers.ValidationError({'fecha_reingreso': 'Indicá la fecha de reingreso para volver a Activo.'})
            if (previous_exit and reentry <= previous_exit) or (period_start and reentry < period_start):
                raise serializers.ValidationError({'fecha_reingreso': 'La fecha de reingreso debe ser posterior al último egreso y no anterior al ingreso.'})
            movement, effective_date = 'reingreso', reentry
            if previous_exit is not None:
                employee.fecha_egreso = None
                changed.append('fecha_egreso')
        elif 'fecha_reingreso' in payload.validated_data:
            raise serializers.ValidationError({'fecha_reingreso': 'Solo se registra un reingreso al pasar de Inactivo a Activo.'})
        lost_candidates = []
        if status_changed and estado == 'Inactivo':
            lost_candidates = list(affected_employees(employee.pk).values_list('pk', flat=True))
        if changed:
            employee.estado = estado
            employee.actualizado_en = timezone.now()
            employee.save(update_fields=[*changed, "actualizado_en"])
            if status_changed and estado != "Activo":
                for user in linked:
                    close_user_sessions(user.pk, request.user.pk, 'Empleado inactivo')
            if movement:
                record_movement(request, employee, movement, effective_date, period_start, previous_exit)
            action = ('empleado_reingreso' if movement == 'reingreso' else 'empleado_inactivo' if estado == 'Inactivo' else 'empleado_alta') if status_changed else 'fecha_egreso_actualizada'
            record(request, "empleados", action, employee.pk)
            if lost_candidates:
                notify_supervisor_loss(lost_candidates)
    return Response(EmpleadoDetalleSerializer(employee, context=catalog_context()).data)
