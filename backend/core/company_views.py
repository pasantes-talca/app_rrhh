from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from .company_scope import COMPANIES, can_filter, selected_company


class CompanySelection(serializers.Serializer):
    company = serializers.ChoiceField(choices=["", *COMPANIES], allow_blank=True)


@api_view(["GET", "POST"])
def company_scope(request):
    if not can_filter(request.user):
        raise PermissionDenied()
    if request.method == "POST":
        data = CompanySelection(data=request.data)
        data.is_valid(raise_exception=True)
        request.session["company_scope"] = data.validated_data["company"]
    return Response({"selected": selected_company(request),
                     "companies": [{"value": key, "label": label} for key, label in COMPANIES.items()]})
