from usuarios.roles import has_role
from copy import deepcopy
from uuid import uuid4

from django.db import connection, transaction, IntegrityError
from django.db.models import Q, JSONField
from django.db.models.functions import Cast
from django.http import FileResponse
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .models import OrganigramaVersion
from .services import ORGANIGRAMA, LEGACY_ORGANIGRAMA, separate_mendoza_areas, validate_chart, chart_pdf
from .salta import ORGANIGRAMA_SALTA
from .references import ROOT, manifest, reference_view, same_chart, mendoza_diagram
from .layout import layout_ids, saved_layout, update_layout, apply_rectangles


SITES = {"mendoza": "Mendoza", "salta": "Salta"}


def _site(request):
    site = request.query_params.get("site")
    if site is not None:
        if site not in SITES:
            raise ValidationError({"site": "Elegí Mendoza o Salta."})
        return site
    # Solo la plaza laboral de la ficha vinculada; nunca domicilio ni nombres.
    employee_id = getattr(request.user, "empleado_id", None)
    if employee_id:
        from licencias.models import EmpleadoLegacy
        plaza = EmpleadoLegacy.objects.filter(pk=employee_id).values_list("plaza", flat=True).first()
        if (plaza or "").strip().casefold() == "salta":
            return "salta"
    return "mendoza"


def _can_edit(user):
    return has_role(user, "administrador", "gerencia", "recursos_humanos")


def _versions_ready():
    with connection.cursor() as cursor:
        cursor.execute("SELECT to_regclass(%s)", ["rrhh.organigrama_versiones"])
        return cursor.fetchone()[0] is not None


def _site_versions(site):
    # El legado almacena JSON, mientras Django genera operadores JSONB.
    # Cast de lectura compatible con ambos tipos, sin ALTER TABLE ni migración.
    versions = OrganigramaVersion.objects.annotate(site_content=Cast("contenido",output_field=JSONField()))
    if site == "mendoza":
        # Todo el historial anterior pertenece al organigrama original: Mendoza.
        return versions.filter(Q(site_content__site=site) | ~Q(site_content__has_key="site"))
    return versions.filter(site_content__site=site)


def _load(site="mendoza"):
    ready = _versions_ready()
    latest = _site_versions(site).order_by("-publicado_en", "-id").first() if ready else None
    base = ORGANIGRAMA_SALTA if site == "salta" else ORGANIGRAMA
    initial = "initial-salta" if site == "salta" else "initial"
    chart=deepcopy(latest.contenido) if latest else deepcopy(base)
    if site=='mendoza' and not chart.get('saved_layout'):
        chart=separate_mendoza_areas(chart)
    return (chart,
            latest.id if latest else initial, latest.publicado_en if latest else None, ready)


def _view(chart, version, published, ready, user, query="", site="mendoza"):
    ids=layout_ids(chart)
    def team_view(team,path):
        result={"title":team[0],"members":team[1],"layout_id":ids[path]}
        if len(team)>2 and team[2]:
            result['children']=[team_view(child,f'{path}-team-{i}') for i,child in enumerate(team[2])]
        return result

    def team_text(teams):
        for team in teams:
            yield team['title']
            yield from team['members']
            yield from team_text(team.get('children',[]))

    def members(teams):
        for team in teams:
            yield from team['members']
            yield from members(team.get('children',[]))
    areas = [{"name": area["nombre"], "color": area["color"], "icon": area["icono"],"layout_id":ids[f'area-{ai}'],
              "manager": {"title": area["responsable"][0], "name": area["responsable"][1]},
              'reports_to': area.get('reporta_a', 'operaciones'),
              'reporting_style': area.get('tipo_relacion', 'jerarquica'),
              **({'operations_link': area['vinculo_operaciones']} if 'vinculo_operaciones' in area else {}),
              "teams": [team_view(team,f'area-{ai}-team-{ti}') for ti,team in enumerate(area["equipos"])]}
             for ai,area in enumerate(chart["areas"])]
    leadership = [{"title": chart[key]["cargo"], "name": chart[key]["nombre"]}
                  for key in ("direccion", "operaciones")]
    people = {person["name"] for person in leadership}
    for area in areas:
        if area["manager"]["name"] != 'No informado':
            people.add(area["manager"]["name"])
        people.update(members(area["teams"]))
    if query:
        term = query.casefold()
        areas = [area for area in areas if term in " ".join([
            area["name"], *area["manager"].values(),
            *team_text(area["teams"]),
        ]).casefold()]
    base = ORGANIGRAMA_SALTA if site == 'salta' else ORGANIGRAMA
    matches_reference = same_chart(chart, ORGANIGRAMA_SALTA if site=='salta' else LEGACY_ORGANIGRAMA)
    layout = saved_layout(chart, site)
    return {"leadership": leadership, "areas": areas, "total_people": len(people),
            'layout_diagram':layout['diagram'], 'layout_bindings':layout['bindings'],
            'reference': reference_view(site, matches_reference),
            # El archivo aportado sigue disponible aunque RRHH publique cambios.
            # No confundir sus coordenadas con la jerarquía de esa revisión.
            **({'reference_diagram': mendoza_diagram()} if site=='mendoza' else {}),
            **({'diagram': mendoza_diagram()} if site=='mendoza' and same_chart(chart,base) else {}),
            "site": site, "site_label": SITES[site],
            "sites": [{"value": key, "label": label} for key, label in SITES.items()],
            "updated_at": published.isoformat() if published else ("2026-12-14" if site == "salta" else "2026-10-08"),
            "version": version, "can_edit": _can_edit(user), "editor_ready": ready}


