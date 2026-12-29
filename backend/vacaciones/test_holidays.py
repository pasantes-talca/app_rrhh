from copy import deepcopy
from datetime import date
from unittest.mock import patch

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings
from rest_framework.exceptions import ValidationError

from .holidays import calendar, easter, parse_official, recurring, vacation_plan


class VacationHolidayTests(SimpleTestCase):
    def payload(self):
        return {'mainEntity': {'itemListElement': [{'item': {'startDate': day.isoformat(), 'name': name, 'additionalProperty': {'value': 'inamovible'}}} for day, name in recurring(2026).items()]}}

    def test_official_classification_excludes_tourism_nonworking_and_transferred(self):
        payload = self.payload()
        for kind, day in [('trasladable', '2026-08-17'), ('no_laborable', '2026-04-02'), ('turistico', '2026-07-10')]:
            payload['mainEntity']['itemListElement'].append({'item': {'startDate': day, 'name': kind, 'additionalProperty': {'value': kind}}})
        payload['mainEntity']['itemListElement'].append({'item': {'startDate': '2026-11-10', 'name': 'Local', 'additionalProperty': {'value': 'inamovible'}, 'location': {'@type': 'State', 'name': 'Córdoba'}}})
        self.assertEqual(parse_official(payload, 2026), recurring(2026))

    def test_official_feed_can_include_next_new_year_without_wrong_year_attribution(self):
        payload = self.payload()
        payload['mainEntity']['itemListElement'].append({'item': {'startDate': '2027-01-01', 'name': 'Año nuevo', 'additionalProperty': {'value': 'inamovible'}}})
        self.assertEqual(parse_official(payload, 2026), recurring(2026))

    def test_invalid_or_incomplete_official_data_is_not_silently_used(self):
        payload = self.payload()
        for row in [{}, [], {'mainEntity': {'itemListElement': []}}, {'mainEntity': {'itemListElement': payload['mainEntity']['itemListElement'][:-1]}}]:
            with self.subTest(row=row), self.assertRaises((ValueError, KeyError, TypeError)):
                parse_official(row, 2026)
        corrupt = deepcopy(payload)
        corrupt['mainEntity']['itemListElement'][0]['item']['startDate'] = 'fecha incorrecta'
        with self.assertRaises(ValueError):
            parse_official(corrupt, 2026)

    def test_easter_carnival_and_good_friday_match_verified_dates(self):
        self.assertEqual(easter(2026), date(2026, 4, 5))
        self.assertEqual(easter(2027), date(2027, 3, 28))
        for day in [date(2026, 2, 16), date(2026, 2, 17), date(2026, 4, 3)]:
            self.assertIn(day, recurring(2026))
        for day in [date(2027, 2, 8), date(2027, 2, 9), date(2027, 3, 26)]:
            self.assertIn(day, recurring(2027))
        self.assertNotIn(date(2027, 3, 25), recurring(2027))

    def test_user_example_crosses_year_extends_end_without_charging_holiday(self):
        plan = vacation_plan(date(2026, 12, 28), date(2027, 1, 5))
        self.assertEqual(plan['days'], 9)
        self.assertEqual(plan['holiday_days'], 1)
        self.assertEqual(plan['date_to'], '2027-01-06')
        self.assertEqual(plan['return_date'], '2027-01-07')
        self.assertEqual(plan['balance_year'], 2026)
        self.assertEqual(plan['holidays'], [{'date': '2027-01-01', 'name': 'Año Nuevo'}])

    def test_additional_holiday_in_extended_days_is_also_added(self):
        plan = vacation_plan(date(2027, 3, 23), date(2027, 3, 25))
        self.assertEqual(plan['days'], 3)
        self.assertEqual(plan['holiday_days'], 2)
        self.assertEqual(plan['date_to'], '2027-03-27')
        self.assertEqual(plan['return_date'], '2027-03-28')

    def test_weekends_remain_counted_and_nonfixed_holidays_not_extended(self):
        for start, end in [(date(2027, 1, 9), date(2027, 1, 10)), (date(2027, 8, 16), date(2027, 8, 17))]:
            plan = vacation_plan(start, end)
            self.assertEqual(plan['days'], 2)
            self.assertEqual(plan['holiday_days'], 0)
            self.assertEqual(plan['date_to'], end.isoformat())

    def test_coincident_fixed_holidays_count_one_day_not_two(self):
        # En 2021, Viernes Santo coincidió con el 2 de abril.
        plan = vacation_plan(date(2021, 4, 2), date(2021, 4, 2))
        self.assertEqual(plan['holiday_days'], 1)
        self.assertEqual(plan['date_to'], '2021-04-03')

    def test_invalid_and_out_of_supported_range_dates(self):
        for start, end in [(date(2027, 2, 2), date(2027, 2, 1)), (date(2027, 1, 1), date(2028, 1, 1)), (date(2017, 1, 1), date(2017, 1, 2)), (date(2100, 1, 1), date(2100, 1, 2))]:
            with self.subTest(start=start), self.assertRaises(ValidationError):
                vacation_plan(start, end)

    @override_settings(OFFLINE_TESTING=False)
    def test_official_data_is_cached_and_network_failure_uses_identified_fallback(self):
        cache.clear()
        self.addCleanup(cache.clear)
        with patch('vacaciones.holidays.load_official', return_value=recurring(2026)) as fetch:
            self.assertEqual(calendar(2026)[1], 'official')
            self.assertEqual(calendar(2026)[1], 'official')
            fetch.assert_called_once_with(2026)
        with patch('vacaciones.holidays.load_official', side_effect=OSError('fuente no disponible')) as fetch:
            self.assertEqual(calendar(2027), (recurring(2027), 'statutory'))
            self.assertEqual(calendar(2027)[1], 'statutory')
            fetch.assert_called_once_with(2027)
