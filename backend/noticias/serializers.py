from rest_framework import serializers
from .models import Noticia, Feriado


class NoticiaSerializer(serializers.ModelSerializer):
    title = serializers.CharField(source="titulo", max_length=200)
    content = serializers.CharField(source="contenido", max_length=100000)
    has_image = serializers.SerializerMethodField()
    visible_to_all = serializers.BooleanField(source="visible_todos", default=True)
    is_important_date = serializers.BooleanField(source="es_fecha_importante", default=False)
    important_date = serializers.DateField(source="fecha_importante", allow_null=True, required=False)
    company_id = serializers.IntegerField(source="empresa_id", allow_null=True, required=False)
    sector_id = serializers.IntegerField(allow_null=True, required=False)
    published_at = serializers.DateTimeField(source="fecha_publicacion", read_only=True)

    class Meta:
        model = Noticia
        fields = ["id", "title", "content", "has_image", "visible_to_all", "is_important_date",
                  "important_date", "company_id", "sector_id", "published_at"]
        read_only_fields = ["id"]

    def get_has_image(self, obj):
        return bool(obj.imagen)

    def validate(self, attrs):
        if attrs.get("es_fecha_importante") and not attrs.get("fecha_importante"):
            raise serializers.ValidationError({"important_date": "Ingresá una fecha."})
        if not attrs.get("es_fecha_importante"):
            attrs["fecha_importante"] = None
        return attrs


class FeriadoSerializer(serializers.ModelSerializer):
    date = serializers.DateField(source="fecha")
    description = serializers.CharField(source="descripcion", max_length=200, allow_blank=True, allow_null=True, required=False)

    class Meta:
        model = Feriado
        fields = ["id", "date", "description"]
        read_only_fields = ["id"]
