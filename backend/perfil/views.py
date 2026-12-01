from pathlib import Path
from django.db import IntegrityError, transaction
from django.http import FileResponse, Http404
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from core.files import private_file, save_image
from core.audit import record
from licencias.models import EmpleadoLegacy
from usuarios.models import Usuario
from .models import Empresa, Sector, Puesto, Jornada
from .serializers import PerfilSerializer
from .services import profile_view, apply_profile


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
            conflict = apply_profile(user, employee, serializer.validated_data)
            if conflict:
                return Response({"detail": conflict}, status=409)
            record(request, "perfil", "perfil_actualizado", user.pk)
    except IntegrityError:
        return Response({"detail": "profile_identity_conflict"}, status=409)
    return Response(profile_view(user, employee))


@api_view(["GET"])
def catalogos(request):
    value = {key: [{"id": item.pk, "name": item.nombre} for item in model.objects.filter(activo=True).order_by("nombre")]
             for key, model in (("companies", Empresa), ("sectors", Sector), ("positions", Puesto), ("schedules", Jornada))}
    value["supervisors"] = [{"id": item.pk, "name": item.nombre_apellido}
        for item in EmpleadoLegacy.objects.exclude(pk=request.user.empleado_id or 0).order_by("nombre_apellido")]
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
