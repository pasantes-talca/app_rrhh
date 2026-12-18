from pathlib import Path
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import FileResponse, Http404
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from core.files import private_file, save_image
from core.audit import record
from licencias.models import EmpleadoLegacy
from usuarios.models import Usuario
from .models import Empresa, Sector, Puesto, Jornada
from .serializers import PerfilSerializer, ProfileCorrectionInput
from .services import profile_view, apply_profile
from .columns import EXTRA_FIELDS
from .notifications import notify_profile_changes


@api_view(["GET", "PUT"])
def perfil(request):
    if request.method == "GET":
        return Response(profile_view(request.user))
    serializer = PerfilSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    try:
        with transaction.atomic():
            user = Usuario.objects.select_for_update().get(pk=request.user.pk)
            employee = EmpleadoLegacy.objects.select_for_update().filter(pk=user.empleado_id).first() if user.empleado_id else None
            from .policy import ensure_fill_only
            ensure_fill_only(profile_view(user, employee), serializer.validated_data)
            if settings.PROFILE_REVIEW_REQUIRED:
                from tramites.services import propose_profile
                item = propose_profile(request, user, employee, serializer.validated_data)
                value = profile_view(user, employee)
                value.update(pending_review=bool(item), change_request_id=item.pk if item else None)
                return Response(value, status=202 if item else 200)
            before = profile_view(user, employee)
            conflict = apply_profile(user, employee, serializer.validated_data)
            if conflict:
                return Response({"detail": conflict}, status=409)
            record(request, "perfil", "perfil_actualizado", user.pk)
            notify_profile_changes(user, before, profile_view(user, employee))
    except IntegrityError:
        return Response({"detail": "profile_identity_conflict"}, status=409)
    return Response(profile_view(user, employee))


@api_view(['POST'])
def solicitar_correccion(request):
    payload = ProfileCorrectionInput(data=request.data)
    payload.is_valid(raise_exception=True)
    from .policy import correction_data
    from tramites.services import propose_profile
    try:
        with transaction.atomic():
            user = Usuario.objects.select_for_update().get(pk=request.user.pk)
            employee = EmpleadoLegacy.objects.select_for_update().filter(pk=user.empleado_id).first() if user.empleado_id else None
            before = profile_view(user, employee)
            data = correction_data(before, payload.validated_data['field'], payload.validated_data['value'])
            item = propose_profile(request, user, employee, data, reason=payload.validated_data['reason'])
            if not item:
                raise ValidationError({'value': 'El valor propuesto es igual al dato vigente.'})
            # Una solicitud no escribe la ficha ni habilita edición general.
            return Response({'id': item.pk, 'status': item.estado}, status=201)
    except IntegrityError:
        return Response({'detail': 'profile_identity_conflict'}, status=409)


@api_view(["GET"])
def catalogos(request):
    employee = EmpleadoLegacy.objects.filter(pk=request.user.empleado_id).first() if request.user.empleado_id else None
    value = {key: [{"id": item.pk, "name": item.nombre}
                   for item in model.objects.filter(Q(activo=True) | Q(pk=getattr(employee, field, None))).order_by("nombre")]
             for key, model, field in (("companies", Empresa, 'empresa_id'), ("sectors", Sector, 'sector_id'),
                                       ("positions", Puesto, 'puesto_id'), ("schedules", Jornada, 'jornada_id'))}
    value["supervisors"] = [{"id": item.pk, "name": item.nombre_apellido}
        for item in EmpleadoLegacy.objects.only('id', 'nombre_apellido').exclude(pk=request.user.empleado_id or 0).order_by("nombre_apellido")]
    value['employee_fields'] = EXTRA_FIELDS
    return Response(value)


@api_view(["GET", "POST", "DELETE"])
def foto(request):
    user = request.user
    if request.method == "GET":
        if not user.foto_perfil:
            raise Http404()
        stored = user.foto_perfil
        if "/" not in stored and "\\" not in stored:
            stored = str(Path("perfiles") / stored)
        response = FileResponse(private_file(stored).open("rb"))
        response["Cache-Control"] = "private, no-store"
        return response
    if request.method == "DELETE":
        with transaction.atomic():
            user.foto_perfil = None
            user.save(update_fields=["foto_perfil"])
            record(request, "perfil", "foto_desvinculada", user.pk, 204)
        return Response(status=204)
    upload = request.FILES.get("photo")
    if upload is None:
        raise ValidationError({"photo": "Seleccioná una imagen."})
    stored = save_image(upload, folder="perfiles", formats={"JPEG", "PNG", "WEBP"})
    try:
        # Flask resuelve el nombre dentro de uploads/perfiles; ambas apps lo leen.
        with transaction.atomic():
            user.foto_perfil = Path(stored).name
            user.save(update_fields=["foto_perfil"])
            record(request, "perfil", "foto_actualizada", user.pk)
    except Exception:
        private_file(stored).unlink(missing_ok=True)
        raise
    return Response(profile_view(user))
