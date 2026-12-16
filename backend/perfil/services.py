from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from rest_framework.exceptions import ValidationError
from django.utils import timezone
from usuarios.models import Usuario
from .models import Empresa, Sector, Puesto, Jornada, PerfilPersonal
from .columns import EXTRA_FIELDS, EDITABLE_EXTRA

# API -> ficha operativa / origen Trilay. Nunca se escribe en empleados_trilay.
FIELDS = {
    "phone": ("telefono", "telefono"), "birth_date": ("fecha_nacimiento", "fecha_nacimiento"),
    "gender": ("genero", "sexo"), "address": ("domicilio", "domicilio"),
    "province": ("provincia", "provincia"), "postal_code": ("codigo_postal", "codigo_postal"),
    "driver_license": ("licencia_conducir", "licencia_conducir"), "document_number": ("dni", "numero_documento"),
    "cuil": ("cuil", "cuil"), "employee_number": ("legajo", "numero_legajo"),
    "start_date": ("fecha_ingreso", "fecha_ingreso"),
}
WORK_FIELDS = {"company_id": "empresa_id", "sector_id": "sector_id", "position_id": "puesto_id",
               "supervisor_id": "supervisor_id", "schedule_id": "jornada_id", "workday_hours": "jornada_horas",
               "employee_state": "estado"}


def profile_view(user, employee=None, source=None):
    if employee is None and user.empleado_id:
        employee = EmpleadoLegacy.objects.filter(pk=user.empleado_id).first()
    if source is None and user.empleado2_id:
        source = Empleado.objects.filter(pk=user.empleado2_id).first()
    value = {"username": user.usuario, "display_name": employee.nombre_apellido if employee else user.nombre_mostrar or
             (source.display_name if source else user.usuario),
             "email": employee.correo if employee else user.correo or (source.correo if source else None),
             "has_photo": bool(user.foto_perfil), "employee_id": user.empleado_id,
             "source_employee2": source is not None}
    value.update({key: getattr(employee, fields[0]) if employee else getattr(source, fields[1]) if source else None
                  for key, fields in FIELDS.items()})
    value.update({key: getattr(employee, field) if employee else None for key, field in WORK_FIELDS.items()})
    value['employee_data'] = {field['column']: _display(getattr(employee, field['column'])) if employee else None
                              for field in EXTRA_FIELDS}
    if employee is None:
        personal = PerfilPersonal.objects.filter(usuario_id=user.pk).first()
        if personal:
            value.update({key: val for key, val in personal.datos.items() if key in FIELDS})
            value['employee_data'].update({key: val for key, val in personal.datos.get('employee_data', {}).items() if key in EDITABLE_EXTRA})
    return value


def validate_profile(user, employee, data):
    email = data.get("email", employee.correo if employee else user.correo) or None
    if email and Usuario.objects.filter(correo=email).exclude(pk=user.pk).exists():
        return "email_already_used"
    if employee:
        if "employee_state" in data and data["employee_state"] != employee.estado:
            raise ValidationError({"employee_state": "La baja o reactivación debe gestionarla RRHH desde Empleados."})
        if 'document_number' in data and not data['document_number']:
            raise ValidationError({'document_number': 'Este dato es obligatorio.'})
        for key in ("document_number", "employee_number", "cuil"):
            value = data.get(key)
            if value and EmpleadoLegacy.objects.filter(**{FIELDS[key][0]: value}).exclude(pk=employee.pk).exists():
                return "employee_identity_already_used"
        for key, model in (("company_id", Empresa), ("sector_id", Sector), ("position_id", Puesto), ("schedule_id", Jornada)):
            if data.get(key) and data[key] != getattr(employee, WORK_FIELDS[key]) and not model.objects.filter(pk=data[key], activo=True).exists():
                raise ValidationError({key: "Seleccioná una opción válida."})
        if data.get("supervisor_id") and (data["supervisor_id"] == employee.pk or not EmpleadoLegacy.objects.filter(pk=data["supervisor_id"]).exists()):
            raise ValidationError({"supervisor_id": "Seleccioná otro empleado como supervisor."})
        if data.get('supervisor_id') and data['supervisor_id'] != employee.supervisor_id:
            # Serializar la validación y escritura del grafo dentro de la
            # transacción del perfil; también impide ciclos indirectos.
            graph = dict(EmpleadoLegacy.objects.select_for_update().order_by('pk').values_list('pk', 'supervisor_id'))
            seen, current = {employee.pk}, data['supervisor_id']
            while current:
                if current in seen:
                    raise ValidationError({'supervisor_id': 'Esta asignación generaría una relación circular de supervisión.'})
                seen.add(current)
                current = graph.get(current)
    return None


def apply_profile(user, employee, data):
    conflict = validate_profile(user, employee, data)
    if conflict:
        return conflict
    email = data.get("email", employee.correo if employee else user.correo) or None
    user.nombre_mostrar, user.correo = data["display_name"], email
    if employee:
        employee.nombre_apellido, employee.correo = user.nombre_mostrar, email
        for key, fields in FIELDS.items():
            if key in data:
                setattr(employee, fields[0], data[key] or None)
        for key, field in WORK_FIELDS.items():
            if key in data:
                setattr(employee, field, data[key])
        for column, value in data.get('employee_data', {}).items():
            setattr(employee, column, value or None)
        # No sobrescribir otras columnas con una instancia cargada antes de un cambio concurrente.
        changed = ['nombre_apellido', 'correo']
        changed += [fields[0] for key, fields in FIELDS.items() if key in data]
        changed += [field for key, field in WORK_FIELDS.items() if key in data]
        changed += list(data.get('employee_data', {}))
        employee.actualizado_en = timezone.now()
        employee.save(update_fields=[*dict.fromkeys(changed), 'actualizado_en'])
    else:
        # La ficha del Excel no se crea ni se vincula por una afirmacion del
        # usuario. Estos cambios pertenecen solo a su propio perfil personal.
        personal, _ = PerfilPersonal.objects.get_or_create(usuario_id=user.pk, defaults={"datos": {}, "actualizado_en": timezone.now()})
        personal.datos = {**personal.datos, **{key: value for key, value in data.items() if key in FIELDS}}
        personal.datos['employee_data'] = {**personal.datos.get('employee_data', {}), **data.get('employee_data', {})}
        personal.actualizado_en = timezone.now()
        personal.save(update_fields=["datos", "actualizado_en"])
    user.save(update_fields=["nombre_mostrar", "correo", "usuario"])
    return None


def _display(value):
    if value is None:
        return None
    return value.isoformat() if hasattr(value, 'isoformat') else str(value)
