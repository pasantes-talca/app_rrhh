from rest_framework import serializers

from .models import SolicitudLicencia, TipoLicencia


class TipoLicenciaSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="nombre")
    description = serializers.CharField(source="descripcion", allow_null=True)
    attachment_required = serializers.SerializerMethodField()
    max_days_per_request = serializers.IntegerField(source="dias_por_solicitud", allow_null=True)
    annual_allowance = serializers.IntegerField(source="saldo_anual", allow_null=True)
    exceptional_annual_allowance = serializers.IntegerField(source="saldo_anual_excepcional", allow_null=True)
    day_type = serializers.CharField(source="tipo_dias", allow_null=True)
    balance = serializers.SerializerMethodField()
    requested_days = serializers.SerializerMethodField()

    def get_attachment_required(self, obj):
        # La presentación inicial no exige documentación, aun si el catálogo
        # histórico conserva una indicación de respaldo para este tipo.
        return False

    def get_requested_days(self, obj):
        from .balances import counted_days, day_basis
        dates = self.context.get('dates')
        return counted_days(obj, *dates) if dates and day_basis(obj) else None

    def get_balance(self, obj):
        from .balances import balance
        from django.utils import timezone
        return balance(obj, self.context.get('employee_id'), self.context.get('year', timezone.localdate().year))

    class Meta:
        model = TipoLicencia
        fields = ["id", "name", "description", "attachment_required", "max_days_per_request",
                  "annual_allowance", "exceptional_annual_allowance", "day_type", "balance", "requested_days"]


class SolicitudLicenciaSerializer(serializers.ModelSerializer):
    employee_id = serializers.IntegerField(source="empleado_id")
    employee_name = serializers.CharField(source="empleado.nombre_apellido")
    type_id = serializers.IntegerField(source="tipo_licencia_id")
    type_name = serializers.CharField(source="tipo_licencia.nombre")
    date_from = serializers.DateField(source="fecha_desde")
    date_to = serializers.DateField(source="fecha_hasta")
    days = serializers.DecimalField(source="cantidad_dias", max_digits=10, decimal_places=2, allow_null=True)
    reason = serializers.CharField(source="motivo", allow_null=True)
    status = serializers.CharField(source="estado")
    supervisor_status = serializers.CharField(source="estado_supervisor")
    hr_observation = serializers.CharField(source="observacion_rrhh", allow_null=True)
    supervisor_observation = serializers.CharField(source="observacion_supervisor", allow_null=True)
    has_attachment = serializers.SerializerMethodField()
    created_at = serializers.DateTimeField(source="creado_en")
    can_supervisor_resolve = serializers.SerializerMethodField()
    can_hr_resolve = serializers.SerializerMethodField()
    vacation_details = serializers.SerializerMethodField()

    class Meta:
        model = SolicitudLicencia
        fields = ["id", "employee_id", "employee_name", "type_id", "type_name", "date_from", "date_to", "days", "reason", "status", "supervisor_status", "hr_observation", "supervisor_observation", "has_attachment", "created_at", "can_supervisor_resolve", "can_hr_resolve", "vacation_details"]

    def get_vacation_details(self, obj):
        from vacaciones.services import is_vacation
        if not is_vacation(obj.tipo_licencia.nombre):
            return None
        cache = self.context.setdefault('vacation_snapshots', {})
        if obj.pk not in cache:
            from tramites.models import ConstanciaVacaciones
            cache[obj.pk] = ConstanciaVacaciones.objects.filter(licencia_id=obj.pk).order_by('-pk').values_list('datos', flat=True).first() or {}
        data = cache[obj.pk]
        return {'calculation': data.get('calculation'), 'registration': data.get('registration')}

    def get_can_supervisor_resolve(self,obj):
        request=self.context.get('request')
        if not request or obj.estado!='Pendiente' or obj.empleado_id==request.user.empleado_id or obj.estado_supervisor not in {'Pendiente','Sin asignar','No requerido'} or not self._can_edit('licencias'):
            return False
        from .supervision import supervised_employee_ids
        if not hasattr(request,'_license_supervised_ids'):
            request._license_supervised_ids=supervised_employee_ids(request.user)
        return obj.empleado_id in request._license_supervised_ids

    def get_can_hr_resolve(self,obj):
        from usuarios.roles import has_role
        from vacaciones.services import is_vacation
        request=self.context.get('request')
        delegated = bool(request and is_vacation(obj.tipo_licencia.nombre) and has_role(request.user,'gerencia')
                         and request.user.permisos_asignados.filter(modulo='vacaciones',accion='editar',permitido=True).exists())
        return bool(request and (has_role(request.user,'recursos_humanos','administrador') or delegated) and obj.empleado_id!=request.user.empleado_id
                    and obj.estado=='Pendiente' and obj.estado_supervisor=='Aprobada' and self._can_edit('vacaciones' if is_vacation(obj.tipo_licencia.nombre) else 'licencias'))

    def _can_edit(self, module):
        from core.access import require
        from rest_framework.exceptions import PermissionDenied
        request=self.context.get('request')
        if not request:
            return False
        cache = '_approval_can_edit_' + module
        if not hasattr(request, cache):
            try:
                require(request.user,module,'editar')
                setattr(request, cache, True)
            except PermissionDenied:
                setattr(request, cache, False)
        return getattr(request, cache)

    def get_has_attachment(self, obj):
        return bool(obj.archivo_adjunto)


class CrearLicenciaSerializer(serializers.Serializer):
    type_id = serializers.IntegerField(min_value=1)
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    days = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=1, max_value=365)
    reason = serializers.CharField(required=False, allow_blank=True, allow_null=True)

    def validate(self, attrs):
        if attrs["date_to"] < attrs["date_from"]:
            raise serializers.ValidationError("invalid_leave_period")
        return attrs


class ResolucionLicenciaSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["Aprobada", "Rechazada"])
    observation = serializers.CharField(required=False, allow_blank=True, allow_null=True)
