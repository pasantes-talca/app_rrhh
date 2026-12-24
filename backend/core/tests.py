from django.test import SimpleTestCase


class ApiContractTests(SimpleTestCase):
    def test_health_contract(self):
        response = self.client.get("/api/v1/health", HTTP_HOST="127.0.0.1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")
        self.assertEqual(response.json()["service"], "talca-personas")

    def test_private_endpoints_reject_anonymous_access(self):
        session_response = self.client.get("/api/v1/auth/me", HTTP_HOST="127.0.0.1")
        employees_response = self.client.get("/api/v1/employees/", HTTP_HOST="127.0.0.1")
        self.assertIn(session_response.status_code, {401, 403})
        self.assertIn(employees_response.status_code, {401, 403})

    def test_react_collection_urls_do_not_redirect(self):
        for route in ("employees", "licenses", "notifications", "dashboard", "organization", "news", "absence"):
            response = self.client.get("/api/v1/" + route, HTTP_HOST="127.0.0.1")
            self.assertIn(response.status_code, {401, 403}, route)

    def test_bad_query_parameters_are_client_errors(self):
        from types import SimpleNamespace
        from rest_framework.test import APIClient
        client = APIClient()
        from unittest.mock import MagicMock
        permissions = MagicMock()
        permissions.all.return_value.exists.return_value = False
        permissions.filter.return_value.exists.return_value = False
        client.force_authenticate(user=SimpleNamespace(is_authenticated=True, rol=SimpleNamespace(nombre="gerencia"), permisos_asignados=permissions))
        for path in ("/api/v1/employees?page=x", "/api/v1/employees?page_size=0",
                     "/api/v1/vacations/calendar?month=13", "/api/v1/vacations/summary?year=x",
                     "/api/v1/dashboard?month=x", "/api/v1/absence?date_from=x"):
            self.assertEqual(client.get(path).status_code, 400, path)
