from collections.abc import Mapping
from hashlib import sha256
from rest_framework import serializers
from rest_framework.validators import UniqueValidator

from licencias.models import EmpleadoLegacy
from perfil.models import Empresa, Sector, Puesto, Jornada
from perfil.columns import EXTRA_FIELDS
from perfil.serializers import EmployeeDataSerializer


def catalog_context():
    return {field: dict(model.objects.values_list("pk", "nombre"))
            for field, model in (("empresa_id", Empresa), ("sector_id", Sector), ("puesto_id", Puesto))}


class EmpleadoListaSerializer(serializers.ModelSerializer):
    estado = serializers.SerializerMethodField()
    employee_number = serializers.CharField(source="legajo", allow_null=True)
    display_name = serializers.CharField(source="nombre_apellido")
    company = serializers.SerializerMethodField()
    sector = serializers.SerializerMethodField()
    position = serializers.SerializerMethodField()
    photo_url = serializers.SerializerMethodField()

    def get_estado(self, obj):
        from .employment import employment_state
        return employment_state(obj.estado)

    def get_photo_url(self, obj):
        stored = getattr(obj, 'profile_photo_storage', None)
        if not stored:
            return None
        version = sha256(stored.encode('utf-8')).hexdigest()[:16]
        return f'/api/v1/employees/{obj.pk}/photo?v={version}'

    def get_company(self, obj):
        return self.context["empresa_id"].get(obj.empresa_id)

    def get_sector(self, obj):
        return self.context["sector_id"].get(obj.sector_id)

    def get_position(self, obj):
        return self.context["puesto_id"].get(obj.puesto_id)

    class Meta:
        model = EmpleadoLegacy
        fields = ["id", "employee_number", "display_name", "company", "sector", "position", "estado", "photo_url", "plaza"]


class EmpleadoDetalleSerializer(EmpleadoListaSerializer):
    estado = serializers.SerializerMethodField()
    fecha_reingreso = serializers.SerializerMethodField()
    historial_laboral = serializers.SerializerMethodField()

    def get_fecha_reingreso(self, obj):
        from .employment import employment_metadata
        return employment_metadata(obj)['fecha_reingreso']

    def get_historial_laboral(self, obj):
        from .employment import employment_history
        return employment_history(obj.pk)

    numero_legajo = serializers.CharField(source="legajo", allow_null=True)
    numero_documento = serializers.CharField(source="dni")
    nombre_completo = serializers.CharField(source="nombre_apellido")
    nombre = serializers.SerializerMethodField()
    apellido = serializers.SerializerMethodField()
    empresa = serializers.SerializerMethodField(method_name="get_company")
    puesto = serializers.SerializerMethodField(method_name="get_position")
    sexo = serializers.CharField(source="genero", allow_null=True)

    def get_nombre(self, obj):
        return None  # No dividir el nombre completo por suposición.

    def get_apellido(self, obj):
        return None

    class Meta:
        model = EmpleadoLegacy
        fields = [
            "id", "numero_legajo", "numero_documento", "nombre", "apellido",
            "nombre_completo", "empresa", "sector", "puesto", "fecha_ingreso", "fecha_egreso",
            "correo", "telefono", "fecha_nacimiento", "sexo", "domicilio",
            "provincia", "codigo_postal", "cuil", "licencia_conducir", "estado", "fecha_reingreso", "historial_laboral",
        ]


