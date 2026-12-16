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

from core.files import private_file, save_image
from licencias.models import EmpleadoLegacy
from notificaciones.models import Notificacion
from usuarios.models import Usuario
from .models import Noticia, Feriado
from .serializers import NoticiaSerializer, FeriadoSerializer
from core.personnel_policy import can_publish_news


def _management(user):
    return has_role(user, "administrador", "recursos_humanos")


def _require_management(user):
    if not _management(user):
        raise PermissionDenied()


def _visible(user):
    queryset = Noticia.objects.filter(estado="Publicada")
    if _management(user) or can_publish_news(user):
        return queryset
    employee = EmpleadoLegacy.objects.filter(pk=user.empleado_id).first() if user.empleado_id else None
    if not employee:
        return queryset.none()
    conditions = Q(visible_todos=True)
    # NULL no es una coincidencia de sector/empresa ni permite ampliar audiencia.
    if employee.empresa_id is not None:
        conditions |= Q(empresa_id=employee.empresa_id)
    if employee.sector_id is not None:
        conditions |= Q(sector_id=employee.sector_id)
    return queryset.filter(conditions)


def _notify(item, actor):
    recipients = Usuario.objects.filter(activo=True).exclude(pk=actor.pk)
    if not item.visible_todos:
        conditions = Q(pk__in=[])
        if item.empresa_id is not None:
            conditions |= Q(empresa_id=item.empresa_id)
        if item.sector_id is not None:
            conditions |= Q(sector_id=item.sector_id)
        recipients = recipients.filter(empleado_id__in=EmpleadoLegacy.objects.filter(conditions).values("id"))
    message = " ".join(item.contenido.split())[:180]
    for user_id in recipients.values_list("id", flat=True):
        Notificacion.objects.get_or_create(usuario_id=user_id, referencia_tipo="noticia", referencia_id=item.pk,
            defaults={"titulo": item.titulo, "mensaje": message, "tipo": "noticia", "leida": False, "creado_en": timezone.now()})


def _save(request, instance=None):
    from rest_framework import serializers
    from tramites.models import ConfiguracionComunicacion
    from tramites.services import ensure_ready
    ensure_ready()
    required = serializers.BooleanField().run_validation(request.data.get('requires_acknowledgement', False))
    serializer = NoticiaSerializer(instance, data=request.data)
    serializer.is_valid(raise_exception=True)
    image_path = save_image(request.FILES["image"]) if "image" in request.FILES else None
    try:
        with transaction.atomic():
            extra = {"estado": "Publicada", "publicado_por": request.user.pk}
            if instance is None:
                extra.update(creado_en=timezone.now(), fecha_publicacion=timezone.now())
            if image_path:
                extra["imagen"] = image_path
            item = serializer.save(**extra)
            ConfiguracionComunicacion.objects.update_or_create(noticia_id=item.pk, defaults={'requiere_acuse': required})
            _notify(item, request.user)
    except Exception:
        if image_path:
            private_file(image_path).unlink(missing_ok=True)
        raise
    return Response(NoticiaSerializer(item).data, status=200 if instance else 201)


@api_view(["GET", "POST"])
def noticias(request):
    if request.method == "GET":
        return Response(NoticiaSerializer(_visible(request.user).order_by("-fecha_publicacion", "-id"), many=True).data)
    if not can_publish_news(request.user):
        raise PermissionDenied("La publicación de noticias corresponde a las cuentas autorizadas por RRHH.")
    return _save(request)


@api_view(["GET"])
def destacadas(request):
    items = _visible(request.user).filter(fecha_publicacion__gte=timezone.now() - timedelta(days=7)).order_by("-fecha_publicacion", "-id")[:3]
    return Response(NoticiaSerializer(items, many=True).data)


@api_view(["PUT", "DELETE"])
def detalle(request, news_id):
    if not can_publish_news(request.user):
        raise PermissionDenied("Solo las cuentas autorizadas pueden gestionar noticias.")
    item = get_object_or_404(Noticia, pk=news_id)
    if request.method == "PUT":
        return _save(request, item)
    # Se conserva la acción existente, únicamente cuando la solicita un gestor.
    item.delete()
    return Response(status=204)


@api_view(["GET"])
def imagen(request, news_id):
    item = get_object_or_404(_visible(request.user), pk=news_id)
    if not item.imagen:
        from django.http import Http404
        raise Http404()
    response = FileResponse(private_file(item.imagen).open("rb"))
    response["Cache-Control"] = "private, no-store"
    response["X-Content-Type-Options"] = "nosniff"
    return response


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
