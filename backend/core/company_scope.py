"""Filtro de consulta por empresa. No sustituye RBAC ni permisos de propietario."""
from django.db.models import Q
from django.db.models.functions import Trim
from rest_framework.exceptions import PermissionDenied, ValidationError
from usuarios.roles import has_role
from .personnel_policy import external_query, limited_management, management_company_keys

PLAZAS = {"mendoza": "Mendoza", "salta": "Salta", "san_juan": "San Juan", "san_luis": "San Luis"}
REGIONS = {"cuyo": "Cuyo", "salta": "Salta"}
REGION_PLAZAS = {"cuyo": ("Mendoza", "San Juan", "San Luis"), "salta": ("Salta",)}
COMPANY_NAMES = {
    "oeste": ("Oeste",),
    "consultora": ("Consultora", "Consultora Officient", "Consultora Bakim"),
    "consultora_officient": ("Consultora Officient",),
    "consultora_bakim": ("Consultora Bakim",),
    "pcm": ("PCM",),
    # Conservar la clave de sesión anterior y admitir ambas grafías del catálogo.
    "oelsa": ("OELSA", "Oelsas"),
}


def names_query(field, company):
    query = Q()
    for key in company:
        for name in COMPANY_NAMES[key]:
            query |= Q(**{field + "__iexact": name})
    return query


def can_filter(user):
    return has_role(user, "gerencia")


def roster_filter(request):
    """Autogestión del directorio de RRHH, sin ampliar los filtros globales."""
    return bool(request and request.query_params.get('filter_context')=='roster'
                and getattr(request,'path','').rstrip('/') in {'/api/v1/employees','/api/v1/employees/export','/api/v1/company-scope'}
                and has_role(request.user,'recursos_humanos','administrador'))


def can_filter_request(request):
    return can_filter(request.user) or roster_filter(request)


def can_view_unassigned(user):
    """Sin empresa es una opción exclusiva de RRHH, dentro de su alcance."""
    return has_role(user, 'recursos_humanos') and not limited_management(user)


def company_options(request):
    """IDs reales del catálogo que tienen fichas, dentro del alcance autorizado."""
    if request is not None and hasattr(request, "_available_company_options"):
        return request._available_company_options
    from licencias.models import EmpleadoLegacy
    from perfil.models import Empresa
    rows = Empresa.objects.filter(pk__in=EmpleadoLegacy.objects.exclude(empresa_id=None).values("empresa_id"))
    if request is not None and limited_management(request.user):
        rows = rows.filter(names_query("nombre", management_company_keys(request.user)))
    choices = {str(pk): name for pk, name in rows.order_by("nombre", "pk").values_list("pk", "nombre")}
    if roster_filter(request) and can_view_unassigned(request.user):
        choices['unassigned']='Sin empresa'
    if request is not None:
        request._available_company_options = choices
    return choices


def plaza_options(request):
    """Plazas laborales existentes; nunca provincia/domicilio ni regiones inventadas."""
    if request is not None and hasattr(request, "_available_plaza_options"):
        return request._available_plaza_options
    from licencias.models import EmpleadoLegacy
    from perfil.models import Empresa
    rows = EmpleadoLegacy.objects.all() if roster_filter(request) and can_view_unassigned(request.user) else EmpleadoLegacy.objects.exclude(empresa_id=None)
    if request is not None and limited_management(request.user):
        rows = rows.filter(empresa_id__in=Empresa.objects.filter(names_query("nombre", management_company_keys(request.user))).values("pk"))
    names = rows.annotate(scope_place=Trim("plaza")).exclude(scope_place=None).exclude(scope_place="").values_list("scope_place", flat=True).order_by("scope_place").distinct()
    choices = {name.casefold(): PLAZAS.get(name.casefold().replace(" ", "_"), name) for name in names}
    if request is not None:
        request._available_plaza_options = choices
    return choices


