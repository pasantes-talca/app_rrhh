"""Worker explícito: no se inicia al importar Django ni con runserver."""
import time
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError
from config.settings import env
from integraciones.services import synchronize


class Command(BaseCommand):
    help = "Trilay → empleados2. Simula por defecto; --apply escribe en la base configurada."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--worker", action="store_true")

    def handle(self, *args, **options):
        if getattr(settings, "OFFLINE_TESTING", False):
            raise CommandError("No se permiten conexiones corporativas desde pruebas aisladas.")
        if not env.bool("TRILAY_SYNC_ENABLED", default=False):
            raise CommandError("La sincronización está desactivada.")
        config = {key: env("TRILAY_SQLSERVER_" + key, default=default) for key, default in {
            "HOST": "", "PORT": "1433", "DATABASE": "", "USER": "", "PASSWORD": "", "DRIVER": "ODBC Driver 18 for SQL Server",
            "ENCRYPT": "yes", "TRUST_CERTIFICATE": "no"}.items()}
        if any(not config[key] for key in ("HOST", "DATABASE", "USER", "PASSWORD")):
            raise CommandError("Falta configuración de Trilay.")
        # En esta migración el intervalo aprobado es una hora, no cinco minutos.
        interval = max(3600, env.int("TRILAY_SYNC_INTERVAL_SECONDS", default=3600))
        while True:
            try:
                result = synchronize(config, apply=options["apply"], initial_password=env("TRILAY_NEW_USER_PASSWORD", default=""))
                self.stdout.write(str(result))  # Solo cantidades, nunca empleados ni credenciales.
            except ValueError as error:
                raise CommandError(str(error)) from None
            except (DatabaseError, OSError):
                raise CommandError("Falló la conexión o la transacción. Revisá la configuración; no se publican datos de conexión.") from None
            except Exception:
                raise CommandError("La sincronización no pudo completarse; no se publican detalles sensibles del proveedor.") from None
            if not options["worker"]:
                return
            # Esperas breves permiten Ctrl+C sin procesos auxiliares/ventanas PowerShell.
            for _ in range(interval):
                time.sleep(1)
