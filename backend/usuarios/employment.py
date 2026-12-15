"""La baja laboral bloquea la aplicación sin borrar ni reactivar cuentas de Sistemas."""
from licencias.models import EmpleadoLegacy
from rest_framework.exceptions import AuthenticationFailed

INACTIVE_MESSAGE = "Fuiste dado de baja. Tu acceso al sistema está bloqueado. Contactá a Recursos Humanos."
PAUSED_MESSAGE = "Tu ficha de empleado está inactiva. No tenés acceso al sistema. Contactá a Recursos Humanos."
EXTERNAL_MESSAGE = "El personal de consultoras externas no tiene acceso a este portal. Contactá a Recursos Humanos."


class ExternalEmployee(AuthenticationFailed):
    default_code = "external_employee"

    def __init__(self):
        super().__init__({"detail": "external_employee", "message": EXTERNAL_MESSAGE})


class EmployeeInactive(AuthenticationFailed):
    default_code = "employee_inactive"

    def __init__(self, user=None):
        super().__init__({"detail": "employee_inactive", "message": employment_message(user)})


def employment_inactive(user):
    employee_id = getattr(user, "empleado_id", None)
    return bool(employee_id and EmpleadoLegacy.objects.filter(pk=employee_id, estado__iregex=r"^(Baja|Dado de baja|Inactivo)$").exists())


def employment_message(user):
    employee_id = getattr(user,"empleado_id",None)
    return PAUSED_MESSAGE if employee_id and EmpleadoLegacy.objects.filter(pk=employee_id,estado__iexact="Inactivo").exists() else INACTIVE_MESSAGE
