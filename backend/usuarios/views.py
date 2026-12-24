from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.db import transaction
from django.middleware.csrf import get_token
from rest_framework.authentication import SessionAuthentication
from rest_framework import permissions, status
from rest_framework.decorators import api_view, permission_classes, authentication_classes
from rest_framework.response import Response

from .serializers import LoginSerializer, UsuarioSerializer, PasswordSerializer
from .models import Usuario
from .passwords import hash_password, verify_password
from core.audit import record
from uuid import uuid4
from django.utils import timezone
from administracion.models import SesionUsuario
from administracion.services import close_user_sessions, config_int
from .employment import employment_message, employment_inactive
from .employment import EXTERNAL_MESSAGE
from core.personnel_policy import external_employee


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@authentication_classes([])
def iniciar_sesion(request):
    # SessionAuthentication solo verifica CSRF después de autenticar; el login
    # anónimo también necesita una comprobación explícita.
    SessionAuthentication().enforce_csrf(request)
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = authenticate(
        request,
        username=serializer.validated_data["username"],
        password=serializer.validated_data["password"],
    )
    if user is None:
        return Response({"detail": "invalid_credentials"}, status=status.HTTP_401_UNAUTHORIZED)
    if external_employee(user):
        logout(request)
        return Response({"detail": "external_employee", "message": EXTERNAL_MESSAGE}, status=403)
    if employment_inactive(user):
        logout(request)
        return Response({"detail": "employee_inactive", "message": employment_message(user)}, status=403)
    from .employee_link import persist_employee_link
    persist_employee_link(user)
    with transaction.atomic():
        old_sid = request.session.get("sesion_id")
        if old_sid:
            SesionUsuario.objects.filter(pk=old_sid, usuario_id=user.pk, cerrada_en__isnull=True).update(cerrada_en=timezone.now(), motivo_cierre="Nuevo ingreso")
        sid = uuid4().hex
        now = timezone.now()
        SesionUsuario.objects.create(id=sid, usuario=user, iniciada_en=now, ultima_actividad=now,
            ip=(request.META.get("REMOTE_ADDR") or "")[:64], agente=(request.META.get("HTTP_USER_AGENT") or "")[:1000])
        record(request, "auth", "login", user.pk, actor=user)
    login(request, user)
    request.session.pop("company_scope", None)
    request.session.pop("plaza_scope", None)
    request.session.pop("region_scope", None)
    request.session["sesion_id"] = sid
    return Response({"user": UsuarioSerializer(user).data, "csrf_token": get_token(request)})


@api_view(["GET"])
def sesion_actual(request):
    return Response(UsuarioSerializer(request.user).data)


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
@authentication_classes([])
def csrf(request):
    return Response({"csrf_token": get_token(request)})


@api_view(["POST"])
def cerrar_sesion(request):
    with transaction.atomic():
        SesionUsuario.objects.filter(pk=request.session.get("sesion_id"), usuario_id=request.user.pk, cerrada_en__isnull=True).update(cerrada_en=timezone.now(), motivo_cierre="Cierre del usuario")
        record(request, "auth", "logout", request.user.pk, 204)
    logout(request)
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["POST"])
def cambiar_password(request):
    serializer = PasswordSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    if len(data["new_password"]) < config_int("password_min_length", 8):
        return Response({"detail": "password_too_short"}, status=400)
    with transaction.atomic():
        user = Usuario.objects.select_for_update().get(pk=request.user.pk)
        if not verify_password(user.password, data["current_password"]):
            return Response({"detail": "current_password_invalid"}, status=400)
        if verify_password(user.password, data["new_password"]):
            return Response({"detail": "password_must_change"}, status=422)
        user.password = hash_password(data["new_password"])
        user.debe_cambiar_password = False
        user.save(update_fields=["password", "debe_cambiar_password"])
        close_user_sessions(user.pk, user.pk, "Contraseña cambiada", request.session.get("sesion_id"))
        record(request, "auth", "password_cambiada", user.pk, 204)
    # Mantiene esta sesión; las otras sesiones Django dejan de validar su hash.
    update_session_auth_hash(request, user)
    request.session.pop("receipt_binding", None)
    return Response(status=204)
