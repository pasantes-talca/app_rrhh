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
