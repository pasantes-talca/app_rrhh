from rest_framework import serializers


class PerfilSerializer(serializers.Serializer):
    display_name = serializers.CharField(max_length=150)
    email = serializers.EmailField(max_length=150, allow_null=True, allow_blank=True, required=False)
    phone = serializers.CharField(max_length=50, allow_null=True, allow_blank=True, required=False)
    birth_date = serializers.DateField(allow_null=True, required=False)
    gender = serializers.CharField(max_length=50, allow_null=True, allow_blank=True, required=False)
    address = serializers.CharField(max_length=200, allow_null=True, allow_blank=True, required=False)
    province = serializers.CharField(max_length=100, allow_null=True, allow_blank=True, required=False)
    postal_code = serializers.CharField(max_length=20, allow_null=True, allow_blank=True, required=False)
    driver_license = serializers.CharField(max_length=100, allow_null=True, allow_blank=True, required=False)
    document_number = serializers.CharField(max_length=20, allow_null=True, allow_blank=True, required=False)
    cuil = serializers.CharField(max_length=30, allow_null=True, allow_blank=True, required=False)
    employee_number = serializers.CharField(max_length=50, allow_null=True, allow_blank=True, required=False)
    company_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    sector_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    position_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    supervisor_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    schedule_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    workday_hours = serializers.DecimalField(max_digits=4, decimal_places=2, min_value=0, max_value=24, allow_null=True, required=False)
    start_date = serializers.DateField(allow_null=True, required=False)
    employee_state = serializers.ChoiceField(choices=["Activo", "Inactivo", "Baja", "Licencia", "Suspendido"], allow_null=True, required=False)

    def to_internal_value(self, data):
        if set(data) - set(self.fields):
            raise serializers.ValidationError({"detail": "El perfil contiene campos no editables."})
        return super().to_internal_value(data)
