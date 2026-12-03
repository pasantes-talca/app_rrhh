"""SQL Server solo SELECT; PostgreSQL utiliza las tablas existentes, sin DDL."""
from contextlib import contextmanager
from django.db import connection, transaction
from django.utils import timezone
from .trilay_source import SOURCE_COLUMNS, EXCLUDED_SOURCE_USER_IDS, _normalize


def fetch_trilay(config):
    import pyodbc
    def escape(value):
        return "{" + str(value).replace("}", "}}") + "}"
    # Valores entre llaves ODBC: ni ';' ni '}' pueden inyectar atributos.
    attrs = {"DRIVER": config["DRIVER"], "SERVER": f'{config["HOST"]},{config["PORT"]}', "DATABASE": config["DATABASE"],
        "UID": config["USER"], "PWD": config["PASSWORD"], "Encrypt": config["ENCRYPT"], "TrustServerCertificate": config["TRUST_CERTIFICATE"], "ApplicationIntent": "ReadOnly"}
    source = pyodbc.connect(";".join(f"{key}={escape(value)}" for key, value in attrs.items()), timeout=15, autocommit=True)
    try:
        source.timeout = 60
        cursor = source.cursor()
        cursor.execute("SELECT " + ", ".join(f"[{name}]" for name in SOURCE_COLUMNS) + " FROM [dbo].[Usuario]")
        names = [column[0] for column in cursor.description]
        return [_normalize(dict(zip(names, row))) for row in cursor if row[names.index("idUsuario")] not in EXCLUDED_SOURCE_USER_IDS]
    finally:
        source.close()


@contextmanager
def sync_lock():
    if connection.vendor != "postgresql":
        raise ValueError("La aplicación de sincronización requiere PostgreSQL y no admite SQLite.")
    with transaction.atomic():
        with connection.cursor() as cursor:
            # Misma clave del worker anterior: nunca ejecutarlos a la vez.
            cursor.execute("SELECT pg_try_advisory_xact_lock(%s)", [72420262])
            if not cursor.fetchone()[0]:
                raise ValueError("Ya hay una sincronización en curso.")
        yield


def upsert(record):
    allowed = set(SOURCE_COLUMNS.values()) | {"huella_origen"}
    if set(record) != allowed:
        raise ValueError("El registro no coincide con el contrato de origen.")
    now = timezone.now()
    payload = {**record, "presente_en_origen": True, "ultima_sincronizacion": now, "creado_en": now}
    columns = list(payload)
    names = ", ".join('"' + name + '"' for name in columns)
    updates = ", ".join(f'"{name}" = EXCLUDED."{name}"' for name in columns if name not in {"id_usuario", "creado_en"})
    sql = f'INSERT INTO "rrhh"."empleados_trilay" ({names}) VALUES ({", ".join(["%s"] * len(columns))}) ON CONFLICT ("id_usuario") DO UPDATE SET {updates}'
    with connection.cursor() as cursor:
        cursor.execute(sql, list(payload.values()))
