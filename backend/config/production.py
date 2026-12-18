"""Configuración explícita para HTTPS detrás de un proxy local de confianza."""
from urllib.parse import urlsplit
from django.core.exceptions import ImproperlyConfigured
from .settings import *  # noqa: F403

DEBUG = False
PUBLIC_ORIGIN = env("TALCA_PUBLIC_ORIGIN", default="").rstrip("/")
origin = urlsplit(PUBLIC_ORIGIN)
if origin.scheme != "https" or not origin.hostname or origin.username or origin.password or origin.path or origin.query or origin.fragment:
    raise ImproperlyConfigured("Definí TALCA_PUBLIC_ORIGIN como el origen HTTPS corporativo, sin rutas ni credenciales.")
if len(SECRET_KEY) < 50 or len(set(SECRET_KEY)) < 5 or SECRET_KEY.startswith("django-insecure-"):
    raise ImproperlyConfigured("Producción requiere SECRET_KEY aleatoria de al menos 50 caracteres, privada y distinta de DEV.")
ALLOWED_HOSTS = [origin.hostname]
CORS_ALLOWED_ORIGINS = [PUBLIC_ORIGIN]
CSRF_TRUSTED_ORIGINS = [PUBLIC_ORIGIN]
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_SSL_REDIRECT = True
SECURE_HSTS_SECONDS = 3600
# No afectar otros subdominios corporativos ni registrar preload automáticamente.
SECURE_HSTS_INCLUDE_SUBDOMAINS = False
SECURE_HSTS_PRELOAD = False
SECURE_PROXY_SSL_HEADER = None  # Waitress valida el proxy antes de fijar wsgi.url_scheme.
WEBAUTHN_ORIGIN = PUBLIC_ORIGIN
WEBAUTHN_RP_ID = origin.hostname
MIDDLEWARE = [*MIDDLEWARE, "core.middleware.ProductionHeaders"]

# Datos del listener LAN opcional. No lo habilitan en el proceso público.
LAN_HTTP_ENABLED = False
LAN_HTTP_HOST = env('TALCA_LAN_HOST',default='10.242.4.13')
LAN_HTTP_ALLOWED_NETWORKS = env.list('TALCA_LAN_ALLOWED_NETWORKS') if 'TALCA_LAN_ALLOWED_NETWORKS' in env.ENVIRON else None