class EmpleadoAltaSerializer(serializers.ModelSerializer):
    correo = serializers.EmailField(max_length=150, required=False, allow_null=True, allow_blank=True)
    estado = serializers.ChoiceField(choices=["Activo", "Inactivo"], default="Activo")

    def get_fields(self):
        fields = super().get_fields()
        for name, label in [('dni', 'DNI'), ('cuil', 'CUIL'), ('legajo', 'legajo')]:
            for validator in fields[name].validators:
                if isinstance(validator, UniqueValidator):
                    validator.message = f'Ya existe un empleado con ese {label}. Revisá su ficha en Nómina; no hace falta registrarlo nuevamente.'
        return fields

    class Meta:
        model = EmpleadoLegacy
        fields = ["nombre_apellido", "dni", "legajo", "cuil", "estado", "empresa_id",
                  "sector_id", "puesto_id", "supervisor_id", "jornada_id", "jornada_horas",
                  "fecha_nacimiento", "domicilio", "telefono", "correo", "provincia",
                  "codigo_postal", "fecha_ingreso", "fecha_egreso", "licencia_conducir", "genero"]
        extra_kwargs = {"jornada_horas": {"required": False, "min_value": 0}}

    def to_internal_value(self, data):
        if not isinstance(data, Mapping):
            return super().to_internal_value(data)
        data = dict(data)
        for field in ("legajo", "cuil"):
            if isinstance(data.get(field), str) and not data[field].strip():
                data[field] = None
        return super().to_internal_value(data)

    def validate(self, data):
        if data.get('estado') == 'Inactivo' and not data.get('fecha_egreso'):
            raise serializers.ValidationError({'fecha_egreso': 'Indicá la fecha de egreso para registrar la ficha inactiva.'})
        if data.get('fecha_egreso') and data.get('fecha_ingreso') and data['fecha_egreso'] < data['fecha_ingreso']:
            raise serializers.ValidationError({'fecha_egreso': 'La fecha de egreso no puede ser anterior al ingreso.'})
        if data.get('estado') == 'Activo' and data.get('fecha_egreso'):
            raise serializers.ValidationError({'fecha_egreso': 'Una ficha activa no puede tener un egreso vigente.'})
        for field, model in (("empresa_id", Empresa), ("sector_id", Sector),
                             ("puesto_id", Puesto), ("jornada_id", Jornada)):
            if data.get(field) is not None and not model.objects.filter(pk=data[field], activo=True).exists():
                raise serializers.ValidationError({field: "Seleccioná una opción válida y activa."})
        if data.get("supervisor_id") is not None and not EmpleadoLegacy.objects.filter(pk=data["supervisor_id"]).exists():
            raise serializers.ValidationError({"supervisor_id": "Seleccioná un supervisor válido."})
        return data


class EmpleadoEdicionSerializer(EmpleadoAltaSerializer):
    employee_data = EmployeeDataSerializer(required=False)
    jornada_horas = serializers.DecimalField(max_digits=4, decimal_places=2, min_value=0, max_value=24, allow_null=True, required=False)

    class Meta(EmpleadoAltaSerializer.Meta):
        fields = [field for field in EmpleadoAltaSerializer.Meta.fields if field not in {'estado', 'supervisor_id', 'fecha_egreso'}] + ['employee_data']

    def to_internal_value(self, data):
        if not isinstance(data, Mapping) or set(data) - set(self.Meta.fields):
            raise serializers.ValidationError({'detail': 'La ficha contiene campos no editables. El supervisor y el estado se gestionan por separado.'})
        return super().to_internal_value(data)

    def validate(self, data):
        # Un catálogo antiguo ya asignado puede mantenerse; no volver a asignarlo.
        changed = {key: value for key, value in data.items() if key == 'employee_data' or value != getattr(self.instance, key, None)}
        super().validate(changed)
        return data

    def to_representation(self, instance):
        from perfil.services import _display
        value = super().to_representation(instance)
        value['employee_data'] = {field['column']: _display(getattr(instance, field['column'])) for field in EXTRA_FIELDS}
        return value

    def update(self, instance, validated_data):
        from django.utils import timezone
        data = {**validated_data}
        extras = data.pop('employee_data', {})
        data.update({key: value or None for key, value in extras.items()})
        changed = []
        for key, value in data.items():
            if getattr(instance, key) != value:
                setattr(instance, key, value)
                changed.append(key)
        if changed:
            instance.actualizado_en = timezone.now()
            instance.save(update_fields=[*changed, 'actualizado_en'])
        return instance
