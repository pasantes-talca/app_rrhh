import ast
import calendar
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from django.conf import settings
from django.test import SimpleTestCase
from rest_framework.test import APIClient
from . import services


class IndicatorsTests(SimpleTestCase):
    def setUp(self):
        self.employees = [SimpleNamespace(area="Prueba", fecha_ingreso=date(2020, 1, 1), fecha_baja=None)]
        self.events = [SimpleNamespace(id=1, legajo_origen="1", nombre_origen="Persona sintética", area_origen="Prueba",
            planta_origen="Planta sintética", fecha_inicio=date(2026, 1, 5), fecha_fin=date(2026, 1, 9),
            tipo_id=5, dias_calendario=5, tipo=SimpleNamespace(categoria="INJUSTIFICADA", descripcion="Prueba"))]

    def test_same_business_rules_as_flask_without_importing_or_running_flask(self):
        source = (settings.BASE_DIR / "legacy-flask/modules/indicadores/services.py").read_text(encoding="utf-8")
        tree = ast.parse(source)
        # Compara reglas puras contra el código original, sin cargar app, ORM o .env.
        selected = [node for node in tree.body if isinstance(node, (ast.Assign, ast.FunctionDef))
                    and not (isinstance(node, ast.FunctionDef) and node.name in {"empleados_dimension", "ausencias_periodo"})]
        original = {"calendar": calendar, "defaultdict": defaultdict, "date": date, "timedelta": timedelta,
                    "empleados_dimension": lambda *args: self.employees,
                    "ausencias_periodo": lambda start, end, *args: [event for event in self.events if event.fecha_inicio <= end and event.fecha_fin >= start]}
        exec(compile(ast.Module(body=selected, type_ignores=[]), "original_indicator_rules", "exec"), original)
        with patch.object(services, "empleados_dimension", original["empleados_dimension"]), patch.object(services, "ausencias_periodo", original["ausencias_periodo"]):
            for month in (0, 1, 2):
                expected = original["resumen_ausentismo"](2026, month)
                actual = services.resumen_ausentismo(2026, month)
                for row in actual["detalle"]:
                    for added in ("id", "type_code", "calendar_days"):
                        row.pop(added)
                self.assertEqual(actual, expected)

    def test_workdays_include_weekdays_only(self):
        self.assertEqual(services.dias_habiles(date(2026, 1, 9), date(2026, 1, 12)), 2)
        self.assertEqual(services.dias_habiles(date(2026, 1, 10), date(2026, 1, 11)), 0)
        self.assertEqual(services.dias_habiles(None, None), 0)

    def test_period_preserves_month_and_full_year_regression(self):
        self.assertEqual(services.periodo(2026, 2), (date(2026, 2, 1), date(2026, 2, 28)))
        self.assertEqual(services.periodo(2026, 0), (date(2026, 1, 1), date(2026, 12, 31)))

    def test_roles_enforced_before_database_queries(self):
        client = APIClient()
        for role in ("empleado", "supervisor", "recursos_humanos"):
            client.force_authenticate(user=SimpleNamespace(is_authenticated=True, rol=SimpleNamespace(nombre=role)))
            for route in ("absence", "absence/trend", "vacations"):
                self.assertEqual(client.get("/api/v1/indicators/" + route).status_code, 403)

    def test_api_contract_uses_calculated_data(self):
        client = APIClient()
        client.force_authenticate(user=SimpleNamespace(is_authenticated=True, rol=SimpleNamespace(nombre="gerencia")))
        with patch.object(services, "empleados_dimension", return_value=self.employees), patch.object(services, "ausencias_periodo", side_effect=lambda start, end, *args: [event for event in self.events if event.fecha_inicio <= end and event.fecha_fin >= start]):
            response = client.get("/api/v1/indicators/absence?year=2026&month=1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["absent_workdays"], 5)
        self.assertEqual(response.json()["active_employees"], 1)
        self.assertEqual(response.json()["categories"]["values"], [5])
        self.assertEqual(response.json()["weekdays"]["values"], [1, 1, 1, 1, 1])

    def test_bad_period_is_not_a_server_error(self):
        client = APIClient()
        client.force_authenticate(user=SimpleNamespace(is_authenticated=True, rol=SimpleNamespace(nombre="administrador")))
        self.assertEqual(client.get("/api/v1/indicators/absence?month=13").status_code, 400)
