from datetime import date, timedelta
from django.utils import timezone
from rest_framework import serializers


class FiltrosAusencia(serializers.Serializer):
    q = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    type_code = serializers.IntegerField(required=False)
    plant = serializers.CharField(max_length=150, required=False, allow_blank=True)
    page = serializers.IntegerField(min_value=1, default=1)
    page_size = serializers.IntegerField(min_value=1, max_value=100, default=30)

    def validate(self, attrs):
        year = timezone.localdate().year
        attrs.setdefault("date_from", date(year, 1, 1))
        attrs.setdefault("date_to", date(year, 12, 31))
        if attrs["date_to"] < attrs["date_from"]:
            attrs["date_from"], attrs["date_to"] = attrs["date_to"], attrs["date_from"]
        return attrs


class CargarAusencia(serializers.Serializer):
    employee_id = serializers.IntegerField(min_value=1)
    type_code = serializers.IntegerField(min_value=1)
    date_from = serializers.DateField()
    days = serializers.IntegerField(min_value=1, max_value=366)
    reference = serializers.UUIDField()

    def validate(self, attrs):
        try:
            end = attrs['date_from'] + timedelta(days=attrs['days'] - 1)
        except OverflowError:
            raise serializers.ValidationError({'date_from': 'La fecha final está fuera de rango.'}) from None
        if attrs['date_from'].year < 2000 or end.year > 2200:
            raise serializers.ValidationError({'date_from': 'Indicá una fecha entre 2000 y 2200.'})
        attrs['date_to'] = end
        return attrs


def absence_view(item):
    return {"id": item.pk, "employee_number": item.legajo_origen,
            "employee_name": item.nombre_origen or f"Legajo {item.legajo_origen}",
            "area": item.area_origen, "plant": item.planta_origen,
            "type_code": item.tipo_id, "category": item.tipo.categoria,
            "description": item.tipo.descripcion, "date_from": item.fecha_inicio,
            "date_to": item.fecha_fin, "calendar_days": item.dias_calendario}
