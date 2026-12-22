"""Lectura de timestamps UTC del esquema histórico, sin cambiar sus columnas."""
from datetime import timezone as datetime_timezone
from django.conf import settings
from django.db import models
from django.utils import timezone


class LegacyUTCDateTimeField(models.DateTimeField):
    def from_db_value(self, value, expression, connection):
        # Flask persiste datetime.utcnow() en timestamp WITHOUT time zone.
        # Psycopg devuelve datetime naive; Django USE_TZ trabaja con aware.
        # No usar la zona local de Argentina: estos valores ya representan UTC.
        if value is not None and settings.USE_TZ and timezone.is_naive(value):
            return timezone.make_aware(value, datetime_timezone.utc)
        return value


class LegacyJSONField(models.JSONField):
    """Read legacy PostgreSQL JSON already decoded by the database driver.

    Django configures its JSONB loader to return text, but legacy JSON columns
    can still arrive as dictionaries/lists. Decode only the textual form;
    retain Django's normal validation, serialization and lookup behavior.
    This changes the reader, not the stored column or its contents.
    """
    def from_db_value(self, value, expression, connection):
        if isinstance(value, (dict, list)):
            return value
        return super().from_db_value(value, expression, connection)
