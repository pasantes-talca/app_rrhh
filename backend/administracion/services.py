from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from .models import Configuracion, SesionUsuario
from usuarios.roles import role_names
from core.personnel_policy import external_employee


def admin(user):
    if user.rol.nombre != "administrador":
        raise PermissionDenied()


def editable(user, actor):
    return user.pk != actor.pk and not user.cuenta_protegida and user.rol.nombre != "administrador"


def can_reset_password(user, actor, external=None):
    # Proteger roles/datos no debe impedir recuperar el acceso de una persona.
    # Las cuentas técnicas de administración conservan su protección; la propia
    # contraseña se cambia desde Mi perfil, verificando la contraseña actual.
    return (actor.rol.nombre == 'administrador' and user.pk != actor.pk
            and user.rol.nombre != 'administrador' and not (external_employee(user) if external is None else external))


def user_view(user, actor, external=None):
    return {"id": user.pk, "username": user.usuario, "display_name": user.nombre_mostrar, "email": user.correo,
        "employee_id": user.empleado_id, "role_id": user.rol_id, "role": user.rol.nombre, "active": user.activo,
        "protected": user.cuenta_protegida, "editable": editable(user, actor), "last_access": user.last_login,
        "roles": sorted(role_names(user)), "can_reset_password": can_reset_password(user, actor, external)}


def config_int(key, default):
    item = Configuracion.objects.filter(pk=key).first()
    try:
        return int(item.valor) if item else default
    except ValueError:
        return default


def close_user_sessions(user_id, actor_id, reason, except_id=None):
    rows = SesionUsuario.objects.filter(usuario_id=user_id, cerrada_en__isnull=True)
    if except_id:
        rows = rows.exclude(pk=except_id)
    rows.update(cerrada_en=timezone.now(), cerrada_por=actor_id, motivo_cierre=reason)
