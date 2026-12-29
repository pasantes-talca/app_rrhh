from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Notificacion, TareaChecklist
from .destinations import destination
from usuarios.roles import has_role
from core.access import require
from rest_framework.exceptions import PermissionDenied
from django.db.models import Q
from perfil.notifications import profile_notice_employee_ids
from tramites.models import NotificacionOculta
from . import inbox


def _visible(user):
    rows = Notificacion.objects.filter(usuario_id=user.id)
    from empleados.notifications import EMPLOYEE_NOTICE, HR_NOTICE, hr_notice_scope
    rows = rows.exclude(Q(tipo=HR_NOTICE) & (~Q(referencia_id__in=hr_notice_scope(user).values('pk')) | Q(referencia_id=None)))
    rows = rows.exclude(Q(tipo=EMPLOYEE_NOTICE) & ~Q(referencia_id=user.empleado_id))
    from noticias.views import _visible as visible_news
    # Una exclusión o finalización también retira el texto del aviso anterior.
    rows = rows.exclude(Q(referencia_tipo='noticia') & ~Q(referencia_id__in=visible_news(user).values('pk')))
    from integraciones.notifications import NEW_EMPLOYEE, notice_employee_scope
    rows = rows.exclude((Q(tipo=NEW_EMPLOYEE) | Q(referencia_tipo=NEW_EMPLOYEE)) & (
        ~Q(referencia_id__in=notice_employee_scope(user).values('pk')) | Q(referencia_id__isnull=True)))
    try:
        if not has_role(user, 'recursos_humanos'):
            raise PermissionDenied()
        require(user, 'empleados', roles={'recursos_humanos'})
    except PermissionDenied:
        rows = rows.exclude(tipo__in=['cambio_perfil_rrhh', 'tramite_rrhh'])
    else:
        scope = profile_notice_employee_ids(user)
        if scope is not None:
            from tramites.models import Tramite
            from tramites.services import tables_ready
            rows = rows.exclude(Q(tipo='tramite_rrhh') & ~Q(referencia_id__in=Tramite.objects.filter(empleado_id__in=scope).values('pk'))) if tables_ready() else rows.exclude(tipo='tramite_rrhh')
            rows = rows.exclude(Q(tipo='cambio_perfil_rrhh') & (
                ~Q(referencia_id__in=scope) | Q(referencia_id__isnull=True)))
    return rows


def _notification(item,user):
    target=destination(item,user)
    return {"id": item.id, "title": item.titulo, "message": item.mensaje, "kind": item.tipo, "read": item.leida, "created_at": item.creado_en,
            "target_url":target['url'] if target else None,"target_label":target['label'] if target else None}


def _task(item):
    return {"id": item.id, "description": item.descripcion, "completed": item.completada, "created_at": item.creado_en, "completed_at": item.completado_en}


class TaskInput(serializers.Serializer):
    description = serializers.CharField(min_length=1, max_length=250)


@api_view(["GET"])
def listar(request):
    rows = _visible(request.user)
    if request.query_params.get('view') == 'bell' and inbox.ready():
        rows = rows.exclude(pk__in=inbox.hidden_ids(request.user))
    rows = rows.order_by("-creado_en", "-pk")[:100]
    return Response([_notification(row,request.user) for row in rows])


class HistoryInput(serializers.Serializer):
    page = serializers.IntegerField(min_value=1, max_value=1000000, default=1)
    state = serializers.ChoiceField(choices=['all', 'unread', 'read'], default='all')


@api_view(['GET'])
def historial(request):
    payload = HistoryInput(data=request.query_params)
    payload.is_valid(raise_exception=True)
    page, state = payload.validated_data['page'], payload.validated_data['state']
    visible = _visible(request.user)
    unread = visible.filter(leida=False).count()
    rows = visible if state == 'all' else visible.filter(leida=state == 'read')
    count, size = rows.count(), 20
    items = list(rows.order_by('-creado_en', '-pk')[(page-1)*size:page*size])
    available = inbox.ready()
    hidden = set(inbox.hidden_ids(request.user).filter(notificacion_id__in=[item.pk for item in items])) if available else set()
    return Response({
        'items': [{**_notification(item, request.user), 'hidden_in_bell': item.pk in hidden} for item in items],
        'count': count, 'page': page, 'page_size': size, 'unread_count': unread,
    })


@api_view(['POST'])
def ocultar(request, notification_id):
    if not _visible(request.user).filter(pk=notification_id).exists():
        return Response(status=status.HTTP_404_NOT_FOUND)
    inbox.ensure_ready()
    NotificacionOculta.objects.get_or_create(usuario_id=request.user.pk, notificacion_id=notification_id)
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['POST'])
def restaurar(request, notification_id):
    if not _visible(request.user).filter(pk=notification_id).exists():
        return Response(status=status.HTTP_404_NOT_FOUND)
    inbox.ensure_ready()
    NotificacionOculta.objects.filter(usuario_id=request.user.pk, notificacion_id=notification_id).delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["POST"])
def marcar_leida(request, notification_id):
    rows = _visible(request.user).filter(pk=notification_id)
    if not rows.exists():
        return Response(status=status.HTTP_404_NOT_FOUND)
    rows.filter(leida=False).update(leida=True, leida_en=timezone.now())
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["POST"])
def marcar_todas(request):
    _visible(request.user).filter(leida=False).update(leida=True, leida_en=timezone.now())
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET", "POST"])
def checklist(request):
    if request.method == "GET":
        rows = TareaChecklist.objects.filter(usuario_id=request.user.id).order_by("completada", "-creado_en")
        return Response([_task(row) for row in rows])
    payload = TaskInput(data=request.data)
    payload.is_valid(raise_exception=True)
    row = TareaChecklist.objects.create(usuario_id=request.user.id, descripcion=payload.validated_data["description"].strip(), completada=False, creado_en=timezone.now())
    return Response(_task(row), status=status.HTTP_201_CREATED)


@api_view(["POST"])
def alternar_tarea(request, task_id):
    row = TareaChecklist.objects.filter(pk=task_id, usuario_id=request.user.id).first()
    if not row:
        return Response({"detail": "task_not_found"}, status=status.HTTP_404_NOT_FOUND)
    row.completada = not row.completada
    row.completado_en = timezone.now() if row.completada else None
    row.save(update_fields=["completada", "completado_en"])
    return Response(_task(row))


@api_view(["DELETE"])
def eliminar_tarea(request, task_id):
    deleted, _ = TareaChecklist.objects.filter(pk=task_id, usuario_id=request.user.id).delete()
    return Response(status=status.HTTP_204_NO_CONTENT if deleted else status.HTTP_404_NOT_FOUND)
