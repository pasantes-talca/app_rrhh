from unittest.mock import patch
from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIClient


@override_settings(ALLOWED_HOSTS=["testserver"], CSRF_TRUSTED_ORIGINS=["http://127.0.0.1:5173"])
class LoginSecurityTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient(enforce_csrf_checks=True)

    def test_login_without_csrf_never_authenticates(self):
        with patch("usuarios.views.authenticate") as authenticate:
            response = self.client.post("/api/v1/auth/login", {"username": "persona", "password": "not-real"}, format="json")
        self.assertEqual(response.status_code, 403)
        authenticate.assert_not_called()

    def test_anonymous_csrf_is_available_for_login(self):
        response = self.client.get("/api/v1/auth/csrf")
        self.assertEqual(response.status_code, 200)
        self.assertIn("csrftoken", response.cookies)
        self.assertTrue(response.cookies["csrftoken"]["httponly"])

    def test_vite_origin_and_token_reach_authentication(self):
        token = self.client.get("/api/v1/auth/csrf").json()["csrf_token"]
        with patch("usuarios.views.authenticate", return_value=None) as authenticate:
            response = self.client.post("/api/v1/auth/login", {"username": "persona", "password": "not-real"},
                format="json", HTTP_X_CSRF_TOKEN=token, HTTP_ORIGIN="http://127.0.0.1:5173")
        self.assertEqual(response.status_code, 401)
        authenticate.assert_called_once()

    def test_untrusted_origin_rejected_even_with_token(self):
        token = self.client.get("/api/v1/auth/csrf").json()["csrf_token"]
        with patch("usuarios.views.authenticate") as authenticate:
            response = self.client.post("/api/v1/auth/login", {"username": "persona", "password": "not-real"},
                format="json", HTTP_X_CSRF_TOKEN=token, HTTP_ORIGIN="https://untrusted.invalid")
        self.assertEqual(response.status_code, 403)
        authenticate.assert_not_called()
