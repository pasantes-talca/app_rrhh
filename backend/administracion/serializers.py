from rest_framework import serializers
from core.access import ACTIONS, MODULES


class UserInput(serializers.Serializer):
    username = serializers.CharField(min_length=3, max_length=100)
    display_name = serializers.CharField(max_length=150)
    email = serializers.EmailField(max_length=150, allow_null=True, allow_blank=True, required=False)
    employee_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    role_id = serializers.IntegerField(min_value=1)
    active = serializers.BooleanField(default=True)
    password = serializers.CharField(max_length=128, trim_whitespace=False, allow_null=True, required=False, write_only=True)


class PasswordReset(serializers.Serializer):
    password = serializers.CharField(min_length=8, max_length=128, trim_whitespace=False, write_only=True)


class PermissionInput(serializers.Serializer):
    permissions = serializers.ListField(child=serializers.CharField(max_length=90), max_length=100)

    def validate_permissions(self, values):
        for value in values:
            pair = value.split(":")
            if len(pair) != 2 or pair[0] not in MODULES or pair[1] not in ACTIONS:
                raise serializers.ValidationError("Permiso desconocido.")
        return sorted(set(values))


class ReviewInput(serializers.Serializer):
    reason = serializers.CharField(min_length=5, max_length=1000)


class SecurityInput(serializers.Serializer):
    password_min_length = serializers.IntegerField(min_value=8, max_value=64)
    session_max_minutes = serializers.IntegerField(min_value=15, max_value=10080)