def selected_plazas(request):
    if request is None:
        return ()
    params = request.query_params
    value = params.getlist("plazas") if "plazas" in params and hasattr(params, "getlist") else params.get("plazas", [] if roster_filter(request) else request.session.get("plazas_scope", []))
    if isinstance(value, str):
        value = value.split(",") if value else []
    if value==['']:
        value=[]
    if not can_filter_request(request):
        if params.get("plazas"):
            raise PermissionDenied("El filtro por plaza corresponde al rol Gerencia.")
        return ()
    if not isinstance(value, (list, tuple)) or any(not isinstance(key, str) for key in value):
        raise ValidationError({"plazas": "Plaza inválida."})
    choices = plaza_options(request) if value else {}
    if any(key not in choices for key in value):
        raise ValidationError({"plazas": "Plaza inválida."})
    return tuple(dict.fromkeys(value))


def selected_company(request):
    if request is None:
        return ()
    params = request.query_params
    if "companies" in params:
        value = params.getlist("companies") if hasattr(params, "getlist") else params["companies"]
    else:
        value = params.get("company", [] if roster_filter(request) else request.session.get("company_scope", []))
    if isinstance(value, str):
        value = value.split(",") if value else []
    if not can_filter_request(request):
        if params.get("company") or params.get("companies"):
            raise PermissionDenied("El filtro por empresa corresponde al rol Gerencia.")
        return ()
    # Los clientes anteriores pueden seguir consultando los grupos históricos;
    # el nuevo selector ofrece IDs reales con empleados asignados.
    if not isinstance(value, (list, tuple)) or any(not isinstance(key, str) for key in value):
        raise ValidationError({"company": "Empresa inválida."})
    dynamic = company_options(request) if any(key not in COMPANY_NAMES for key in value) else {}
    if any(key not in COMPANY_NAMES and key not in dynamic for key in value):
        raise ValidationError({"company": "Empresa inválida."})
    return tuple(dict.fromkeys(value))


def company_ids(request):
    from perfil.models import Empresa
    company = selected_company(request)
    if not company:
        return ()
    key = "_company_ids_" + "_".join(company)
    if not hasattr(request, key):
        legacy = [item for item in company if item in COMPANY_NAMES]
        ids = [int(item) for item in company if item.isdecimal()]
        lookup = Q(pk__in=ids)
        if legacy:
            lookup |= names_query("nombre", legacy)
        setattr(request, key, tuple(Empresa.objects.filter(lookup).values_list("pk", flat=True)))
    return getattr(request, key)


def selected_regions(request):
    if request is None:
        return ()
    if roster_filter(request):
        return ()
    params = request.query_params
    value = params.getlist("regions") if "regions" in params and hasattr(params, "getlist") else params.get("regions", request.session.get("region_scope", []))
    if isinstance(value, str):
        value = value.split(",") if value else []
    if value == ['']:
        value = []
    if not can_filter(request.user):
        if params.get("regions"):
            raise PermissionDenied("El filtro por región corresponde al rol Gerencia.")
        return ()
    if not isinstance(value, (list, tuple)) or any(key not in REGIONS for key in value):
        raise ValidationError({"regions": "Región inválida."})
    return tuple(dict.fromkeys(value))


def selected_plaza(request):
    if request is None:
        return ""
    if roster_filter(request):
        return ""
    value = request.query_params.get("plaza", request.session.get("plaza_scope", ""))
    if not can_filter(request.user):
        if request.query_params.get("plaza"):
            raise PermissionDenied("El filtro por plaza corresponde al rol Gerencia.")
        return ""
    if value and value not in PLAZAS:
        raise ValidationError({"plaza": "Plaza inválida."})
    return value or ""


def authorized_employees(user):
    """Alcance obligatorio de la cuenta, independiente de filtros de presentación."""
    from licencias.models import EmpleadoLegacy
    rows = EmpleadoLegacy.objects.all()
    if user is not None and limited_management(user):
        from perfil.models import Empresa
        rows = rows.filter(empresa_id__in=Empresa.objects.filter(names_query("nombre", management_company_keys(user))).values("pk"))
    return rows


def scoped_employees(request):
    rows = authorized_employees(request.user if request is not None else None)
    if selected_company(request):
        choices=Q(empresa_id__in=company_ids(request))
        if 'unassigned' in selected_company(request):
            choices |= Q(empresa_id__isnull=True)
        rows = rows.filter(choices)
    plaza = selected_plaza(request)
    if plaza:
        rows = rows.filter(plaza__iexact=PLAZAS[plaza])
    regions = selected_regions(request)
    if regions:
        places = Q()
        for region in regions:
            for name in REGION_PLAZAS[region]:
                places |= Q(plaza__iexact=name)
        rows = rows.filter(places)
    plazas = selected_plazas(request)
    if plazas:
        choices = plaza_options(request)
        places = Q()
        for plaza_key in plazas:
            places |= Q(scope_place__iexact=choices[plaza_key])
        rows = rows.annotate(scope_place=Trim("plaza")).filter(places)
    return rows


