from rest_framework.permissions import BasePermission
from .access import require

MODULES = {"employees": "empleados", "vacations": "vacaciones", "licenses": "licencias", "absence": "ausentismo",
    "overtime": "horas_extra", "news": "noticias", "important-dates": "noticias", "sanctions": "sanciones",
    "documents": "documentos", "organization": "estructura", "indicators": "indicadores", "dashboard": "dashboard",
    "notifications": "notificaciones", "checklist": "dashboard"}


class BusinessPermissions(BasePermission):
    """Filtro individual común; cada vista conserva su control de rol y propietario."""
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        parts = request.path.removeprefix("/api/v1/").strip("/").split("/")
        if getattr(request.user, "debe_cambiar_password", False) and parts[0] not in {"auth", "profile"}:
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied("Cambiá tu contraseña temporal desde Mi perfil antes de continuar.")
        module = MODULES.get(parts[0])
        if module is None:
            return True
        action = "consultar"
        if any(part in {"file", "export", "pdf"} for part in parts) or parts[-1].endswith(".csv"):
            action = "exportar"
        elif request.method == "DELETE" or parts[-1] in {"delete", "clear", "state"}:
            action = "anular"
        elif request.method in {"PUT", "PATCH"} or parts[-1] in {"approve", "reject", "supervisor-resolution", "hr-resolution"}:
            action = "editar"
        elif request.method == "POST":
            action = "crear"
        require(request.user, module, action)
        return True
