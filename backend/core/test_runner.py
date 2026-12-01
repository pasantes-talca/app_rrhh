from django.apps import apps
from django.conf import settings
from django.db import connection
from django.test.runner import DiscoverRunner


class OfflineRunner(DiscoverRunner):
    """Esquema efímero de SQLite: el ERP y PostgreSQL no son destinos de prueba."""

    def setup_databases(self, **kwargs):
        config = settings.DATABASES["default"]
        if not getattr(settings, "OFFLINE_TESTING", False) or config["ENGINE"] != "django.db.backends.sqlite3" or config.get("NAME") != ":memory:":
            raise RuntimeError("Las pruebas nativas requieren SQLite en memoria, sin red.")
        self.original_tables = {}
        for model in apps.get_models():
            if model._meta.db_table.startswith('rrhh"."'):
                self.original_tables[model] = model._meta.db_table
                model._meta.db_table = model._meta.db_table.removeprefix('rrhh"."')
        state = super().setup_databases(**kwargs)
        # Estos modelos son unmanaged en operación. Se crean únicamente aquí,
        # en la conexión SQLite cuya configuración acabamos de verificar.
        with connection.schema_editor() as editor:
            for model in self.original_tables:
                if not model._meta.managed:
                    editor.create_model(model)
        return state

    def teardown_databases(self, old_config, **kwargs):
        try:
            super().teardown_databases(old_config, **kwargs)
        finally:
            for model, table in self.original_tables.items():
                model._meta.db_table = table
