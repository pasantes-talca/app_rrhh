from datetime import datetime, timedelta, timezone as dt_timezone
from types import SimpleNamespace
from unittest.mock import patch, MagicMock
from django.test import SimpleTestCase, override_settings
from django.utils import timezone
from core.fields import LegacyUTCDateTimeField
from usuarios.authentication import TrackedSessionAuthentication


@override_settings(USE_TZ=True, TIME_ZONE="America/Argentina/Mendoza")
class LegacyDateTests(SimpleTestCase):
    def test_naive_postgres_timestamp_is_utc_not_argentina(self):
        value = datetime(2026, 12, 1, 14, 30)
        result = LegacyUTCDateTimeField().from_db_value(value, None, None)
        self.assertEqual(result, value.replace(tzinfo=dt_timezone.utc))
        self.assertEqual(timezone.localtime(result).hour, 11)

    def test_aware_and_null_values_preserved(self):
        field = LegacyUTCDateTimeField()
        value = timezone.now()
        self.assertIs(field.from_db_value(value, None, None), value)
        self.assertIsNone(field.from_db_value(None, None, None))

    def test_session_from_historical_timestamp_authenticates_without_typeerror(self):
        user = SimpleNamespace(pk=1)
        now = timezone.now()
        raw = now.replace(tzinfo=None) - timedelta(minutes=1)
        row = SimpleNamespace(pk="synthetic", ultima_actividad=LegacyUTCDateTimeField().from_db_value(raw, None, None))
        request = SimpleNamespace(session={"sesion_id": "synthetic"})
        rows = MagicMock()
        rows.first.return_value = row
        rows.update.return_value = 1
        with patch("rest_framework.authentication.SessionAuthentication.authenticate", return_value=(user, None)), patch("usuarios.authentication.SesionUsuario.objects.filter", return_value=rows), patch("usuarios.authentication.config_int", return_value=480):
            self.assertEqual(TrackedSessionAuthentication().authenticate(request), (user, None))
