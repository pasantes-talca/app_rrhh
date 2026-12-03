"""Filtro de consulta por empresa. No sustituye RBAC ni permisos de propietario."""
from django.db.models import Q
from rest_framework.exceptions import PermissionDenied, ValidationError
from usuarios.roles import has_role

COMPANIES = {"oeste": "Oeste", "consultora": "Consultora", "pcm": "PCM", "oelsa": "OELSA"}


def can_filter(user):
    return has_role(user, "administrador", "recursos_humanos", "gerencia")


def selected_company(request):
    if request is None:
        return ""
    value = request.query_params.get("company", request.session.get("company_scope", ""))
    if not can_filter(request.user):
        if request.query_params.get("company"):
            raise PermissionDenied("El filtro por empresa corresponde a RRHH y Gerencia.")
        return ""
    if value and value not in COMPANIES:
        raise ValidationError({"company": "Empresa inválida."})
    return value or ""


def company_ids(request):
    from perfil.models import Empresa
    company = selected_company(request)
    if not company:
        return ()
    key = "_company_ids_" + company
    if not hasattr(request, key):
        setattr(request, key, tuple(Empresa.objects.filter(nombre__iexact=COMPANIES[company]).values_list("pk", flat=True)))
    return getattr(request, key)


def operational(queryset, request, field="empleado_id"):
    if not selected_company(request):
        return queryset
    from licencias.models import EmpleadoLegacy
    employees = EmpleadoLegacy.objects.filter(empresa_id__in=company_ids(request)).values("pk")
    return queryset.filter(**{field + "__in": employees})


def source_employees(request):
    from empleados.models import Empleado
    from licencias.models import EmpleadoLegacy
    from usuarios.models import Usuario
    company = selected_company(request)
    query = Empleado.objects.all()
    if not company:
        return query
    ids = company_ids(request)
    linked = Usuario.objects.filter(empleado_id__isnull=False, empleado2_id__isnull=False)
    selected = linked.filter(empleado_id__in=EmpleadoLegacy.objects.filter(empresa_id__in=ids).values("pk"))
    source_names = Q(empresa__iexact=COMPANIES[company]) | Q(empresa__in=[str(value) for value in ids])
    # Si hay ficha operativa vinculada, su empresa tiene prioridad sobre el texto
    # histórico. Nunca deducir empresas por nombres o legajos que pueden repetirse.
    return query.filter(Q(pk__in=selected.values("empleado2_id")) | (
        ~Q(pk__in=linked.values("empleado2_id")) & source_names))


def source_records(queryset, request, field="empleado2_id"):
    if not selected_company(request):
        return queryset
    return queryset.filter(**{field + "__in": source_employees(request).values("pk")})
