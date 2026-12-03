from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from rest_framework.exceptions import ValidationError
from django.utils import timezone
from usuarios.models import Usuario
from .models import Empresa, Sector, Puesto, Jornada, PerfilPersonal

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
    value = {"username": user.usuario, "display_name": user.nombre_mostrar or
             (employee.nombre_apellido if employee else source.display_name if source else user.usuario),
             "email": user.correo or (employee.correo if employee else source.correo if source else None),
             "has_photo": bool(user.foto_perfil), "employee_id": user.empleado_id,
             "source_employee2": source is not None}
    value.update({key: getattr(employee, fields[0]) if employee else getattr(source, fields[1]) if source else None
                  for key, fields in FIELDS.items()})
    value.update({key: getattr(employee, field) if employee else None for key, field in WORK_FIELDS.items()})
    if employee is None:
        personal = PerfilPersonal.objects.filter(usuario_id=user.pk).first()
        if personal:
            value.update({key: val for key, val in personal.datos.items() if key in FIELDS})
    return value


def apply_profile(user, employee, data):
    email = data.get("email") or None
    if email and Usuario.objects.filter(correo=email).exclude(pk=user.pk).exists():
        return "email_already_used"
    if employee:
        if "employee_state" in data and data["employee_state"] != employee.estado:
            raise ValidationError({"employee_state": "La baja o reactivación debe gestionarla RRHH desde Empleados."})
        for key in ("document_number", "employee_number"):
            if not data.get(key):
                raise ValidationError({key: "Este dato es obligatorio."})
        for key in ("document_number", "employee_number", "cuil"):
            value = data.get(key)
            if value and EmpleadoLegacy.objects.filter(**{FIELDS[key][0]: value}).exclude(pk=employee.pk).exists():
                return "employee_identity_already_used"
        for key, model in (("company_id", Empresa), ("sector_id", Sector), ("position_id", Puesto), ("schedule_id", Jornada)):
            if data.get(key) and not model.objects.filter(pk=data[key], activo=True).exists():
                raise ValidationError({key: "Seleccioná una opción válida."})
        if data.get("supervisor_id") and (data["supervisor_id"] == employee.pk or not EmpleadoLegacy.objects.filter(pk=data["supervisor_id"]).exists()):
            raise ValidationError({"supervisor_id": "Seleccioná otro empleado como supervisor."})
    user.nombre_mostrar, user.correo = data["display_name"], email
    if employee:
        employee.nombre_apellido, employee.correo = user.nombre_mostrar, email
        for key, fields in FIELDS.items():
            if key in data:
                setattr(employee, fields[0], data[key] or None)
        for key, field in WORK_FIELDS.items():
            if key in data:
                setattr(employee, field, data[key])
        employee.save()
    else:
        # La ficha del Excel no se crea ni se vincula por una afirmacion del
        # usuario. Estos cambios pertenecen solo a su propio perfil personal.
        personal, _ = PerfilPersonal.objects.get_or_create(usuario_id=user.pk, defaults={"datos": {}, "actualizado_en": timezone.now()})
        personal.datos = {**personal.datos, **{key: value for key, value in data.items() if key in FIELDS}}
        personal.actualizado_en = timezone.now()
        personal.save(update_fields=["datos", "actualizado_en"])
    user.save(update_fields=["nombre_mostrar", "correo", "usuario"])
    return None
