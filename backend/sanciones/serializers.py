from decimal import Decimal
from rest_framework import serializers


class SanctionSerializer(serializers.Serializer):
    employee_id = serializers.IntegerField(min_value=1)
    kind = serializers.ChoiceField(choices=["Apercibimiento", "Llamado de atención", "Suspensión", "Otra"])
    sanction_date = serializers.DateField()
    date_from = serializers.DateField(required=False, allow_null=True)
    date_to = serializers.DateField(required=False, allow_null=True)
    days = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=Decimal("0.5"), max_value=Decimal("365"), required=False, allow_null=True)
    reason = serializers.CharField(max_length=200)
    description = serializers.CharField(max_length=5000, required=False, allow_blank=True, allow_null=True)
    observations = serializers.CharField(max_length=5000, required=False, allow_blank=True, allow_null=True)
    state = serializers.ChoiceField(choices=["Borrador", "Notificada", "Archivada"])
    attachment = serializers.FileField(required=False)

    def validate(self, data):
        if data["kind"] == "Suspensión":
            if not all(data.get(key) is not None for key in ("date_from", "date_to", "days")):
                raise serializers.ValidationError("La suspensión requiere fechas y cantidad de días.")
            if data["date_to"] < data["date_from"]:
                raise serializers.ValidationError("La fecha final no puede ser anterior a la inicial.")
        return data
