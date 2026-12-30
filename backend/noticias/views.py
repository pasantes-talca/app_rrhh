from usuarios.roles import has_role
from datetime import timedelta
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from core.files import private_file
from licencias.models import EmpleadoLegacy
from notificaciones.models import Notificacion
from usuarios.models import Usuario
from .models import Noticia, Feriado
from .serializers import NoticiaSerializer, FeriadoSerializer
from core.personnel_policy import can_publish_news


def _management(user):
    return has_role(user, "administrador", "recursos_humanos")


@api_view(['GET'])
def original_artwork(request, occasion):
    from django.http import HttpResponse
    from rest_framework.exceptions import ValidationError, NotFound
    from .artworks import original
    if not can_publish_news(request.user):
        raise PermissionDenied()
    try:
        response = HttpResponse(original(occasion), content_type='image/jpeg')
    except ValidationError as error:
        raise NotFound('El JPG original todavía no está disponible.') from error
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    return response


def _require_management(user):
    if not _management(user):
        raise PermissionDenied()


def _visible(user):
    queryset = Noticia.objects.filter(estado="Publicada")
    if _management(user) or can_publish_news(user):
        legacy = queryset
    else:
        employee = EmpleadoLegacy.objects.filter(pk=user.empleado_id).first() if user.empleado_id else None
        conditions = Q(visible_todos=True)
        if employee and employee.empresa_id is not None:
            conditions |= Q(empresa_id=employee.empresa_id)
        if employee and employee.sector_id is not None:
            conditions |= Q(sector_id=employee.sector_id)
        legacy = queryset.filter(conditions) if employee else queryset.none()
    from .publication import visible
    return visible(queryset, user, legacy)


def _serialize(items, *, management=False, many=False, user=None):
    from .publication import metadata
    from .design import metadata as design_metadata
    rows = list(items) if many else [items]
    publication = metadata(rows, management)
    if management and user is not None:
        readable = set(_visible(user).filter(pk__in=[item.pk for item in rows]).values_list('pk', flat=True))
        for item in rows:
            publication.setdefault(item.pk, {})['can_read'] = item.pk in readable
    return NoticiaSerializer(rows if many else items, many=many, context={'publication': publication, 'designs': design_metadata(rows)}).data


def _notify(item, actor):
    from .publication import ready, notify_due
    from tramites.models import PublicacionNoticia
    if ready():
        pub = PublicacionNoticia.objects.filter(noticia_id=item.pk).first()
        if pub:
            notify_due(pub.pk, actor.pk)
            return
    recipients = Usuario.objects.filter(activo=True).exclude(pk=actor.pk)
    if not item.visible_todos:
        conditions = Q(pk__in=[])
        if item.empresa_id is not None:
            conditions |= Q(empresa_id=item.empresa_id)
        if item.sector_id is not None:
            conditions |= Q(sector_id=item.sector_id)
        recipients = recipients.filter(empleado_id__in=EmpleadoLegacy.objects.filter(conditions).values("id"))
    from .design import content_text
    message = " ".join(content_text(item).split())[:180]
    for user_id in recipients.values_list("id", flat=True):
        Notificacion.objects.get_or_create(usuario_id=user_id, referencia_tipo="noticia", referencia_id=item.pk,
            defaults={"titulo": item.titulo, "mensaje": message, "tipo": "noticia", "leida": False, "creado_en": timezone.now()})


def _save(request, instance=None):
    from rest_framework import serializers
    from tramites.models import ConfiguracionComunicacion
    from tramites.services import ensure_ready
    ensure_ready()
    required = serializers.BooleanField().run_validation(request.data.get('requires_acknowledgement', False))
    from .publication import validate_input, save_publication
    publication = validate_input(request)
    from .design import validate_input as validate_design, pack_content
    design = validate_design(request, instance)
    serializer = NoticiaSerializer(instance, data=request.data)
    serializer.is_valid(raise_exception=True)
    from .artworks import save_for_news
    from .design import unpack
    effective_design = design if design is not None else unpack(instance.contenido)[1] if instance else None
    image_path = save_for_news(effective_design, instance, request.FILES.get('image'))
    try:
        with transaction.atomic():
            extra = {"estado": "Publicada", "publicado_por": request.user.pk}
            if instance is None:
                extra.update(creado_en=timezone.now(), fecha_publicacion=timezone.now())
            if publication is not None:
                extra.update(fecha_publicacion=publication['publish_from'], visible_todos=publication['audience_mode']=='todos',
                             empresa_id=None, sector_id=None)
            if image_path:
                extra["imagen"] = image_path
            elif instance and design is not None:
                from .artworks import is_fixed
                if is_fixed(unpack(instance.contenido)[1]) and not is_fixed(design):
                    extra['imagen'] = None
            extra['contenido'] = pack_content(serializer.validated_data['contenido'], design, instance)
            item = serializer.save(**extra)
            save_publication(item, publication)
            ConfiguracionComunicacion.objects.update_or_create(noticia_id=item.pk, defaults={'requiere_acuse': required})
            _notify(item, request.user)
    except Exception:
        if image_path:
            private_file(image_path).unlink(missing_ok=True)
        raise
    return Response(_serialize(item, management=True, user=request.user), status=200 if instance else 201)


