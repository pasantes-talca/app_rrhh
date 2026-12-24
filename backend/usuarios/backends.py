from .models import Usuario
from .passwords import verify_password
from .employee_link import resolve_employee_link


class LegacyPasswordBackend:
    def authenticate(self, request, username=None, password=None, **kwargs):
        if not username or not password:
            return None
        try:
            user = Usuario.objects.select_related("rol").prefetch_related("permisos_asignados").get(usuario__iexact=username.strip(), activo=True)
        except Usuario.DoesNotExist:
            return None
        return resolve_employee_link(user) if verify_password(user.password, password) else None

    def get_user(self, user_id):
        try:
            return resolve_employee_link(Usuario.objects.select_related("rol").prefetch_related("permisos_asignados").get(pk=user_id, activo=True))
        except Usuario.DoesNotExist:
            return None
