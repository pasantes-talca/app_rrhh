from copy import deepcopy
from io import BytesIO
from unittest.mock import patch
from django.utils import timezone
from pypdf import PdfReader
from core.testing import OfflineTestCase
from licencias.models import EmpleadoLegacy
from .layout import layout_ids
from .models import OrganigramaVersion
from .services import validate_chart


class VisualOrganizationEditorTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        guard = patch('estructura.views._versions_ready', return_value=True)
        guard.start()
        self.addCleanup(guard.stop)
        self.login(self.hr)
        self.chart = validate_chart({
            'direccion': {'cargo': 'Dirección', 'nombre': 'Persona Uno'},
            'operaciones': {'cargo': 'Operaciones', 'nombre': 'Persona Dos'},
            'areas': [
                {'nombre': 'Área Uno', 'color': 'red', 'icono': 'bi-people',
                 'responsable': ['Responsable', 'Persona Tres'], 'equipos': [['Equipo A', ['Persona Cuatro']]]},
                {'nombre': 'Área Dos', 'color': 'blue', 'icono': 'bi-people',
                 'responsable': ['Responsable', 'Persona Cinco'], 'equipos': []},
            ],
        })
        self.chart['layout_ids'] = layout_ids(self.chart)
        OrganigramaVersion.objects.create(id='visual-initial', anterior='initial-salta',
            contenido={**self.chart, 'site': 'salta'}, publicado_por=self.hr.pk, publicado_en=timezone.now())
        self.initial = self.client.get('/api/v1/organization?site=salta').json()

    def submit(self, chart, preview=False, version='visual-initial'):
        return self.client.put('/api/v1/organization'+('/preview' if preview else '')+'?site=salta',
                               {'version': version, 'chart': chart}, content_type='application/json', **self.headers)

    def test_preview_and_publish_move_only_selected_box_and_its_connectors_then_reload_and_export(self):
        employee_before = list(EmpleadoLegacy.objects.order_by('pk').values())
        old = self.initial['layout_diagram']
        key = self.initial['layout_bindings']['area-0-team-0'][0]
        node = next(n for n in old['nodes'] if n['id'] == key)
        rectangle = {field: node[field] for field in ['x', 'y', 'width', 'height']}
        rectangle['x'] += 20
        rectangle['y'] += 10
        chart = deepcopy(self.chart)
        chart['layout_overrides'] = {key: rectangle}
        response = self.submit(chart, preview=True)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(OrganigramaVersion.objects.count(), 1)
        preview = response.json()['layout_diagram']
        for current, previous in zip(preview['nodes'], old['nodes']):
            if current['id'] == key:
                self.assertEqual({field: current[field] for field in rectangle}, rectangle)
            else:
                self.assertEqual(current, previous)
        for current, previous in zip(preview['edges'], old['edges']):
            if key not in (previous['source'], previous['target']):
                self.assertEqual(current, previous)
        response = self.submit(chart)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()['layout_diagram'], preview)
        self.assertEqual(self.client.get('/api/v1/organization?site=salta').json()['layout_diagram'], preview)
        self.assertEqual(list(EmpleadoLegacy.objects.order_by('pk').values()), employee_before)
        pdf = self.client.get('/api/v1/organization/pdf?site=salta')
        page = PdfReader(BytesIO(b''.join(pdf.streaming_content))).pages[0]
        self.assertEqual(float(page.mediabox.width), preview['width'])
        self.assertIn('Equipo A', page.extract_text())

    def test_invalid_geometry_and_unknown_nodes_never_create_versions(self):
        key = self.initial['layout_bindings']['direction'][0]
        valid = {'x': 30, 'y': 30, 'width': 260, 'height': 120}
        for identifier, rect in [('unknown', valid), (key, {**valid, 'x': -1}),
                                  (key, {**valid, 'width': True}), (key, {**valid, 'height': 20001}),
                                  (key, {**valid, 'x': '10'}), (key, {**valid, 'title': 'Injected'}),
                                  (key, {'x': 10})]:
            for preview in [False, True]:
                with self.subTest(identifier=identifier, rect=rect, preview=preview):
                    chart = {**self.chart, 'layout_overrides': {identifier: rect}}
                    self.assertEqual(self.submit(chart, preview=preview).status_code, 400)
        self.assertEqual(OrganigramaVersion.objects.count(), 1)

    def test_preview_permissions_csrf_and_version_conflict(self):
        self.assertEqual(self.submit(self.chart, preview=True, version='old').status_code, 409)
        self.login(self.owner)
        self.assertEqual(self.submit(self.chart, preview=True).status_code, 403)
        self.login(self.hr)
        self.assertEqual(self.client.put('/api/v1/organization/preview?site=salta', {}, content_type='application/json').status_code, 403)
        self.assertEqual(OrganigramaVersion.objects.count(), 1)

    def test_resize_preserves_geometry_on_subsequent_text_edit_and_other_site(self):
        key = self.initial['layout_bindings']['area-0-team-0'][0]
        node = next(n for n in self.initial['layout_diagram']['nodes'] if n['id'] == key)
        chart = deepcopy(self.chart)
        chart['layout_overrides'] = {key: {field: node[field] for field in ['x', 'y', 'width', 'height']}}
        chart['layout_overrides'][key]['height'] += 20
        response = self.submit(chart)
        self.assertEqual(response.status_code, 200, response.content)
        first = response.json()
        chart.pop('layout_overrides')
        chart['areas'][0]['equipos'][0][0] = 'Equipo renombrado'
        response = self.submit(chart, version=first['version'])
        self.assertEqual(response.status_code, 200, response.content)
        after = response.json()['layout_diagram']
        self.assertEqual([(n['x'], n['y'], n['width'], n['height']) for n in first['layout_diagram']['nodes']],
                         [(n['x'], n['y'], n['width'], n['height']) for n in after['nodes']])
        self.assertEqual(first['layout_diagram']['edges'], after['edges'])
        self.assertEqual(self.client.get('/api/v1/organization?site=mendoza').json()['version'], 'initial')
