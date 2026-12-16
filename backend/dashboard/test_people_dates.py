from datetime import date
from unittest.mock import patch
from django.test import SimpleTestCase
from core.testing import OfflineTestCase
from .people_dates import annual_date, people_dates


class PeopleDatesTests(SimpleTestCase):
    def test_birth_and_work_anniversary_are_independent(self):
        result = people_dates([(1, "Persona sintética", date(1988, 12, 4), date(2018, 12, 10))], date(2026, 12, 2), 2026, 12)
        self.assertEqual(result["birthdays"][0]["date"], date(2026, 12, 4))
        self.assertEqual(result["birthdays"][0]["age"], 38)
        self.assertEqual(result["work_anniversaries"][0]["date"], date(2026, 12, 10))
        self.assertEqual(result["work_anniversaries"][0]["years"], 8)
        self.assertEqual({row["kind"] for row in result["calendar_events"]}, {"birthday"})

    def test_missing_birth_does_not_turn_start_into_birthday(self):
        result = people_dates([(1, "Sin nacimiento", None, date(2018, 12, 4))], date(2026, 12, 2), 2026, 12)
        self.assertEqual(result["birthdays"], [])
        self.assertEqual(result["missing_birth_dates"], 1)
        self.assertEqual(result["work_anniversaries"][0]["years"], 8)
        self.assertEqual(result["calendar_events"], [])

    def test_inconsistent_birth_dates_are_reviewed_not_reassigned(self):
        for born in (date(1900, 1, 1), date(2027, 1, 1), date(2018, 12, 4), date(2020, 12, 4)):
            with self.subTest(born=born):
                result = people_dates([(1, "Por revisar", born, date(2018, 12, 4))], date(2026, 12, 2), 2026, 12)
                self.assertEqual(result["birthdays"], [])
                self.assertEqual(result["review_birth_dates"], 1)
                self.assertEqual(result["work_anniversaries"][0]["years"], 8)

    def test_year_rollover_and_thirty_day_boundary(self):
        rows = [(1, "Dentro", date(1990, 1, 1), date(2018, 1, 1)), (2, "Fuera", date(1990, 1, 2), None)]
        result = people_dates(rows, date(2026, 12, 2), 2027, 1)
        self.assertEqual([row["employee_id"] for row in result["birthdays"]], [1])
        self.assertEqual(result["work_anniversaries"][0]["years"], 9)
        self.assertEqual(result["birthdays"][0]["days"], 30)
        self.assertEqual(result["birthdays"][0]["age"], 37)

    def test_leap_dates_keep_existing_february_28_convention(self):
        self.assertEqual(annual_date(date(2000, 2, 29), 2027), date(2027, 2, 28))
        self.assertEqual(annual_date(date(2000, 2, 29), 2028), date(2028, 2, 29))

    def test_future_hire_and_hire_day_are_not_work_anniversaries(self):
        result = people_dates([(1, "Hoy", None, date(2026, 12, 2)), (2, "Futuro", None, date(2026, 12, 3))], date(2026, 12, 2), 2026, 12)
        self.assertEqual(result["work_anniversaries"], [])
        self.assertEqual(result["calendar_events"], [])


class PeopleDatesAPITests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        from perfil.models import Empresa
        company = Empresa.objects.create(nombre="Oeste")
        self.employee.empresa_id = company.pk
        self.employee.save()

    def test_work_anniversaries_are_not_calendar_events_for_any_role(self):
        self.employee.fecha_nacimiento = date(1988, 12, 4)
        self.employee.fecha_ingreso = date(2018, 12, 10)
        self.employee.save()
        users = [self.owner, self.hr, self.make_user('manager-calendar', 'gerencia'),
                 self.make_user('admin-calendar', 'administrador')]
        for user in users:
            with self.subTest(role=user.rol.nombre), patch('dashboard.views.timezone.localdate', return_value=date(2026, 12, 2)):
                self.login(user)
                response = self.client.get('/api/v1/dashboard?year=2026&month=12')
                self.assertEqual(response.status_code, 200)
                data = response.json()
                self.assertEqual({item['kind'] for item in data['calendar_events']}, {'birthday'})
                self.assertEqual(data['work_anniversaries'][0]['years'], 8)

    def test_api_keeps_dates_and_excludes_inactive_employees(self):
        self.employee.fecha_nacimiento = date(1988, 12, 4)
        self.employee.fecha_ingreso = date(2018, 12, 10)
        self.employee.save()
        self.other_employee.estado = "Inactivo"
        self.other_employee.fecha_nacimiento = date(1990, 12, 5)
        self.other_employee.save()
        self.login(self.hr)
        with patch("dashboard.views.timezone.localdate", return_value=date(2026, 12, 2)):
            result = self.client.get("/api/v1/dashboard?year=2026&month=12").json()
        self.assertEqual(len(result["birthdays"]), 1)
        self.assertEqual(result["work_anniversaries"][0]["years"], 8)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.fecha_nacimiento, date(1988, 12, 4))
        self.assertEqual(self.employee.fecha_ingreso, date(2018, 12, 10))

    def test_suspicious_birth_does_not_generate_birthday_greeting(self):
        self.employee.fecha_nacimiento = self.employee.fecha_ingreso = date(2018, 12, 2)
        self.employee.save()
        with patch("dashboard.views.timezone.localdate", return_value=date(2026, 12, 2)):
            result = self.client.get("/api/v1/dashboard").json()
        self.assertFalse(result["birthday_today"])
        self.assertEqual(result["birthdays"], [])
        self.assertEqual(result["work_anniversaries"][0]["years"], 8)
        self.assertEqual(result["review_birth_dates"], 0)  # Sólo gestión ve los avisos de calidad.

    def test_company_filter_applies_to_both_event_lists(self):
        from perfil.models import Empresa
        from usuarios.models import UsuarioRol
        from django.utils import timezone
        UsuarioRol.objects.create(usuario=self.hr,rol=self.roles['gerencia'],creado_en=timezone.now())
        west = Empresa.objects.create(nombre="Oeste")
        consulting = Empresa.objects.create(nombre="Consultora")
        for employee, company in ((self.employee, west), (self.other_employee, consulting)):
            employee.empresa_id = company.pk
            employee.fecha_nacimiento = date(1988, 12, 4)
            employee.fecha_ingreso = date(2018, 12, 10)
            employee.save()
        self.login(self.hr)
        with patch("dashboard.views.timezone.localdate", return_value=date(2026, 12, 2)):
            result = self.client.get("/api/v1/dashboard?company=oeste").json()
        for key in ("birthdays", "work_anniversaries"):
            self.assertEqual([row["employee_id"] for row in result[key]], [self.employee.pk])
