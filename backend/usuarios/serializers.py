from rest_framework import serializers

from .models import Usuario
from .roles import role_names


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=100)
    password = serializers.CharField(max_length=256, trim_whitespace=False, write_only=True)


class PasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(max_length=256, trim_whitespace=False, write_only=True)
    # Conserva el rango del formulario Flask, no la política distinta del prototipo.
    new_password = serializers.CharField(min_length=8, max_length=128, trim_whitespace=False, write_only=True)


class UsuarioSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="usuario")
    display_name = serializers.CharField(source="nombre_mostrar", allow_null=True)
    role = serializers.CharField(source="rol.nombre")
    roles = serializers.SerializerMethodField()
    employee_id = serializers.IntegerField(source="empleado_id", allow_null=True)
    employee2_id = serializers.IntegerField(source="empleado2_id", allow_null=True)
    must_change_password = serializers.BooleanField(source="debe_cambiar_password")
    permissions = serializers.SerializerMethodField()
    can_publish_news = serializers.SerializerMethodField()
    can_supervise = serializers.SerializerMethodField()
    can_request_overtime = serializers.SerializerMethodField()
    can_review_overtime = serializers.SerializerMethodField()
    vacation_blocked_months = serializers.SerializerMethodField()
    can_export_vacations = serializers.SerializerMethodField()
    can_export_employees = serializers.SerializerMethodField()
    can_register_vacations = serializers.SerializerMethodField()

    class Meta:
        model = Usuario
        fields = ["id", "username", "display_name", "role", "roles", "employee_id", "employee2_id", "must_change_password", "permissions", "can_publish_news", "can_supervise", "can_request_overtime", "can_review_overtime", "vacation_blocked_months", "can_export_vacations", "can_export_employees", "can_register_vacations"]

    def get_can_register_vacations(self, obj):
        from vacaciones.views import require_manual
        from rest_framework.exceptions import PermissionDenied
        try:
            require_manual(obj)
        except PermissionDenied:
            return False
        return True

    def get_can_export_employees(self, obj):
        from empleados.export import require_export
        from rest_framework.exceptions import PermissionDenied
        try:
            require_export(obj)
        except PermissionDenied:
            return False
        return True

    def get_can_export_vacations(self, obj):
        from vacaciones.export import require_export
        from rest_framework.exceptions import PermissionDenied
        try:
            require_export(obj)
        except PermissionDenied:
            return False
        return True

    def get_vacation_blocked_months(self, obj):
        from licencias.models import EmpleadoLegacy
        from vacaciones.policy import blocked_months
        employee = EmpleadoLegacy.objects.only('sector_id').filter(pk=obj.empleado_id).first() if obj.empleado_id else None
        return blocked_months(employee)

    def get_can_review_overtime(self, obj):
        from horas_extra.workflow import can_review_overtime
        return can_review_overtime(obj)

    def get_can_request_overtime(self, obj):
        from horas_extra.eligibility import can_request_overtime
        return can_request_overtime(obj)

    def get_can_supervise(self, obj):
        from licencias.supervision import supervised_employee_ids
        return bool(supervised_employee_ids(obj))

    def get_can_publish_news(self, obj):
        from core.personnel_policy import can_publish_news
        from core.access import require
        from rest_framework.exceptions import PermissionDenied
        if not can_publish_news(obj):
            return False
        try:
            require(obj, 'noticias', 'crear')
        except PermissionDenied:
            return False
        return True

    def get_roles(self, obj):
        return sorted(role_names(obj))

    def get_permissions(self, obj):
        return [
            f"{permission.modulo}.{permission.accion}"
            for permission in obj.permisos_asignados.all()
            if permission.permitido
        ]
