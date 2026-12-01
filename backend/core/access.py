"""Los permisos individuales restringen el rol; nunca amplían su alcance."""
from rest_framework.exceptions import PermissionDenied

MODULES = ("dashboard", "empleados", "licencias", "horas_extra", "sanciones", "noticias", "documentos", "estructura", "notificaciones", "ausentismo", "vacaciones", "indicadores")
ACTIONS = ("consultar", "crear", "editar", "anular", "exportar", "configurar")


def require(user, module, action="consultar", roles=None):
    role = user.rol.nombre
    if role == "administrador":
        return
    if roles is not None and role not in roles:
        raise PermissionDenied()
    if module == "ausentismo" and role in {"gerencia", "recursos_humanos"} and action == "consultar":
        return
    if module == "indicadores" and role == "gerencia" and action == "consultar":
        return
    if module == "estructura" and role == "gerencia" and action in {"consultar", "editar", "exportar"}:
        return
    if not hasattr(user, "permisos_asignados"):
        raise PermissionDenied()
    rows = user.permisos_asignados.all()
    if rows.exists() and not rows.filter(modulo=module, accion=action, permitido=True).exists():
        raise PermissionDenied()