@api_view(["GET", "POST"])
def noticias(request):
    if request.method == "GET":
        management = request.query_params.get('manage') == '1'
        if management and not can_publish_news(request.user):
            raise PermissionDenied()
        items = Noticia.objects.all() if management else _visible(request.user)
        return Response(_serialize(items.order_by('-fecha_publicacion', '-id'), management=management, many=True, user=request.user))
    if not can_publish_news(request.user):
        raise PermissionDenied("La publicación de noticias corresponde a las cuentas autorizadas por RRHH.")
    return _save(request)


@api_view(["GET"])
def destacadas(request):
    now = timezone.now()
    items = _visible(request.user).filter(fecha_publicacion__gte=now - timedelta(days=7), fecha_publicacion__lte=now).order_by("-fecha_publicacion", "-id")
    return Response(_serialize(items, many=True))


@api_view(["PUT", "DELETE"])
def detalle(request, news_id):
    if not can_publish_news(request.user):
        raise PermissionDenied("Solo las cuentas autorizadas pueden gestionar noticias.")
    item = get_object_or_404(Noticia, pk=news_id)
    if request.method == "PUT":
        return _save(request, item)
    # Se conserva la acción existente, únicamente cuando la solicita un gestor.
    from .publication import ready
    from tramites.models import PublicacionNoticia, ConfiguracionComunicacion
    with transaction.atomic():
        if ready():
            PublicacionNoticia.objects.filter(noticia_id=item.pk).delete()
        ConfiguracionComunicacion.objects.filter(noticia_id=item.pk).delete()
        item.delete()
    return Response(status=204)


@api_view(["GET"])
def imagen(request, news_id):
    management = request.query_params.get('manage') == '1'
    if management and not can_publish_news(request.user):
        raise PermissionDenied()
    item = get_object_or_404(Noticia.objects.all() if management else _visible(request.user), pk=news_id)
    if not item.imagen:
        from django.http import Http404
        raise Http404()
    response = FileResponse(private_file(item.imagen).open("rb"))
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@api_view(['GET'])
def destinatarios(request):
    if not can_publish_news(request.user):
        raise PermissionDenied()
    from core.company_scope import authorized_employees
    from core.personnel_policy import external_query
    from django.db.models import Exists, OuterRef
    from perfil.models import Empresa
    employees = authorized_employees(request.user).filter(estado__iexact='Activo').exclude(external_query())
    employees = employees.annotate(has_access=Exists(Usuario.objects.filter(empleado_id=OuterRef('pk'), activo=True)))
    companies = dict(Empresa.objects.values_list('pk', 'nombre'))
    return Response([{'id': employee.pk, 'name': employee.nombre_apellido, 'employee_number': employee.legajo,
                      'company': companies.get(employee.empresa_id), 'plaza': employee.plaza,
                      'has_access': employee.has_access}
                     for employee in employees.order_by('nombre_apellido', 'pk')])


@api_view(["GET", "POST"])
def fechas(request):
    if request.method == "GET":
        return Response(FeriadoSerializer(Feriado.objects.order_by("fecha"), many=True).data)
    _require_management(request.user)
    serializer = FeriadoSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        with transaction.atomic():
            if Feriado.objects.filter(fecha=serializer.validated_data["fecha"]).exists():
                return Response({"detail": "important_date_already_exists"}, status=409)
            item = serializer.save(creado_en=timezone.now())
    except IntegrityError:
        return Response({"detail": "important_date_already_exists"}, status=409)
    return Response(FeriadoSerializer(item).data, status=201)


@api_view(["DELETE"])
def eliminar_fecha(request, date_id):
    _require_management(request.user)
    get_object_or_404(Feriado, pk=date_id).delete()
    return Response(status=204)
