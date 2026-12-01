from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.core.wsgi import get_wsgi_application


class Command(BaseCommand):
    help = "Sirve React compilado y API Django en loopback, detrás del proxy HTTPS. No usa Flask ni Vite."

    def handle(self, *args, **options):
        if settings.SETTINGS_MODULE != "config.production":
            raise CommandError("Usá --settings=config.production; runserver sigue disponible para DEV.")
        if not (settings.FRONTEND_DIST / "index.html").is_file():
            raise CommandError("Falta el build: ejecutá npm ci y npm run build en frontend.")
        try:
            from waitress import serve
        except ImportError:
            raise CommandError("Instalá las dependencias de backend/requirements.txt.") from None
        self.stdout.write("React + Django en 127.0.0.1:8000. Requiere proxy HTTPS local. Ctrl+C para detener.")
        serve(get_wsgi_application(), listen="127.0.0.1:8000", threads=4, trusted_proxy="127.0.0.1",
            trusted_proxy_count=1, trusted_proxy_headers={"x-forwarded-proto"}, clear_untrusted_proxy_headers=True,
            max_request_body_size=25 * 1024 * 1024, channel_timeout=60)