def assigned_employees(request):
    """Directorio/conteo de fichas con empresa, sin habilitar acceso al portal externo."""
    rows=scoped_employees(request)
    return rows if 'unassigned' in selected_company(request) else rows.exclude(empresa_id=None)


def operational(queryset, request, field="empleado_id"):
    # Las consultoras se conservan para horas extra, no para alertas generales,
    # licencias, vacaciones ni recibos. El cliente no puede levantar esta regla.
    external_allowed = bool(request and "/overtime" in getattr(request, "path", ""))
    if not selected_company(request) and not selected_plaza(request) and not selected_regions(request) and not selected_plazas(request) and not limited_management(request.user):
        if external_allowed:
            return queryset
        from licencias.models import EmpleadoLegacy
        excluded = EmpleadoLegacy.objects.filter(external_query()).values("pk")
        return queryset.exclude(**{field + "__in": excluded})
    employees = scoped_employees(request)
    if not external_allowed:
        employees = employees.exclude(external_query())
    employees = employees.values("pk")
    return queryset.filter(**{field + "__in": employees})


def source_employees(request):
    from empleados.models import Empleado
    from usuarios.models import Usuario
    company = selected_company(request)
    query = Empleado.objects.all()
    if not request or "/overtime" not in getattr(request, "path", ""):
        from licencias.models import EmpleadoLegacy
        from perfil.models import Empresa
        from .personnel_policy import EXTERNAL_COMPANIES
        external_names = Q()
        external_company_names = Q()
        for name in EXTERNAL_COMPANIES:
            external_names |= Q(empresa__iexact=name)
            external_company_names |= Q(nombre__iexact=name)
        external_ids = Empresa.objects.filter(external_company_names).values_list("pk", flat=True)
        external_names |= Q(empresa__in=[str(pk) for pk in external_ids])
        links = Usuario.objects.filter(empleado_id__isnull=False, empleado2_id__isnull=False)
        external_links = links.filter(empleado_id__in=EmpleadoLegacy.objects.filter(external_query()).values("pk"))
        query = query.exclude(Q(pk__in=external_links.values("empleado2_id")) | (
            ~Q(pk__in=links.values("empleado2_id")) & external_names))
    plaza = selected_plaza(request)
    regions = selected_regions(request)
    plazas = selected_plazas(request)
    restricted = request is not None and limited_management(request.user)
    if not company and not plaza and not regions and not plazas and not restricted:
        return query
    ids = company_ids(request)
    linked = Usuario.objects.filter(empleado_id__isnull=False, empleado2_id__isnull=False)
    selected = linked.filter(empleado_id__in=scoped_employees(request).values("pk"))
    # Trilay no dispone de una plaza laboral verificada: con ese filtro solo se
    # admiten vínculos explícitos con la ficha operativa; nunca usar domicilio.
    if plaza or regions or plazas or restricted:
        return query.filter(pk__in=selected.values("empleado2_id"))
    legacy = [key for key in company if key in COMPANY_NAMES]
    source_names = Q(empresa__in=[str(value) for value in ids])
    if legacy:
        source_names |= names_query("empresa", legacy)
    from perfil.models import Empresa
    for name in Empresa.objects.filter(pk__in=ids).values_list("nombre", flat=True):
        source_names |= Q(empresa__iexact=name)
    # Si hay ficha operativa vinculada, su empresa tiene prioridad sobre el texto
    # histórico. Nunca deducir empresas por nombres o legajos que pueden repetirse.
    return query.filter(Q(pk__in=selected.values("empleado2_id")) | (
        ~Q(pk__in=linked.values("empleado2_id")) & source_names))


def source_records(queryset, request, field="empleado2_id"):
    if not selected_company(request) and not selected_plaza(request) and not selected_regions(request) and not selected_plazas(request) and not limited_management(request.user):
        return queryset
    return queryset.filter(**{field + "__in": source_employees(request).values("pk")})
