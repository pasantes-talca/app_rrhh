from rest_framework import serializers


class DocumentoSerializer(serializers.Serializer):
    employee_id = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    type_id = serializers.IntegerField(min_value=1)
    name = serializers.CharField(max_length=200)
    visible_to_employee = serializers.BooleanField(default=False)
    observations = serializers.CharField(max_length=10000, required=False, allow_blank=True, allow_null=True)


class ReciboSerializer(serializers.Serializer):
    employee_id = serializers.IntegerField(min_value=1)
    period = serializers.RegexField(r"^\d{4}-(0[1-9]|1[0-2])$")
    deadline = serializers.DateField(required=False, allow_null=True)
    observations = serializers.CharField(max_length=10000, required=False, allow_blank=True, allow_null=True)
