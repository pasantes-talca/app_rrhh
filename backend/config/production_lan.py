"""Perfil opt-in para el listener LAN. Nunca sustituye config.production público."""
from django.core.exceptions import ImproperlyConfigured
from .production import *  # noqa: F403
from .lan_config import lan_settings

if not env.bool('TALCA_LAN_HTTP_ENABLED',default=False):
    raise ImproperlyConfigured('El acceso HTTP interno requiere habilitación explícita. Usá ejecutar_rrhh.bat o servir_rrhh --lan.')

globals().update(lan_settings(SECRET_KEY,LAN_HTTP_HOST,LAN_HTTP_ALLOWED_NETWORKS))
MIDDLEWARE=['core.middleware.LanAccessMiddleware',*MIDDLEWARE]
