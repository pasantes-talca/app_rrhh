from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from .company_scope import (COMPANY_NAMES, PLAZAS, REGIONS, REGION_PLAZAS, can_filter,
                            selected_company, selected_plaza, selected_regions, selected_plazas,
                            company_options, plaza_options, company_ids, roster_filter)
from .personnel_policy import limited_management, management_company_keys


class CompanySelection(serializers.Serializer):
    company = serializers.CharField(allow_blank=True, required=False, max_length=100)
    companies = serializers.ListField(child=serializers.CharField(max_length=100), max_length=100, required=False)
    plaza = serializers.ChoiceField(choices=["", *PLAZAS], allow_blank=True, required=False)
    regions = serializers.ListField(child=serializers.ChoiceField(choices=list(REGIONS)), max_length=2, required=False)
    plazas = serializers.ListField(child=serializers.CharField(max_length=200), max_length=200, required=False)

    def validate(self, attrs):
        if not attrs or ("company" in attrs and "companies" in attrs):
            raise serializers.ValidationError("Indicá companies o company, no ambos.")
        if "plazas" in attrs and ("regions" in attrs or "plaza" in attrs):
            raise serializers.ValidationError("Indicá plazas sin combinar formatos anteriores.")
        request = self.context["request"]
        choices = company_options(request)
        selected = attrs.get("companies", [attrs["company"]] if attrs.get("company") else [])
        if any(key not in COMPANY_NAMES and key not in choices for key in selected):
            raise serializers.ValidationError({"companies": "Empresa inválida."})
        if "plazas" in attrs and any(key not in plaza_options(request) for key in attrs["plazas"]):
            raise serializers.ValidationError({"plazas": "Plaza inválida."})
        return attrs


@api_view(["GET", "POST"])
def company_scope(request):
    if request.query_params.get('filter_context')=='roster':
        if not roster_filter(request) or request.method!='GET':
            raise PermissionDenied()
        from .access import require
        require(request.user,'empleados','consultar')
        return Response({'selected':[], 'selected_plazas':[],
                         'companies':[{'value':key,'label':label} for key,label in company_options(request).items()],
                         'plazas':[{'value':key,'label':label} for key,label in plaza_options(request).items()]})
    if not can_filter(request.user):
        raise PermissionDenied()
    modern = request.query_params.get("filter_version") == "plazas"
    if request.method == "GET" and isinstance(request.session.get("company_scope"), str):
        previous = request.session["company_scope"]
        request.session["company_scope"] = [previous] if previous in COMPANY_NAMES or previous in company_options(request) else []
    if request.method == "GET" and limited_management(request.user):
        allowed = {*management_company_keys(request.user), *company_options(request)}
        request.session["company_scope"] = [key for key in request.session.get("company_scope", []) if key in allowed]
    if request.method == "GET" and modern:
        if any(key in COMPANY_NAMES for key in request.session.get("company_scope", [])):
            request.session["company_scope"] = [str(pk) for pk in company_ids(request)]
        available = company_options(request)
        request.session["company_scope"] = [key for key in request.session.get("company_scope", []) if key in available]
        choices = plaza_options(request)
        if "plazas_scope" not in request.session:
            previous = request.session.get("plaza_scope", "")
            names = [PLAZAS[previous]] if previous in PLAZAS else [name for region in request.session.get("region_scope", []) for name in REGION_PLAZAS.get(region, ())]
            request.session["plazas_scope"] = [name.casefold() for name in names if name.casefold() in choices]
        request.session.pop("region_scope", None)
        request.session.pop("plaza_scope", None)
        request.session["plazas_scope"] = [key for key in request.session.get("plazas_scope", []) if key in choices]
    if request.method == "GET" and request.query_params.get("filter_version") == "regions":
        previous = request.session.pop("plaza_scope", "")
        if previous in PLAZAS:
            request.session["region_scope"] = ["salta" if previous == "salta" else "cuyo"]
    if request.method == "POST":
        data = CompanySelection(data=request.data, context={"request": request})
        data.is_valid(raise_exception=True)
        values = data.validated_data
        selection = values.get("companies", [values["company"]] if values.get("company") else [])
        if limited_management(request.user) and any(key not in {*management_company_keys(request.user), *company_options(request)} for key in selection):
            raise PermissionDenied("La empresa seleccionada está fuera de tu alcance autorizado.")
        if "companies" in values or "company" in values:
            request.session["company_scope"] = values.get("companies", values.get("company", ""))
        if "plaza" in values:
            request.session["plaza_scope"] = values["plaza"]
            request.session.pop("plazas_scope", None)
        if "regions" in values:
            request.session["region_scope"] = values["regions"]
            request.session.pop("plaza_scope", None)
            request.session.pop("plazas_scope", None)
        if "plazas" in values:
            request.session["plazas_scope"] = list(dict.fromkeys(values["plazas"]))
            request.session.pop("region_scope", None)
            request.session.pop("plaza_scope", None)
    companies = company_options(request)
    return Response({"selected": selected_company(request),
                     "companies": [{"value": key, "label": label} for key, label in companies.items()],
                     "selected_regions": selected_regions(request),
                     "regions": [{"value": key, "label": label} for key, label in REGIONS.items()],
                     "selected_plazas": selected_plazas(request),
                     "selected_plaza": selected_plaza(request),
                     "plazas": [{"value": key, "label": label} for key, label in plaza_options(request).items()]})
