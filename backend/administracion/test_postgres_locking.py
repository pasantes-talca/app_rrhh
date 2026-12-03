"""Compilar SQL PostgreSQL sin conectar ni tocar datos corporativos."""
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.db.backends.postgresql.base import DatabaseWrapper
from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory, force_authenticate

from usuarios.models import Usuario
from .models import SesionUsuario
from .views import cerrar_sesion, target


class PostgreSQLLockingTests(SimpleTestCase):
    def assert_valid_lock(self, queryset, model, table):
        # El runner offline simplifica los nombres de tablas para SQLite.
        # Aquí usamos el nombre real y el compilador de PostgreSQL, sin conexión.
        connection = DatabaseWrapper({"ENGINE": "django.db.backends.postgresql", "NAME": "compile_only"})
        with patch.object(model._meta, "db_table", table), patch.object(
            connection, "get_autocommit", return_value=False,
        ), patch.object(connection, "ensure_connection", side_effect=AssertionError("No se permite conectar")) as ensure:
            query = queryset.query.clone()
            sql, _ = query.get_compiler(connection=connection).as_sql()
        self.assertIn(f'FROM "{table}"', sql)
        self.assertTrue(sql.endswith("FOR UPDATE"), sql)
        self.assertNotIn(" JOIN ", sql)
        ensure.assert_not_called()

    def test_password_target_locks_only_user_with_valid_postgresql_sql(self):
        actor = SimpleNamespace(pk=1)
        user = SimpleNamespace(pk=2, cuenta_protegida=False, rol=SimpleNamespace(nombre="empleado"))
        with patch("administracion.views.get_object_or_404", return_value=user) as lookup:
            self.assertIs(target(SimpleNamespace(user=actor), 2), user)
        self.assert_valid_lock(lookup.call_args.args[0], Usuario, 'rrhh"."usuarios')

    def test_session_close_uses_valid_postgresql_lock(self):
        actor = SimpleNamespace(pk=1, usuario="synthetic-admin", is_authenticated=True,
                                rol=SimpleNamespace(nombre="administrador"))
        user = SimpleNamespace(pk=2, cuenta_protegida=False, rol=SimpleNamespace(nombre="empleado"))
        session = MagicMock(usuario=user)
        request = APIRequestFactory().post("/api/v1/administration/sessions/synthetic/close", {}, format="json")
        force_authenticate(request, user=actor)
        with patch("administracion.views.transaction.atomic"), patch(
            "administracion.views.get_object_or_404", return_value=session,
        ) as lookup, patch("administracion.views.record"):
            self.assertEqual(cerrar_sesion(request, "synthetic").status_code, 204)
        self.assert_valid_lock(lookup.call_args.args[0], SesionUsuario, 'rrhh"."sesiones_usuario')
