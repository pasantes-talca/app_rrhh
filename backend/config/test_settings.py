"""Pruebas nativas aisladas. Nunca usar este módulo para servir la aplicación."""
from .settings import *  # noqa: F403

SECRET_KEY = "synthetic-tests-only-not-for-deployment"
OFFLINE_TESTING = True
OVERTIME_TEST_OPERATOR_IDS = ()
TRILAY_SYNC_ENABLED = False
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
TEST_RUNNER = "core.test_runner.OfflineRunner"
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
CSRF_TRUSTED_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]
SESSION_COOKIE_SECURE = False
CSRF_COOKIE_SECURE = False
RECEIPT_PASSKEY_ENABLED = False
# La suite histórica comprueba también compatibilidad con el guardado anterior.
# Las nuevas pruebas del circuito validado activan explícitamente este modo.
PROFILE_REVIEW_REQUIRED = False
MIGRATION_MODULES = {name: None for name in (
    "auth", "contenttypes", "sessions", "core", "usuarios", "empleados", "vacaciones", "licencias",
    "ausentismo", "horas_extra", "noticias", "sanciones", "documentos", "notificaciones", "administracion",
    "estructura", "indicadores", "dashboard", "perfil", "integraciones", "tramites")}
