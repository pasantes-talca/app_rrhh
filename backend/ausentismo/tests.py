from types import SimpleNamespace
from django.test import SimpleTestCase
from rest_framework.test import APIClient
from .serializers import FiltrosAusencia


class AbsenceTests(SimpleTestCase):
    def test_invalid_filters_fail_validation(self):
        for data in ({"page": "x"}, {"page_size": 1000}, {"date_from": "x"}, {"page": 0}):
            self.assertFalse(FiltrosAusencia(data=data).is_valid())

    def test_reversed_dates_keep_original_behavior(self):
        serializer = FiltrosAusencia(data={"date_from": "2026-11-30", "date_to": "2026-01-01"})
        self.assertTrue(serializer.is_valid())
        self.assertLess(serializer.validated_data["date_from"], serializer.validated_data["date_to"])

    def test_non_management_cannot_read_any_employee(self):
        client = APIClient()
        for role in ("empleado", "supervisor"):
            client.force_authenticate(user=SimpleNamespace(is_authenticated=True, rol=SimpleNamespace(nombre=role)))
            for route in ("/api/v1/absence", "/api/v1/absence/types"):
                self.assertEqual(client.get(route).status_code, 403)
