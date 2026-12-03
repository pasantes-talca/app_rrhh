"""La baja laboral bloquea la aplicación sin borrar ni reactivar cuentas de Sistemas."""
from licencias.models import EmpleadoLegacy
from rest_framework.exceptions import AuthenticationFailed

INACTIVE_MESSAGE = "Fuiste dado de baja. Tu acceso al sistema está bloqueado. Contactá a Recursos Humanos."


class EmployeeInactive(AuthenticationFailed):
    default_code = "employee_inactive"

    def __init__(self):
        super().__init__({"detail": "employee_inactive", "message": INACTIVE_MESSAGE})


def employment_inactive(user):
    employee_id = getattr(user, "empleado_id", None)
    return bool(employee_id and EmpleadoLegacy.objects.filter(pk=employee_id, estado__iexact="Baja").exists())
