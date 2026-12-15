from datetime import timedelta
from django.conf import settings
from django.contrib.auth import logout
from django.utils import timezone
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import AuthenticationFailed
from administracion.models import SesionUsuario
from administracion.services import config_int
from .employment import EmployeeInactive, employment_inactive
from .employment import ExternalEmployee
from core.personnel_policy import external_employee


class TrackedSessionAuthentication(SessionAuthentication):
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        user, _ = result
        if external_employee(user):
            logout(request._request)
            raise ExternalEmployee()
        if employment_inactive(user):
            logout(request._request)
            raise EmployeeInactive(user)
        sid = request.session.get("sesion_id")
        if sid is None and getattr(settings, "OFFLINE_TESTING", False):
            return result  # Solo fixtures con force_login, jamás en operación.
        row = SesionUsuario.objects.filter(pk=sid, usuario_id=user.pk, cerrada_en__isnull=True).first()
        now = timezone.now()
        if row is None or now - row.ultima_actividad > timedelta(minutes=max(15, min(config_int("session_max_minutes", 480), 10080))):
            if row:
                SesionUsuario.objects.filter(pk=row.pk).update(cerrada_en=now, motivo_cierre="Sesión vencida")
            logout(request._request)
            raise AuthenticationFailed("La sesión venció o fue cerrada. Volvé a ingresar.")
        # Compare-and-update: no reabrir una sesión cerrada concurrentemente.
        if not SesionUsuario.objects.filter(pk=sid, usuario_id=user.pk, cerrada_en__isnull=True).update(ultima_actividad=now):
            logout(request._request)
            raise AuthenticationFailed("La sesión fue cerrada.")
        return result
