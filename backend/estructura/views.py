from usuarios.roles import has_role
from copy import deepcopy
from uuid import uuid4

from django.db import connection, transaction, IntegrityError
from django.http import FileResponse
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .models import OrganigramaVersion
from .services import ORGANIGRAMA, validate_chart, chart_pdf


def _can_edit(user):
    return has_role(user, "administrador", "gerencia", "recursos_humanos")


def _load():
    with connection.cursor() as cursor:
        cursor.execute("SELECT to_regclass(%s)", ["rrhh.organigrama_versiones"])
        ready = cursor.fetchone()[0] is not None
    latest = OrganigramaVersion.objects.order_by("-publicado_en", "-id").first() if ready else None
    return (deepcopy(latest.contenido) if latest else deepcopy(ORGANIGRAMA),
            latest.id if latest else "initial", latest.publicado_en if latest else None, ready)


def _view(chart, version, published, ready, user, query=""):
    areas = [{"name": area["nombre"], "color": area["color"], "icon": area["icono"],
              "manager": {"title": area["responsable"][0], "name": area["responsable"][1]},
              "teams": [{"title": title, "members": people} for title, people in area["equipos"]]}
             for area in chart["areas"]]
    leadership = [{"title": chart[key]["cargo"], "name": chart[key]["nombre"]}
                  for key in ("direccion", "operaciones")]
    people = {person["name"] for person in leadership}
    for area in areas:
        people.add(area["manager"]["name"])
        for team in area["teams"]:
            people.update(team["members"])
    if query:
        term = query.casefold()
        areas = [area for area in areas if term in " ".join([
            area["name"], *area["manager"].values(),
            *[text for team in area["teams"] for text in [team["title"], *team["members"]]],
        ]).casefold()]
    return {"leadership": leadership, "areas": areas, "total_people": len(people),
            "updated_at": published.isoformat() if published else "2026-10-08",
            "version": version, "can_edit": _can_edit(user), "editor_ready": ready}


@api_view(["GET", "PUT"])
def estructura(request):
    if request.method == "PUT" and not _can_edit(request.user):
        raise PermissionDenied()
    chart, version, published, ready = _load()
    if request.method == "PUT":
        if not ready:
            return Response({"detail": "organization_schema_required"}, status=503)
        if request.data.get("version") != version:
            return Response({"detail": "organization_version_conflict"}, status=409)
        try:
            chart = validate_chart(request.data.get("chart"))
        except (ValueError, TypeError, RecursionError) as error:
            raise ValidationError({"detail": str(error)}) from error
        published = timezone.now()
        try:
            with transaction.atomic():
                revision = OrganigramaVersion.objects.create(
                    id=uuid4().hex, anterior=version, contenido=chart,
                    publicado_por=request.user.pk, publicado_en=published)
        except IntegrityError:
            return Response({"detail": "organization_version_conflict"}, status=409)
        version = revision.id
    return Response(_view(chart, version, published, ready, request.user, request.query_params.get("q", "").strip()))


@api_view(["GET"])
def descargar(request):
    if not _can_edit(request.user):
        raise PermissionDenied()
    chart, _, published, _ = _load()
    response = FileResponse(chart_pdf(chart, published), content_type="application/pdf",
                            as_attachment=True, filename="organigrama-talca.pdf")
    response["Cache-Control"] = "private, no-store"
    return response