@api_view(["GET", "PUT"])
def estructura(request):
    if request.method == "PUT" and not _can_edit(request.user):
        raise PermissionDenied()
    site = _site(request)
    chart, version, published, ready = _load(site)
    if request.method == "PUT":
        if not ready:
            return Response({"detail": "organization_schema_required"}, status=503)
        if request.data.get("version") != version:
            return Response({"detail": "organization_version_conflict"}, status=409)
        try:
            previous=chart
            payload=request.data.get("chart")
            chart = validate_chart(payload)
            chart['layout_ids']=layout_ids(chart,payload.get('layout_ids',{}))
            # Derivar líneas/contenido del historial. El editor visual sólo
            # puede cambiar rectángulos conocidos, con límites y sin DDL.
            chart['saved_layout']=apply_rectangles(update_layout(previous,chart,site), payload.get('layout_overrides', {}))
        except (ValueError, TypeError, RecursionError) as error:
            raise ValidationError({"detail": str(error)}) from error
        published = timezone.now()
        chart["site"] = site
        try:
            with transaction.atomic():
                revision = OrganigramaVersion.objects.create(
                    id=uuid4().hex, anterior=version, contenido=chart,
                    publicado_por=request.user.pk, publicado_en=published)
        except IntegrityError:
            return Response({"detail": "organization_version_conflict"}, status=409)
        version = revision.id
    return Response(_view(chart, version, published, ready, request.user, request.query_params.get("q", "").strip(), site))


@api_view(['PUT'])
def previsualizar(request):
    if not _can_edit(request.user):
        raise PermissionDenied()
    site = _site(request)
    previous, version, published, ready = _load(site)
    if not ready:
        return Response({'detail': 'organization_schema_required'}, status=503)
    if request.data.get('version') != version:
        return Response({'detail': 'Otra persona publicó cambios. Conservá tu borrador y revisá la versión actual.'}, status=409)
    try:
        payload = request.data.get('chart')
        chart = validate_chart(payload)
        chart['layout_ids'] = layout_ids(chart, payload.get('layout_ids', {}))
        chart['saved_layout'] = apply_rectangles(update_layout(previous, chart, site), payload.get('layout_overrides', {}))
    except (ValueError, TypeError, RecursionError) as error:
        raise ValidationError({'detail': str(error)}) from error
    # No crea versiones, auditorías ni cambia fichas al arrastrar o escribir.
    return Response(_view(chart, version, published, ready, request.user, site=site))


@api_view(["GET"])
def descargar(request):
    if not _can_edit(request.user):
        raise PermissionDenied()
    site = _site(request)
    layout = request.query_params.get('layout', 'published')
    if layout not in ('source', 'published'):
        raise ValidationError({'layout': 'Elegí la distribución del archivo o la versión publicada.'})
    chart, _, published, _ = _load(site)
    base = ORGANIGRAMA_SALTA if site == 'salta' else LEGACY_ORGANIGRAMA
    if layout=='published' or chart.get('saved_layout'):
        from .diagram import source_diagram_pdf
        document=source_diagram_pdf(saved_layout(chart,site)['diagram'],SITES[site])
    elif site=='mendoza' and (layout=='source' or same_chart(chart,ORGANIGRAMA)):
        from .diagram import source_diagram_pdf
        document=source_diagram_pdf(mendoza_diagram())
    elif layout=='source':
        document=(ROOT / f'{site}.pdf').open('rb')
    else:
        document = (ROOT / f'{site}.pdf').open('rb') if same_chart(chart, base) else chart_pdf(chart, published, SITES[site])
    response = FileResponse(document, content_type="application/pdf",
                            as_attachment=True, filename=f"organigrama-talca-{site}.pdf")
    response["Cache-Control"] = "private, no-store"
    return response


@api_view(['GET'])
def referencia(request, page):
    # Mismos permisos de consulta que el organigrama. Sin rutas ni archivos elegidos
    # por el cliente; cada página fue generada del PDF recibido y está empaquetada.
    site = _site(request)
    if not 1 <= page <= len(manifest()[site]['pages']):
        from django.http import Http404
        raise Http404()
    response = FileResponse((ROOT / f'{site}-{page}.png').open('rb'), content_type='image/png')
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    return response
