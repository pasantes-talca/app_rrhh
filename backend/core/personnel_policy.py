"""Acuerdos de RRHH. Las identidades autorizadas se configuran, no se adivinan."""
from django.conf import settings
from django.db.models import Q
from usuarios.roles import has_role

EXTERNAL_COMPANIES = ("Consultora Officient", "Consultora Bakim")


def named_user(user, setting):
    return (getattr(user, "usuario", "") or "").casefold() in {
        name.casefold() for name in getattr(settings, setting, ())
    }


def can_publish_news(user):
    # RRHH y Gerencia gestionan comunicaciones; se conserva la delegación nominal.
    return has_role(user, "administrador", "recursos_humanos", "gerencia") or named_user(user, "NEWS_PUBLISHERS")


def limited_management(user):
    return named_user(user, "WEST_ONLY_MANAGEMENT_USERS") or named_user(user, "LIMITED_MANAGEMENT_USERS") or (
        has_role(user, "gerencia") and not has_role(user, "recursos_humanos", "administrador")
    )


def management_company_keys(user):
    """Límite obligatorio, aun con otro rol o sin selección del cliente."""
    # La lista histórica WEST_ONLY también incluye Oelsas desde el 15/12.
    # Se conserva su nombre para no invalidar la configuración del servidor.
    return ("oeste", "oelsa") if limited_management(user) else ()


def external_query(field="empresa_id"):
    from perfil.models import Empresa
    names = Q()
    for name in EXTERNAL_COMPANIES:
        names |= Q(nombre__iexact=name)
    return Q(**{field + "__in": Empresa.objects.filter(names).values("pk")})


def external_employee(user):
    from licencias.models import EmpleadoLegacy
    from empleados.models import Empleado
    if getattr(user, "empleado_id", None):
        master = EmpleadoLegacy.objects.filter(pk=user.empleado_id)
        # Una empresa maestra informada prevalece sobre el dato de origen.
        # Si todavía no fue clasificada, no dejar pasar una consultora conocida.
        if master.exclude(empresa_id=None).exists():
            return master.filter(external_query()).exists()
    # Solo un vínculo explícito con Trilay. Nunca deducir identidad por nombre.
    if getattr(user, "empleado2_id", None):
        from perfil.models import Empresa
        names = Q()
        for name in EXTERNAL_COMPANIES:
            names |= Q(empresa__iexact=name)
        company_names = Q()
        for name in EXTERNAL_COMPANIES:
            company_names |= Q(nombre__iexact=name)
        ids = Empresa.objects.filter(company_names).values_list("pk", flat=True)
        return Empleado.objects.filter(pk=user.empleado2_id).filter(names | Q(empresa__in=[str(pk) for pk in ids])).exists()
    return False


def external_user_ids(users):
    """Misma precedencia de external_employee, en lote para el listado administrativo."""
    from licencias.models import EmpleadoLegacy
    from empleados.models import Empleado
    from perfil.models import Empresa
    users = list(users)
    company_names = Q()
    for name in EXTERNAL_COMPANIES:
        company_names |= Q(nombre__iexact=name)
    companies = set(Empresa.objects.filter(company_names).values_list('pk', flat=True))
    masters = dict(EmpleadoLegacy.objects.filter(pk__in=[u.empleado_id for u in users if u.empleado_id])
                   .values_list('pk', 'empresa_id'))
    fallback = [u.empleado2_id for u in users if u.empleado2_id and masters.get(u.empleado_id) is None]
    names = {name.casefold() for name in EXTERNAL_COMPANIES} | {str(pk) for pk in companies}
    sources = {pk for pk, company in Empleado.objects.filter(pk__in=fallback).values_list('pk', 'empresa')
               if (company or '').casefold() in names}
    return {u.pk for u in users if (masters[u.empleado_id] in companies if masters.get(u.empleado_id) is not None
                                    else u.empleado2_id in sources)}
