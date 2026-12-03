"""Compilación PostgreSQL sin conexión: regresión para la firma de recibos."""
from types import SimpleNamespace
from unittest.mock import patch
from django.db.backends.postgresql.base import DatabaseWrapper
from django.test import SimpleTestCase
from .models import Recibo
from .passkeys import _receipt


class ReceiptPostgreSQLLockingTests(SimpleTestCase):
    def test_signing_locks_receipt_without_schema_qualified_of_or_join(self):
        receipt = SimpleNamespace(empleado_id=7, estado="Pendiente")
        request = SimpleNamespace(user=SimpleNamespace(empleado_id=7))
        with patch("documentos.passkeys.get_object_or_404", return_value=receipt) as lookup, patch(
            "documentos.passkeys.signature_for", return_value=None,
        ):
            self.assertIs(_receipt(request, 3, lock=True), receipt)
        queryset = lookup.call_args.args[0]
        connection = DatabaseWrapper({"ENGINE": "django.db.backends.postgresql", "NAME": "compile_only"})
        with patch.object(Recibo._meta, "db_table", 'rrhh"."recibos_sueldo'), patch.object(
            connection, "get_autocommit", return_value=False,
        ), patch.object(connection, "ensure_connection", side_effect=AssertionError("No se permite conectar")) as ensure:
            statement, _ = queryset.query.get_compiler(connection=connection).as_sql()
        self.assertIn('FROM "rrhh"."recibos_sueldo"', statement)
        self.assertTrue(statement.endswith("FOR UPDATE"), statement)
        self.assertNotIn(" JOIN ", statement)
        self.assertNotIn("FOR UPDATE OF", statement)
        ensure.assert_not_called()
