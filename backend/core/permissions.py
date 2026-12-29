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
        if parts[0] == 'checklist':
            # Autogestión personal para toda cuenta habilitada. Las vistas filtran
            # siempre por usuario_id; no concede permisos sobre dashboard ajeno.
            return True
        module = MODULES.get(parts[0])
        if module is None:
            return True
        action = "consultar"
        if parts[-1] == 'certificate':
            action = 'consultar'
        elif any(part in {"file", "export", "pdf"} for part in parts) or parts[-1].endswith(".csv"):
            action = "exportar"
        elif request.method == "DELETE" or parts[-1] in {"delete", "clear", "state"}:
            action = "anular"
        elif request.method in {"PUT", "PATCH"} or parts[-1] in {"approve", "reject", "supervisor-resolution", "hr-resolution", "supervisor-approve", "supervisor-reject"}:
            action = "editar"
        elif request.method == "POST":
            action = "crear"
        route='/'.join(parts)
        personal=(request.method=='POST' and route in {'licenses/upload','vacations/requests'}) or (
            request.method=='GET' and (
                route in {'licenses/types', 'vacations/preview'} or
                route=='licenses' and request.query_params.get('scope')=='mine' or
                route in {'vacations/requests','vacations/calendar'} and request.query_params.get('scope')=='mine' and not request.query_params.get('employee_id') or
                route=='vacations/summary' and not request.query_params.get('employee_id')))
        require(request.user, module, action,personal=personal)
        return True
