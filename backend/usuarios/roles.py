"""Unión de roles del usuario; los permisos individuales siguen restringiendo."""


def role_names(user):
    names = getattr(user, "effective_roles", None)
    return names if isinstance(names, (set, frozenset)) else {user.rol.nombre}


def has_role(user, *names):
    return bool(role_names(user).intersection(names))


def users_with_roles(queryset, *names):
    from django.db.models import Q
    additional = [name for name in names if name != "administrador"]
    return queryset.filter(Q(rol__nombre__in=names) | Q(
        roles_adicionales__rol__nombre__in=additional,
        roles_adicionales__rol__activo=True,
    )).distinct()
