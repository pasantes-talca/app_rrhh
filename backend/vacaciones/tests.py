"""Pruebas del módulo vacaciones."""
from datetime import date
from decimal import Decimal

from django.test import SimpleTestCase

from .views import entitled_days, seniority_months


class VacationScaleTests(SimpleTestCase):
    def test_scale_preserves_boundaries_of_retired_prototype_regression(self):
        for months, expected in ((5, None), (6, 14), (60, 14), (61, 21), (121, 28), (241, 35)):
            with self.subTest(months=months):
                self.assertEqual(entitled_days(months), Decimal(expected) if expected is not None else None)

    def test_seniority_is_calculated_at_year_end(self):
        self.assertEqual(seniority_months(date(2020, 7, 1), 2026), 77)
