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
    requires_acknowledgement = serializers.SerializerMethodField()
    design = serializers.SerializerMethodField()

    class Meta:
        model = Noticia
        fields = ["id", "title", "content", "has_image", "visible_to_all", "is_important_date",
                  "important_date", "company_id", "sector_id", "published_at", 'requires_acknowledgement', 'design']
        read_only_fields = ["id"]

    def get_has_image(self, obj):
        return bool(obj.imagen)

    def get_design(self, obj):
        return self.context.get('designs', {}).get(obj.pk)

    def to_representation(self, instance):
        result = super().to_representation(instance)
        from .design import content_text
        result['content'] = content_text(instance)
        result.update(self.context.get('publication', {}).get(instance.pk, {
            'audience_mode': 'legacy', 'included_employee_ids': [], 'excluded_employee_ids': [],
            'publish_from': None, 'publish_until': None, 'publication_status': 'published',
        }))
        return result

    def get_requires_acknowledgement(self, obj):
        from tramites.models import ConfiguracionComunicacion
        from tramites.services import tables_ready
        return tables_ready() and ConfiguracionComunicacion.objects.filter(noticia_id=obj.pk, requiere_acuse=True).exists()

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
