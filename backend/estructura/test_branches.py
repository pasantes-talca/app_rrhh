from copy import deepcopy
from pypdf import PdfReader
from django.test import SimpleTestCase
from .services import validate_chart, chart_pdf


class OrganizationBranchTests(SimpleTestCase):
    def setUp(self):
        from .tests import OrganizationTests
        OrganizationTests.setUp(self)
        self.chart['areas'][0]['equipos'][0].append([['Subrama',['Persona Cinco'],[['Turno',['Persona Seis']]]]])

    def test_nested_branches_survive_validation_search_and_export(self):
        chart=validate_chart(deepcopy(self.chart))
        self.assertEqual(chart['areas'][0]['equipos'][0][2][0][2][0][1],['Persona Seis'])
        response=self.client.get('/api/v1/organization?q=Persona Seis')
        self.assertEqual(response.status_code,200)
        row=response.json()
        self.assertEqual(row['total_people'],6)
        self.assertEqual(row['areas'][0]['teams'][0]['children'][0]['children'][0]['members'],['Persona Seis'])
        reader=PdfReader(chart_pdf(chart))
        text=' '.join(page.extract_text() for page in reader.pages)
        self.assertIn('Persona Seis',text)
        self.assertIn('Esquema jerárquico',text)
        self.assertGreaterEqual(len(reader.pages),2)
        self.assertTrue(any(b' l' in page.get_contents().get_data() for page in reader.pages))

    def test_excessive_depth_is_rejected_without_silently_truncating(self):
        child=['Rama',[]]
        self.chart['areas'][0]['equipos']=[child]
        for _ in range(9):
            next_child=['Subrama',[]]
            child.append([next_child])
            child=next_child
        with self.assertRaises(ValueError):
            validate_chart(self.chart)

    def test_large_pdf_contains_every_member_and_repeats_continuation_context(self):
        self.chart['areas'][0]['equipos']=[['Equipo grande',[f'Integrante sintético {i:03}' for i in range(150)]]]
        reader=PdfReader(chart_pdf(self.chart))
        text=' '.join(page.extract_text() for page in reader.pages)
        for i in range(150):
            self.assertIn(f'Integrante sintético {i:03}',text)
        self.assertIn('continuación',text)
