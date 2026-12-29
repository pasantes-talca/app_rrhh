from copy import deepcopy
from io import BytesIO

from django.test import SimpleTestCase
from pypdf import PdfReader
from reportlab.pdfbase import pdfmetrics

from .diagram import diagram_font, diagram_lines, diagram_text, source_diagram_pdf
from .layout import saved_layout
from .salta import ORGANIGRAMA_SALTA
from .services import ORGANIGRAMA


class HorizontalOrganizationPdfTests(SimpleTestCase):
    def test_both_sites_use_one_landscape_page_with_embedded_text_and_no_bitmaps(self):
        for site, chart in [('mendoza', ORGANIGRAMA), ('salta', ORGANIGRAMA_SALTA)]:
            with self.subTest(site=site):
                diagram = saved_layout(chart, site)['diagram']
                before = deepcopy(diagram)
                reader = PdfReader(source_diagram_pdf(diagram, site.title()))
                self.assertEqual(len(reader.pages), 1)
                page = reader.pages[0]
                self.assertGreater(float(page.mediabox.width), float(page.mediabox.height))
                self.assertEqual(float(page.mediabox.width), diagram['width'])
                self.assertEqual(float(page.mediabox.height), diagram['height'])
                self.assertEqual(len(page.images), 0)
                fonts = page['/Resources']['/Font'].get_object().values()
                self.assertTrue(any('/FontFile2' in font.get_object().get('/FontDescriptor', {}) for font in fonts))
                self.assertNotIn('/PrintScaling', reader.trailer['/Root'].get('/ViewerPreferences', {}))
                self.assertEqual(reader.metadata.author, 'Talca Capital Humano')
                text = ' '.join(page.extract_text().split())
                for node in diagram['nodes']:
                    for value in [node['title'], *node['members']]:
                        if value:
                            self.assertIn(' '.join(value.split()), text)
                    size, height, _ = diagram_text(node, diagram_font())
                    self.assertEqual(size, 14)  # Ninguna letra inicial se miniaturiza para caber en A4.
                    self.assertLessEqual(height, node['height'] - 24)
                self.assertEqual(diagram, before)

    def test_portrait_layout_adds_horizontal_room_without_rotating_or_reflowing_boxes(self):
        diagram = {'width': 400, 'height': 700, 'source': 'Versión sintética', 'focus_id': 'root',
            'nodes': [{'id': 'root', 'title': 'Dirección & Finanzas <equipo>', 'members': ['Muñoz Álvarez'],
                       'x': 20, 'y': 30, 'width': 240, 'height': 110}], 'edges': []}
        before = deepcopy(diagram)
        page = PdfReader(source_diagram_pdf(diagram)).pages[0]
        self.assertGreater(float(page.mediabox.width), float(page.mediabox.height))
        self.assertEqual(float(page.mediabox.height), 700)
        text = ' '.join(page.extract_text().split())
        self.assertIn('Dirección & Finanzas <equipo>', text)
        self.assertIn('Muñoz Álvarez', text)
        self.assertEqual(diagram, before)

    def test_long_words_wrap_without_losing_characters(self):
        text = 'ÁÉÍÓÚÑ' * 20
        font = diagram_font()
        lines = diagram_lines(text, font, 14, 100)
        self.assertEqual(''.join(lines), text)
        self.assertTrue(all(pdfmetrics.stringWidth(line, font, 14) <= 100 for line in lines))

    def test_empty_titles_do_not_add_an_artificial_gap_before_names(self):
        node = {'title': '', 'members': ['Persona Uno', 'Persona Dos'], 'width': 260, 'height': 100}
        size, height, blocks = diagram_text(node, diagram_font())
        self.assertEqual(size, 14)
        self.assertEqual(height, 37)
        self.assertTrue(all(not bold for _, bold in blocks))
