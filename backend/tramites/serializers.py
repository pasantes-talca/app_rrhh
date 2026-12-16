import re
from rest_framework import serializers
from perfil.models import Empresa
from documentos.models import TipoDocumento
from .models import RequisitoLegajo, Tramite


class RequisitoInput(serializers.ModelSerializer):
    empresa_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    tipo_documento_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    texto = serializers.CharField(max_length=30000, allow_blank=True, required=False)
    instrucciones = serializers.CharField(max_length=5000, allow_blank=True, required=False)
    class Meta:
        model = RequisitoLegajo
        fields = ['titulo', 'clase', 'empresa_id', 'tipo_documento_id', 'obligatorio', 'requiere_archivo',
                  'activo', 'instrucciones', 'texto', 'campos', 'referencia_validacion']

    def validate_campos(self, values):
        if not isinstance(values, list) or len(values) > 40:
            raise serializers.ValidationError('Usá una lista de hasta 40 campos.')
        keys = set()
        for field in values:
            if not isinstance(field, dict) or set(field) - {'key', 'label', 'type', 'required'}:
                raise serializers.ValidationError('La definición del formulario no es válida.')
            key = field.get('key', '')
            if not isinstance(key, str) or not re.fullmatch(r'[a-z][a-z0-9_]{0,39}', key) or key in keys:
                raise serializers.ValidationError('Los identificadores deben ser únicos, sin espacios.')
            keys.add(key)
            if not isinstance(field.get('label'), str) or not 1 <= len(field['label']) <= 150:
                raise serializers.ValidationError('Cada campo necesita una etiqueta de hasta 150 caracteres.')
            if not isinstance(field.get('type'), str) or field['type'] not in {'text', 'textarea', 'date', 'email', 'number', 'checkbox'} or not isinstance(field.get('required', False), bool):
                raise serializers.ValidationError('Tipo de campo no permitido.')
        return values

    def validate(self, values):
        if values.get('empresa_id') and not Empresa.objects.filter(pk=values['empresa_id'], activo=True).exists():
            raise serializers.ValidationError({'empresa_id': 'Seleccioná una empresa válida.'})
        if values.get('tipo_documento_id') and not TipoDocumento.objects.filter(pk=values['tipo_documento_id'], activo=True).exclude(nombre__iexact='Recibo de sueldo').exists():
            raise serializers.ValidationError({'tipo_documento_id': 'Seleccioná un tipo de documento habilitado, no recibos.'})
        if values.get('clase') == 'documento':
            if not values.get('tipo_documento_id') or not values.get('requiere_archivo', True):
                raise serializers.ValidationError('Un requisito documental debe exigir archivo y tipo de documento.')
        if values.get('clase') == 'declaracion' and values.get('activo', True):
            if not values.get('texto', '').strip() or not values.get('referencia_validacion', '').strip():
                raise serializers.ValidationError('Para habilitar una declaración, RRHH debe indicar el texto y su referencia de validación documental/legal.')
        if values.get('requiere_archivo', True) and not values.get('tipo_documento_id'):
            raise serializers.ValidationError('Definí el tipo de documento del archivo requerido.')
        return values


class RevisionInput(serializers.Serializer):
    estado = serializers.ChoiceField(choices=Tramite.ESTADOS[:-1])
    observacion = serializers.CharField(max_length=5000, allow_blank=True, default='')

    def validate(self, value):
        if value['estado'] in {'Rechazada', 'Falta documentación'} and not value['observacion'].strip():
            raise serializers.ValidationError('Indicá qué debe corregir o adjuntar el empleado.')
        if value['estado'] == 'Pendiente':
            raise serializers.ValidationError('No se puede retroceder una revisión a Pendiente.')
        return value


def validate_form(fields, values):
    if not isinstance(values, dict) or set(values) - {field['key'] for field in fields}:
        raise serializers.ValidationError('El formulario contiene campos no definidos por RRHH.')
    result = {}
    for field in fields:
        key, kind = field['key'], field['type']
        item = values.get(key)
        if kind == 'checkbox':
            validator = serializers.BooleanField(required=field.get('required', False))
        elif kind == 'date':
            validator = serializers.DateField(allow_null=not field.get('required', False))
        elif kind == 'email':
            validator = serializers.EmailField(max_length=250, allow_blank=not field.get('required', False))
        elif kind == 'number':
            validator = serializers.DecimalField(max_digits=15, decimal_places=4, allow_null=not field.get('required', False))
        else:
            validator = serializers.CharField(max_length=10000, allow_blank=not field.get('required', False))
        if item is None or item == '':
            if field.get('required', False):
                raise serializers.ValidationError({key: 'Este dato es obligatorio.'})
            result[key] = None
        else:
            result[key] = validator.run_validation(item)
            if field.get('required') and kind == 'checkbox' and not result[key]:
                raise serializers.ValidationError({key: 'Debés confirmar este campo.'})
    return result
