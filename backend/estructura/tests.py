from copy import deepcopy
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase
from rest_framework.test import APIClient
from pypdf import PdfReader

from .services import ORGANIGRAMA, validate_chart


class OrganizationTests(SimpleTestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = SimpleNamespace(pk=7, is_authenticated=True, rol=SimpleNamespace(nombre="gerencia"))
        self.user.permisos_asignados = MagicMock()
        self.user.permisos_asignados.all.return_value.exists.return_value = False
        self.client.force_authenticate(user=self.user)
        # Personas sintéticas; no acceso a PostgreSQL ni importación de Flask.
        self.chart = {"direccion": {"cargo": "Dirección", "nombre": "Persona Uno"},
                      "operaciones": {"cargo": "Operaciones", "nombre": "Persona Dos"},
                      "areas": [{"nombre": "Área de prueba", "color": "red", "icono": "bi-people",
                                 "responsable": ["Responsable", "Persona Tres"],
                                 "equipos": [["Equipo", ["Persona Cuatro"]]]}]}
        self.loader = patch("estructura.views._load", return_value=(self.chart, "initial", None, True))
        self.loader.start()
        self.addCleanup(self.loader.stop)

    def test_contract_and_utf8(self):
        response = self.client.get("/api/v1/organization")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["areas"][0]["name"], "Área de prueba")
        self.assertEqual(response.json()["total_people"], 4)
        self.assertTrue(response.json()["can_edit"])

    def test_search_keeps_full_headcount(self):
        response = self.client.get("/api/v1/organization?q=inexistente")
        self.assertEqual(response.json()["areas"], [])
        self.assertEqual(response.json()["total_people"], 4)

    def test_unauthenticated_is_denied(self):
        self.client.force_authenticate(user=None)
        self.assertIn(self.client.get("/api/v1/organization").status_code, (401, 403))

    def test_employee_can_read_but_not_edit_or_export(self):
        for role in ("empleado", "supervisor"):
            self.user.rol.nombre = role
            self.assertEqual(self.client.get("/api/v1/organization").status_code, 200)
            self.assertFalse(self.client.get("/api/v1/organization").json()["can_edit"])
            self.assertEqual(self.client.put("/api/v1/organization", {}, format="json").status_code, 403)
            self.assertEqual(self.client.get("/api/v1/organization/pdf").status_code, 403)

    def test_export_is_real_pdf(self):
        response = self.client.get("/api/v1/organization/pdf")
        self.assertEqual(response.status_code, 200)
        content = b"".join(response.streaming_content)
        self.assertTrue(content.startswith(b"%PDF"))
        text = "".join(page.extract_text() for page in PdfReader(BytesIO(content)).pages)
        self.assertIn("Persona Cuatro", text)
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_management_roles_can_edit_and_export(self):
        for role in ("recursos_humanos", "gerencia", "administrador"):
            with self.subTest(role=role):
                self.user.rol.nombre = role
                response = self.client.get("/api/v1/organization")
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.json()["can_edit"])
                with patch("estructura.views.transaction.atomic"), patch(
                    "estructura.views.OrganigramaVersion.objects.create",
                    return_value=SimpleNamespace(id="next"),
                ) as create:
                    response = self.client.put("/api/v1/organization", {
                        "version": "initial", "chart": self.chart,
                    }, format="json")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(create.call_args.kwargs["publicado_por"], self.user.pk)
                response = self.client.get("/api/v1/organization/pdf")
                self.assertEqual(response.status_code, 200)
                self.assertTrue(b"".join(response.streaming_content).startswith(b"%PDF"))

    def test_version_conflict_cannot_write(self):
        with patch("estructura.views.OrganigramaVersion.objects.create") as create:
            response = self.client.put("/api/v1/organization", {"version": "stale", "chart": self.chart}, format="json")
        self.assertEqual(response.status_code, 409)
        create.assert_not_called()

    def test_invalid_chart_cannot_write(self):
        response = self.client.put("/api/v1/organization", {"version": "initial", "chart": {}}, format="json")
        self.assertEqual(response.status_code, 400)

    def test_missing_schema_does_not_create_it(self):
        with patch("estructura.views._load", return_value=(self.chart, "initial", None, False)):
            response = self.client.put("/api/v1/organization", {"version": "initial", "chart": self.chart}, format="json")
        self.assertEqual(response.status_code, 503)

    def test_revision_is_append_only(self):
        with patch("estructura.views.transaction.atomic"), patch("estructura.views.OrganigramaVersion.objects.create", return_value=SimpleNamespace(id="next")) as create:
            response = self.client.put("/api/v1/organization", {"version": "initial", "chart": self.chart}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(create.call_args.kwargs["anterior"], "initial")
        self.assertEqual(create.call_args.kwargs["publicado_por"], 7)
        self.assertEqual(response.json()["version"], "next")

    def test_constraints_match_original_structure(self):
        self.assertEqual(len(validate_chart(deepcopy(ORGANIGRAMA))["areas"]), len(ORGANIGRAMA["areas"]))
        self.chart["areas"][0]["equipos"][0][1] = ["x"] * 301
        with self.assertRaises(ValueError):
            validate_chart(self.chart)
