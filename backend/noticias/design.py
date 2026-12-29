"""Plantillas sin HTML de usuario; la audiencia sigue siendo responsabilidad del servidor."""
import hashlib
import json
from rest_framework import serializers

TEMPLATES = ['comunicado', 'bienvenida', 'nacimiento', 'cumpleanos', 'jubilacion',
             'aniversario', 'evento', 'pausas_activas', 'efemeride', 'valor', 'afiche']
PALETTES = ['azul', 'celeste', 'rosa', 'lila', 'verde', 'amarillo', 'naranja', 'gris']


PREFIX = 'TALCA_NEWS_V1\n'


def unpack(content):
    """Contenido enriquecido versionado en la misma columna, sin HTML ejecutable."""
    if content.startswith(PREFIX):
        try:
            value = json.loads(content[len(PREFIX):])
            if (isinstance(value, dict) and set(value) == {'text', 'design'} and
                    isinstance(value['text'], str)):
                serializer = DesignInput(data=value['design'])
                if serializer.is_valid():
                    return value['text'], dict(serializer.data)
        except (ValueError, TypeError):
            pass
    return content, None


def content_text(item):
    return unpack(item.contenido)[0]


class StrictSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if not isinstance(data, dict):
            raise serializers.ValidationError({'non_field_errors': ['Los datos de la plantilla deben ser un objeto.']})
        if set(data) - set(self.fields):
            raise serializers.ValidationError({'non_field_errors': ['La plantilla contiene campos no admitidos.']})
        return super().to_internal_value(data)


class BirthdayPerson(StrictSerializer):
    day = serializers.IntegerField(min_value=1, max_value=31)
    name = serializers.CharField(max_length=140)
    sector = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')


class DesignData(StrictSerializer):
    palette = serializers.ChoiceField(choices=PALETTES, default='azul')
    reference = serializers.BooleanField(required=False)
    fixed_artwork = serializers.BooleanField(required=False)
    birth_variant = serializers.ChoiceField(choices=['hijo', 'hija'], required=False)
    occasion = serializers.ChoiceField(choices=['general', 'patria', 'san_martin', 'bandera', 'revolucion_mayo',
        'trabajador', 'aguas_gaseosas', 'mujer', 'madre', 'padre', 'ninez', 'navidad',
        'respeto', 'recursos', 'transparencia', 'personas', 'flexibilidad'], required=False)
    person_name = serializers.CharField(max_length=140, required=False, allow_blank=True)
    position = serializers.CharField(max_length=160, required=False, allow_blank=True)
    collaborator = serializers.CharField(max_length=140, required=False, allow_blank=True)
    event_date = serializers.DateField(required=False)
    time_from = serializers.TimeField(required=False, input_formats=['%H:%M'], format='%H:%M')
    time_until = serializers.TimeField(required=False, input_formats=['%H:%M'], format='%H:%M')
    place = serializers.CharField(max_length=240, required=False, allow_blank=True)
    rsvp = serializers.CharField(max_length=240, required=False, allow_blank=True)
    rescheduled = serializers.BooleanField(required=False)
    intro = serializers.CharField(max_length=240, required=False, allow_blank=True)
    instructor = serializers.CharField(max_length=140, required=False, allow_blank=True)
    years = serializers.IntegerField(min_value=1, max_value=999, required=False)
    month = serializers.IntegerField(min_value=1, max_value=12, required=False)
    people = BirthdayPerson(many=True, max_length=100, required=False)


class DesignInput(StrictSerializer):
    template = serializers.ChoiceField(choices=TEMPLATES)
    data = DesignData()

    def validate(self, value):
        template, data = value['template'], value['data']
        occasion = data.get('occasion', 'general')
        if data.get('fixed_artwork'):
            from .artworks import OCCASIONS
            if template != 'efemeride' or occasion not in OCCASIONS:
                raise serializers.ValidationError('La imagen fija no corresponde al tipo de noticia.')
        allowed_occasions = {
            'efemeride': ['patria', 'san_martin', 'bandera', 'revolucion_mayo', 'trabajador',
                          'aguas_gaseosas', 'mujer', 'madre', 'padre', 'ninez', 'navidad'],
            'valor': ['respeto', 'recursos', 'transparencia', 'personas', 'flexibilidad'],
        }
        if occasion != 'general' and occasion not in allowed_occasions.get(template, []):
            raise serializers.ValidationError('El diseño elegido no corresponde al tipo de noticia.')
        required = {
            'bienvenida': ['person_name', 'position'], 'nacimiento': ['person_name', 'collaborator', 'event_date'],
            'jubilacion': ['person_name'], 'aniversario': ['years'],
            'evento': ['event_date', 'time_from', 'time_until', 'place'],
            'cumpleanos': ['month', 'people'],
        }.get(template, [])
        missing = [field for field in required if not data.get(field)]
        if missing:
            raise serializers.ValidationError({'data': {field: 'Completá este dato de la plantilla.' for field in missing}})
        if template == 'evento' and data['time_until'] <= data['time_from']:
            raise serializers.ValidationError('La hora de finalización del evento debe ser posterior al inicio.')
        if template == 'cumpleanos':
            # Febrero admite 29 porque la lista mensual no fija un año.
            maximum = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][data['month']-1]
            if any(person['day'] > maximum for person in data['people']):
                raise serializers.ValidationError('Hay un día que no existe en el mes de cumpleaños elegido.')
        return value


def validate_input(request, instance=None):
    if 'design' not in request.data:
        return None  # Editar con un cliente anterior no borra la plantilla.
    data = request.data['design']
    if isinstance(data, str):
        if len(data) > 60000:
            raise serializers.ValidationError({'design': 'La plantilla es demasiado extensa.'})
        try:
            data = json.loads(data)
        except ValueError:
            raise serializers.ValidationError({'design': 'La plantilla no es válida.'})
    serializer = DesignInput(data=data)
    serializer.is_valid(raise_exception=True)
    # .data normaliza fechas y horas; nunca guardar objetos date/time en JSON.
    value = dict(serializer.data)
    if value['template'] == 'afiche' and 'image' not in request.FILES:
        from .artworks import is_fixed
        if not (instance and instance.imagen) or is_fixed(unpack(instance.contenido)[1]):
            raise serializers.ValidationError({'image': 'Adjuntá el afiche que querés publicar.'})
    return value


def pack_content(text, value, instance=None):
    if value is None and instance:
        value = unpack(instance.contenido)[1]
    if value is None or value['template'] == 'comunicado':
        # Un texto que casualmente parece nuestro sobre debe mantenerse como texto.
        if not text.startswith(PREFIX):
            return text
        value = {'template': 'comunicado', 'data': {'palette': 'azul'}}
    return PREFIX + json.dumps({'text': text, 'design': value}, ensure_ascii=False, separators=(',', ':'))


def metadata(rows):
    return {row.pk: unpack(row.contenido)[1] for row in rows}


def communication_content(item):
    """Un cambio de nombre, cargo, lugar o fecha exige una nueva confirmación."""
    text, design = unpack(item.contenido)
    content = item.titulo + '\n' + text
    if design:
        content += '\n' + json.dumps(design, sort_keys=True, ensure_ascii=False)
        if item.imagen:
            content += '\nImagen: ' + hashlib.sha256(item.imagen.encode()).hexdigest()
    return content
