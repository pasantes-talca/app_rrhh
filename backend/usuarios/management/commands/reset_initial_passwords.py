"""Restablecimiento puntual explícito. Nunca se llama desde el sincronizador."""
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from config.settings import env
from administracion.models import Auditoria, SesionUsuario
from administracion.services import config_int
from usuarios.models import Usuario
from usuarios.passwords import hash_password


class Command(BaseCommand):
    help = "Simula el restablecimiento de todas las cuentas. Requiere respaldo y --apply --confirm ALL_USERS para escribir."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--confirm", default="")

    def handle(self, *args, **options):
        if not options["apply"]:
            self.stdout.write(str({"cuentas": Usuario.objects.count(), "aplicado": False}))
            return
        if options["confirm"] != "ALL_USERS":
            raise CommandError("Confirmá el alcance con --confirm ALL_USERS después de respaldar la base.")
        password = env("TRILAY_NEW_USER_PASSWORD", default="")
        if not config_int("password_min_length", 8) <= len(password) <= 128:
            raise CommandError("La contraseña temporal configurada no cumple la política de seguridad.")
        with transaction.atomic():
            users = list(Usuario.objects.select_for_update().order_by("pk"))
            for user in users:
                user.password = hash_password(password)
                user.debe_cambiar_password = True
            Usuario.objects.bulk_update(users, ["password", "debe_cambiar_password"], batch_size=50)
            closed = SesionUsuario.objects.filter(cerrada_en__isnull=True).update(
                cerrada_en=timezone.now(), motivo_cierre="Restablecimiento inicial autorizado")
            Auditoria.objects.create(usuario_nombre="maintenance", modulo="usuarios",
                accion="restablecer_passwords", endpoint="manage.py reset_initial_passwords", metodo="COMMAND",
                detalle=f"cuentas={len(users)}; sesiones_cerradas={closed}; cambio_obligatorio=true",
                estado_http=200, creado_en=timezone.now())
        self.stdout.write(str({"cuentas_restablecidas": len(users), "sesiones_cerradas": closed, "aplicado": True}))
