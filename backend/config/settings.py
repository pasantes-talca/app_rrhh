from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent
REPOSITORY_ROOT = BASE_DIR.parent

env = environ.Env(
    DEBUG=(bool, True),
    DB_PORT=(int, 5432),
    TALCA_API_COOKIE_SECURE=(bool, False),
)
environ.Env.read_env(REPOSITORY_ROOT / ".env")

SECRET_KEY = env("SECRET_KEY", default=env("TALCA_API_SESSION_SECRET", default="development-only-change-me"))
DEBUG = env.bool("DEBUG", default=True)
ALLOWED_HOSTS = env.list("ALLOWED_HOSTS", default=["127.0.0.1", "localhost"])

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "core",
    "usuarios",
    "empleados",
    "vacaciones",
    "licencias",
    "ausentismo",
    "horas_extra",
    "noticias",
    "sanciones",
    "documentos",
    "notificaciones",
    "administracion",
    "estructura",
    "indicadores",
    "dashboard",
    "perfil",
    "integraciones",
    "tramites",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
TEMPLATES = []
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env("DB_NAME", default="recursos_humanos"),
        "USER": env("DB_USER", default="postgres"),
        "PASSWORD": env("DB_PASSWORD", default=""),
        "HOST": env("DB_HOST", default="127.0.0.1"),
        "PORT": env.int("DB_PORT", default=5432),
        "CONN_MAX_AGE": 60,
        "OPTIONS": {"options": "-c search_path=rrhh,public"},
    }
}

AUTH_USER_MODEL = "usuarios.Usuario"
AUTHENTICATION_BACKENDS = ["usuarios.backends.LegacyPasswordBackend"]
SESSION_ENGINE = "django.contrib.sessions.backends.signed_cookies"
SESSION_COOKIE_NAME = "talca_session"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Strict"
SESSION_COOKIE_SECURE = env.bool("TALCA_API_COOKIE_SECURE", default=False)
CSRF_COOKIE_HTTPONLY = True
CSRF_COOKIE_SAMESITE = "Strict"
CSRF_COOKIE_SECURE = SESSION_COOKIE_SECURE
CSRF_HEADER_NAME = "HTTP_X_CSRF_TOKEN"

CORS_ALLOWED_ORIGINS = env.list(
    "CORS_ALLOWED_ORIGINS",
    default=["http://127.0.0.1:5000", "http://localhost:5000"],
)
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=CORS_ALLOWED_ORIGINS)

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["usuarios.authentication.TrackedSessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["core.permissions.BusinessPermissions"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}

LANGUAGE_CODE = "es-ar"
TIME_ZONE = "America/Argentina/Mendoza"
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
MEDIA_URL = "/media/"
LEGACY_UPLOAD_ROOT = Path(env("UPLOAD_FOLDER", default="uploads"))
if not LEGACY_UPLOAD_ROOT.is_absolute():
    LEGACY_UPLOAD_ROOT = BASE_DIR / "legacy-flask" / LEGACY_UPLOAD_ROOT
LEGACY_MEDIA_ROOT = BASE_DIR / "uploads"
PRIVATE_UPLOAD_ROOT = Path(env("TALCA_PRIVATE_UPLOAD_ROOT", default=str(BASE_DIR / "storage/private")))
if not PRIVATE_UPLOAD_ROOT.is_absolute():
    PRIVATE_UPLOAD_ROOT = REPOSITORY_ROOT / PRIVATE_UPLOAD_ROOT
MEDIA_ROOT = PRIVATE_UPLOAD_ROOT
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
SECURE_REFERRER_POLICY = "same-origin"
RECEIPT_PASSKEY_ENABLED = env.bool("RECEIPT_PASSKEY_ENABLED", default=False)
# Etapa pendiente: habilitar passkeys no lanza el módulo de recibos.
PAYROLL_RECEIPTS_ENABLED = env.bool("TALCA_PAYROLL_RECEIPTS_ENABLED", default=False)
WEBAUTHN_RP_ID = env("WEBAUTHN_RP_ID", default="localhost")
WEBAUTHN_ORIGIN = env("WEBAUTHN_ORIGIN", default="http://localhost:5000").rstrip("/")
OVERTIME_TEMPLATE = Path(env("TALCA_OVERTIME_TEMPLATE", default=str(BASE_DIR / "resources/excel_templates/formatosugerido.xlsx")))
OVERTIME_PRINT_TEMPLATE = Path(env("TALCA_OVERTIME_PRINT_TEMPLATE", default=str(BASE_DIR / "resources/excel_templates/formatosugerido_impresion.xlsx")))
FRONTEND_DIST = REPOSITORY_ROOT / "frontend/dist"
STATIC_ROOT = BASE_DIR / "storage/static"

# Cuentas exactas confirmadas por RRHH, separadas por comas. Sin nombres inferidos.
NEWS_PUBLISHERS = env.list("TALCA_NEWS_PUBLISHERS", default=[])
LIMITED_MANAGEMENT_USERS = env.list("TALCA_LIMITED_MANAGEMENT_USERS", default=[])
# Cuentas verificadas: alcance Oeste + Oelsas, incluso con roles adicionales.
# Nombre de variable histórico conservado para compatibilidad con el servidor.
WEST_ONLY_MANAGEMENT_USERS = env.list("TALCA_WEST_ONLY_MANAGEMENT_USERS", default=["salonso", "idbraceli"])
# La alternativa nominal se habilita explícitamente después de aplicar su SQL.
# No modifica constancias históricas ni simula verificación biométrica.
RECEIPT_SIGNATURE_MODE = env("TALCA_RECEIPT_SIGNATURE_MODE", default="passkey")
PROFILE_REVIEW_REQUIRED = env.bool('TALCA_PROFILE_REVIEW_REQUIRED', default=True)
