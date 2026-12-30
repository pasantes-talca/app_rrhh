"""Los permisos individuales restringen el rol; nunca amplían su alcance."""
from rest_framework.exceptions import PermissionDenied
from usuarios.roles import role_names

MODULES = ("dashboard", "empleados", "licencias", "horas_extra", "sanciones", "noticias", "documentos", "estructura", "notificaciones", "ausentismo", "vacaciones", "indicadores")
ACTIONS = ("consultar", "crear", "editar", "anular", "exportar", "configurar")


def require(user, module, action="consultar", roles=None, *, personal=False):
    assigned = role_names(user)
    if "administrador" in assigned:
        return
    if roles is not None and not assigned.intersection(roles):
        raise PermissionDenied()
    if personal and module in {'licencias','vacaciones'} and action in {'consultar','crear'}:
        # Self-service belongs to every enabled employee role, even if other
        # modules have configured grants. An explicit denial still applies.
        if user.permisos_asignados.filter(modulo=module,accion=action,permitido=False).exists():
            raise PermissionDenied()
        return
    if module == 'horas_extra' and action in {'consultar', 'editar'}:
        from licencias.supervision import supervised_employee_ids
        if supervised_employee_ids(user):
            if user.permisos_asignados.filter(modulo=module, accion=action, permitido=False).exists():
                raise PermissionDenied()
            return
    if module == "noticias" and assigned.intersection({"gerencia", "recursos_humanos"}):
        # El rol habilita la gestión aunque tenga permisos de otros módulos.
        # Una restricción individual explícita sigue teniendo prioridad.
        if user.permisos_asignados.filter(modulo=module, accion=action, permitido=False).exists():
            raise PermissionDenied()
        return
    if module == "ausentismo" and assigned.intersection({"gerencia", "recursos_humanos"}) and action == "consultar":
        return
    if module == 'ausentismo' and 'recursos_humanos' in assigned and action == 'crear':
        if user.permisos_asignados.filter(modulo=module, accion=action, permitido=False).exists():
            raise PermissionDenied()
        return
    if module == "indicadores" and "gerencia" in assigned and action == "consultar":
        return
    if module == "estructura" and assigned.intersection({"gerencia", "recursos_humanos"}) and action in {"consultar", "editar", "exportar"}:
        return
    if not hasattr(user, "permisos_asignados"):
        raise PermissionDenied()
    rows = user.permisos_asignados.all()
    if rows.exists() and not rows.filter(modulo=module, accion=action, permitido=True).exists():
        raise PermissionDenied()
