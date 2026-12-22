from io import StringIO
from unittest.mock import MagicMock, patch
from django.core.management import call_command, CommandError
from django.db import transaction
from django.utils import timezone
from core.testing import OfflineTestCase
from empleados.models import Empleado
from licencias.models import EmpleadoLegacy
from usuarios.models import Usuario
from .accounts import ensure_accounts
from .planner import build_sync_plan
from .services import synchronize, apply_snapshot
from .trilay_source import _normalize, EXCLUDED_SOURCE_USER_IDS, USERNAME_OVERRIDES
from .trilay_repository import fetch_trilay, upsert


class IntegrationTests(OfflineTestCase):
    def test_worker_retries_transient_errors_without_logging_provider_details(self):
        output, errors = StringIO(), StringIO()
        with self.settings(OFFLINE_TESTING=False), patch("integraciones.management.commands.sync_trilay.env") as env, patch(
            "integraciones.management.commands.sync_trilay.synchronize",
            side_effect=[OSError("private-credential-not-to-log"), {"consultados": 1}],
        ) as sync, patch("integraciones.management.commands.sync_trilay.connections.close_all"), patch(
            "integraciones.management.commands.sync_trilay.Command.wait", side_effect=[None, KeyboardInterrupt],
        ):
            env.bool.return_value = True
            env.int.return_value = 3600
            env.return_value = "synthetic-config"
            with self.assertRaises(KeyboardInterrupt):
                call_command("sync_trilay", "--worker", stdout=output, stderr=errors)
        self.assertEqual(sync.call_count, 2)
        self.assertIn("Se reintentará", errors.getvalue())
        self.assertNotIn("private-credential", errors.getvalue())

    def test_source_uses_connection_timeout_and_never_selects_passwords(self):
        cursor = MagicMock(spec_set=["execute", "description", "__iter__"])
        cursor.description = [("idUsuario",), ("codUsuario",)]
        cursor.__iter__.return_value = iter([(51, "synthetic")])
        source = MagicMock(spec_set=["cursor", "timeout", "close"])
        source.cursor.return_value = cursor
        config = dict(DRIVER="synthetic", HOST="offline", PORT="1433", DATABASE="erp",
                      USER="synthetic", PASSWORD="not-real", ENCRYPT="yes", TRUST_CERTIFICATE="no")
        with patch("pyodbc.connect", return_value=source):
            rows = fetch_trilay(config)
        self.assertEqual(source.timeout, 60)
        source.close.assert_called_once()
        sql = cursor.execute.call_args.args[0]
        self.assertIn("FROM [dbo].[Usuario]", sql)
        self.assertNotIn("*", sql)
        self.assertNotIn("password", sql.lower())
        self.assertNotIn("clave", sql.lower())
        self.assertEqual(rows[0]["cod_usuario"], "synthetic")

    def test_normalization_and_exclusions_preserve_original_contract(self):
        result = _normalize({"idUsuario": 50, "nombre": " Persona  Prueba ", "fechaingreso": "01/01/2020"})
        self.assertEqual(result["nombre"], "Persona Prueba")
        self.assertEqual(result["fecha_ingreso"].isoformat(), "2020-01-01")
        self.assertEqual(len(result["huella_origen"]), 64)
        self.assertIn(313, EXCLUDED_SOURCE_USER_IDS)
        self.assertEqual(USERNAME_OVERRIDES[1510], "gbonora")
        self.assertNotIn("password", result)

    def test_invalid_snapshots_never_mark_absent(self):
        for rows in ([], [{"id_usuario": 1}, {"id_usuario": 1}], [{}]):
            self.assertEqual(build_sync_plan(rows, [99], complete_snapshot=True).mark_absent_ids, ())

    def test_simulation_does_not_write(self):
        with patch("integraciones.services.fetch_trilay", return_value=[{"id_usuario": 51, "huella_origen": "x"}]), patch("integraciones.services.upsert") as write:
            result = synchronize({}, apply=False)
        self.assertFalse(result["aplicado"])
        write.assert_not_called()
        self.assertFalse(Empleado.objects.exists())

    def test_existing_account_link_preserves_password_and_roles(self):
        source = Empleado.objects.create(id_usuario=51, cod_usuario="persona", numero_documento=self.employee.dni, presente_en_origen=True, huella_origen="x")
        original_password = self.owner.password
        with transaction.atomic():
            result = ensure_accounts(None)
        self.owner.refresh_from_db()
        self.assertEqual(result["cuentas_vinculadas"], 1)
        self.assertEqual(self.owner.empleado2_id, source.pk)
        self.assertEqual(self.owner.password, original_password)

    def test_name_collision_does_not_take_over_account(self):
        Empleado.objects.create(id_usuario=52, cod_usuario=self.hr.usuario, presente_en_origen=True, huella_origen="x")
        with transaction.atomic():
            result = ensure_accounts("Synthetic!NEW")
        self.assertEqual(result["conflictos_usuario"], 1)
        self.assertEqual(Usuario.objects.count(), 3)
        self.hr.refresh_from_db()
        self.assertEqual(self.hr.rol.nombre, "recursos_humanos")

    def test_new_accounts_require_explicit_secret(self):
        EmpleadoLegacy.objects.create(nombre_apellido='Persona nueva',dni='31234567',estado='Activo')
        Empleado.objects.create(id_usuario=53, cod_usuario="nuevo", numero_documento='31.234.567',presente_en_origen=True, huella_origen="x")
        with self.assertRaises(ValueError), transaction.atomic():
            ensure_accounts(None)
        with transaction.atomic():
            ensure_accounts("Synthetic!NEW")
        self.assertTrue(Usuario.objects.get(usuario="nuevo").password.startswith("$argon2id$"))

    def test_reappearing_source_is_upserted_even_with_same_fingerprint(self):
        Empleado.objects.create(id_usuario=51, cod_usuario="persona", presente_en_origen=False, huella_origen="x")
        with patch("integraciones.services.upsert") as write, patch("integraciones.services.ensure_accounts", return_value={}):
            apply_snapshot([{"id_usuario": 51, "huella_origen": "x"}], None)
        write.assert_called_once()

    def test_worker_cannot_connect_in_offline_test_environment(self):
        with patch("integraciones.services.fetch_trilay") as source, self.assertRaises(CommandError):
            call_command("sync_trilay", stdout=StringIO())
        source.assert_not_called()

    def test_sql_upsert_only_touches_allowlisted_source_columns(self):
        row = _normalize({"idUsuario": 51, "nombre": "Sintético"})
        with patch("integraciones.trilay_repository.connection") as database:
            upsert(row)
        sql, parameters = database.cursor.return_value.__enter__.return_value.execute.call_args.args
        self.assertIn('INSERT INTO "rrhh"."empleados_trilay"', sql)
        self.assertIn('ON CONFLICT ("id_usuario")', sql)
        for forbidden in ('"supervisor"', '"sueldo"', '"banco"', '"contrato"', '"sector"', '"password_hash"'):
            self.assertNotIn(forbidden, sql)
        self.assertIn("Sintético", parameters)
        with self.assertRaises(ValueError):
            upsert({**row, "password_hash": "not allowed"})
