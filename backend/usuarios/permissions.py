from rest_framework.permissions import BasePermission
from .roles import role_names
from core.permissions import BusinessPermissions


class TieneRol(BasePermission):
    roles: set[str] = set()

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and role_names(request.user).intersection(self.roles)
                    and BusinessPermissions().has_permission(request, view))


class GestionPersonas(TieneRol):
    roles = {"administrador", "recursos_humanos", "gerencia"}
