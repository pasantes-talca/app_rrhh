from io import StringIO
from unittest.mock import patch

from django.core.management import call_command, CommandError
from django.utils import timezone
from administracion.models import Auditoria, SesionUsuario
from core.testing import OfflineTestCase
from usuarios.models import Usuario
from usuarios.passwords import verify_password


class InitialPasswordTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.make_user("synthetic-admin", "administrador")
        self.admin.cuenta_protegida = True
        self.admin.save()

    def test_simulation_and_missing_confirmation_never_change_passwords(self):
        original = dict(Usuario.objects.values_list("pk", "password"))
        call_command("reset_initial_passwords", stdout=StringIO())
        with self.assertRaises(CommandError):
            call_command("reset_initial_passwords", "--apply", stdout=StringIO())
        self.assertEqual(dict(Usuario.objects.values_list("pk", "password")), original)

    def test_authorized_reset_includes_protected_admin_and_closes_sessions(self):
        now = timezone.now()
        SesionUsuario.objects.create(id="synthetic-session", usuario=self.owner, iniciada_en=now, ultima_actividad=now)
        identities = list(Usuario.objects.values_list("pk", "usuario", "rol_id", "empleado_id", "activo", "cuenta_protegida"))
        output = StringIO()
        with patch("usuarios.management.commands.reset_initial_passwords.env", return_value="Synthetic!RESET"):
            call_command("reset_initial_passwords", "--apply", "--confirm", "ALL_USERS", stdout=output)
        users = list(Usuario.objects.all())
        self.assertTrue(all(user.debe_cambiar_password for user in users))
        self.assertTrue(all(verify_password(user.password, "Synthetic!RESET") for user in users))
        self.assertEqual(len({user.password for user in users}), len(users))
        self.assertFalse(SesionUsuario.objects.filter(cerrada_en__isnull=True).exists())
        self.assertEqual(list(Usuario.objects.values_list("pk", "usuario", "rol_id", "empleado_id", "activo", "cuenta_protegida")), identities)
        self.assertNotIn("Synthetic!RESET", output.getvalue())
        self.assertFalse(Auditoria.objects.filter(detalle__contains="Synthetic!RESET").exists())
