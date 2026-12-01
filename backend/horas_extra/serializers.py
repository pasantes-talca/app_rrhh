from decimal import Decimal
from django.utils import timezone
from rest_framework import serializers


class ManualSerializer(serializers.Serializer):
    date = serializers.DateField()
    hours = serializers.DecimalField(max_digits=4, decimal_places=2, min_value=Decimal("0.25"), max_value=Decimal("16"))
    reason = serializers.CharField(max_length=500, allow_blank=True, allow_null=True, required=False)

    def validate_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("La fecha no puede ser futura.")
        return value


class DecisionSerializer(serializers.Serializer):
    observation = serializers.CharField(max_length=2000, allow_blank=True, allow_null=True, required=False)


class DeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(min_value=1), min_length=1, max_length=1000)


class ClearSerializer(serializers.Serializer):
    confirmation = serializers.ChoiceField(choices=["ELIMINAR"])
