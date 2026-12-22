from copy import deepcopy
from io import BytesIO
from unittest.mock import patch

from pypdf import PdfReader
from core.testing import OfflineTestCase
from .layout import layout_ids, saved_layout, update_layout
from .models import OrganigramaVersion
from .references import mendoza_diagram
from .salta import ORGANIGRAMA_SALTA
from .services import ORGANIGRAMA, validate_chart


def rectangles(diagram):
    return {n['id']: (n['x'], n['y'], n['width'], n['height']) for n in diagram['nodes']}


class PreservedLayoutTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        guard = patch('estructura.views._versions_ready', return_value=True)
        guard.start()
        self.addCleanup(guard.stop)
        self.login(self.hr)

    def publish(self, site, response, chart):
        result = self.client.put('/api/v1/organization?site='+site,
                                 {'version': response['version'], 'chart': chart}, content_type='application/json', **self.headers)
        self.assertEqual(result.status_code, 200, result.content)
        return result.json()

    def test_both_sites_keep_every_rectangle_and_connector_after_caption_edits_reload_and_second_save(self):
        for site, base in [('mendoza', ORGANIGRAMA), ('salta', ORGANIGRAMA_SALTA)]:
            with self.subTest(site=site):
                initial = self.client.get('/api/v1/organization?site='+site).json()
                chart = validate_chart(base)
                chart['layout_ids'] = layout_ids(chart)
                chart['direccion']['nombre'] = 'Dirección editada sintética'
                chart['areas'][0]['nombre'] = 'Área editada sintética'
                chart['areas'][0]['responsable'] = ['Nuevo cargo sintético', 'Persona editada sintética']
                chart['areas'][0]['equipos'][0][1].append('Integrante agregado sintético')
                result = self.publish(site, initial, chart)
                diagram = result['layout_diagram']
                self.assertEqual(rectangles(diagram), rectangles(initial['layout_diagram']))
                self.assertEqual(diagram['edges'], initial['layout_diagram']['edges'])
                self.assertIn('Integrante agregado sintético', str(diagram['nodes']))
                self.assertIn('Persona editada sintética', str(diagram['nodes']))
                self.assertIn('Área editada sintética', str(diagram['nodes']))
                reload = self.client.get('/api/v1/organization?site='+site).json()
                self.assertEqual(reload['layout_diagram'], diagram)
                chart['areas'][0]['responsable'][1] = 'Segundo cambio sintético'
                again = self.publish(site, reload, chart)
                self.assertEqual(rectangles(again['layout_diagram']), rectangles(diagram))
                self.assertEqual(again['layout_diagram']['edges'], diagram['edges'])
                self.assertIn('Segundo cambio sintético', str(again['layout_diagram']['nodes']))
                revision = OrganigramaVersion.objects.get(pk=again['version'])
                self.assertEqual(revision.contenido['saved_layout']['diagram'], again['layout_diagram'])
                pdf = self.client.get('/api/v1/organization/pdf?site='+site)
                pages = PdfReader(BytesIO(b''.join(pdf.streaming_content))).pages
                self.assertEqual(len(pages), 1)
                self.assertIn('Segundo cambio', pages[0].extract_text())
                self.assertEqual(float(pages[0].mediabox.width), diagram['width'])

    def test_initial_mendoza_matches_all_drawio_geometry_and_has_no_unbound_slots(self):
        layout = saved_layout(ORGANIGRAMA, 'mendoza')
        self.assertEqual(layout['diagram'], mendoza_diagram())
        bound = [card for cards in layout['bindings'].values() for card in cards]
        self.assertEqual(len(bound), len(set(bound)))
        self.assertEqual(set(bound), set(rectangles(layout['diagram'])))

    def test_legacy_extra_branch_has_deterministic_geometry_until_its_first_new_save(self):
        historical = validate_chart(ORGANIGRAMA)
        historical['areas'][0]['equipos'].append(['Rama histórica sintética', ['Integrante sintético']])
        first = saved_layout(historical, 'mendoza')
        self.assertEqual(saved_layout(historical, 'mendoza'), first)
        edited = deepcopy(historical)
        edited['areas'][0]['equipos'][-1][1].append('Otro integrante')
        changed = update_layout(historical, edited, 'mendoza')['diagram']
        self.assertEqual(rectangles(changed), rectangles(first['diagram']))
        self.assertEqual(changed['edges'], first['diagram']['edges'])

    def test_editing_split_team_members_does_not_rewrite_its_leaders_caption(self):
        before = validate_chart(ORGANIGRAMA)
        current = deepcopy(before)
        current['areas'][3]['equipos'][0][1].append('Integrante sintético')
        initial = saved_layout(before, 'mendoza')
        result = update_layout(before, current, 'mendoza')
        leader = initial['bindings']['area-3-team-0'][0]
        self.assertEqual(next(n for n in result['diagram']['nodes'] if n['id'] == leader),
                         next(n for n in initial['diagram']['nodes'] if n['id'] == leader))
        self.assertEqual(rectangles(result['diagram']), rectangles(initial['diagram']))
        self.assertEqual(result['diagram']['edges'], initial['diagram']['edges'])

    def test_reordering_keeps_identities_slots_and_connectors_for_both_sites(self):
        for site, base in [('mendoza', ORGANIGRAMA), ('salta', ORGANIGRAMA_SALTA)]:
            before = validate_chart(base)
            before['layout_ids'] = layout_ids(before)
            current = deepcopy(before)
            current['areas'][0], current['areas'][1] = current['areas'][1], current['areas'][0]
            ids = current['layout_ids']
            current['layout_ids'] = {
                ('area-1'+path[6:] if path.startswith('area-0') else
                 'area-0'+path[6:] if path.startswith('area-1') and not path.startswith(('area-10', 'area-11')) else path): key
                for path, key in ids.items()
            }
            result = update_layout(before, current, site)
            self.assertEqual(result, saved_layout(before, site))

    def test_new_branch_keeps_existing_boxes_and_routes_around_every_box_then_survives_rename(self):
        previous = validate_chart(ORGANIGRAMA)
        previous['layout_ids'] = layout_ids(previous)
        current = deepcopy(previous)
        current['areas'][0]['equipos'].append(['Nueva rama sintética', ['Persona nueva']])
        current['layout_ids']['area-0-team-3'] = 'new-branch'
        initial = saved_layout(previous, 'mendoza')
        result = update_layout(previous, current, 'mendoza')
        new_diagram = result['diagram']
        self.assertEqual({key: rectangles(new_diagram)[key] for key in rectangles(initial['diagram'])}, rectangles(initial['diagram']))
        self.assertEqual(new_diagram['edges'][:-1], initial['diagram']['edges'])
        self.assertEqual(len(new_diagram['nodes']), len(initial['diagram']['nodes'])+1)
        edge = new_diagram['edges'][-1]
        for (x1, y1), (x2, y2) in zip(edge['points'], edge['points'][1:]):
            self.assertTrue(x1 == x2 or y1 == y2)
            for node in new_diagram['nodes']:
                left, top, right, bottom = node['x'], node['y'], node['x']+node['width'], node['y']+node['height']
                crosses = (left < x1 < right and max(y1, y2) > top and min(y1, y2) < bottom) if x1 == x2 else (
                    top < y1 < bottom and max(x1, x2) > left and min(x1, x2) < right)
                self.assertFalse(crosses, (edge['id'], node['id']))
        current['saved_layout'] = result
        renamed = deepcopy(current)
        renamed['areas'][0]['equipos'][-1][0] = 'Rama renombrada'
        again = update_layout(current, renamed, 'mendoza')
        self.assertEqual(rectangles(again['diagram']), rectangles(new_diagram))
        self.assertEqual(again['diagram']['edges'], new_diagram['edges'])
        self.assertIn('Rama renombrada', str(again['diagram']['nodes']))

    def test_removing_branch_only_removes_its_boxes_and_related_connectors(self):
        previous = validate_chart(ORGANIGRAMA)
        previous['layout_ids'] = layout_ids(previous)
        current = deepcopy(previous)
        current['areas'][0]['equipos'].pop()
        del current['layout_ids']['area-0-team-2']
        initial = saved_layout(previous, 'mendoza')
        removed = set(initial['bindings']['area-0-team-2'])
        result = update_layout(previous, current, 'mendoza')['diagram']
        self.assertEqual(rectangles(result), {k: v for k, v in rectangles(initial['diagram']).items() if k not in removed})
        self.assertEqual(result['edges'], [e for e in initial['diagram']['edges'] if e['source'] not in removed and e['target'] not in removed])

    def test_explicit_reparenting_changes_only_incoming_connector_not_boxes(self):
        before = validate_chart(ORGANIGRAMA_SALTA)
        before['layout_ids'] = layout_ids(before)
        current = deepcopy(before)
        current['areas'][0]['reporta_a'] = 'operaciones'
        initial = saved_layout(before, 'salta')
        result = update_layout(before, current, 'salta')['diagram']
        target = initial['bindings']['area-0'][0]
        self.assertEqual(rectangles(result), rectangles(initial['diagram']))
        self.assertEqual([e for e in result['edges'] if e['target'] != target], [e for e in initial['diagram']['edges'] if e['target'] != target])
        self.assertEqual(next(e for e in result['edges'] if e['target'] == target)['source'], 'operations')

    def test_geometry_is_server_owned_and_invalid_duplicate_identities_are_rejected(self):
        initial = self.client.get('/api/v1/organization?site=mendoza').json()
        chart = validate_chart(ORGANIGRAMA)
        chart['saved_layout'] = {'diagram': {'nodes': [], 'width': 999999999}}
        result = self.publish('mendoza', initial, chart)
        self.assertEqual(result['layout_diagram'], initial['layout_diagram'])
        chart['layout_ids'] = {**layout_ids(chart), 'area-0': 'operations'}
        response = self.client.put('/api/v1/organization?site=mendoza', {'version': result['version'], 'chart': chart}, content_type='application/json', **self.headers)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(OrganigramaVersion.objects.count(), 1)

    def test_explicit_additional_operations_link_is_updated_without_moving_primary_tree(self):
        before = validate_chart(ORGANIGRAMA_SALTA)
        before['layout_ids'] = layout_ids(before)
        index = next(i for i, a in enumerate(before['areas']) if a.get('vinculo_operaciones'))
        current = deepcopy(before)
        current['areas'][index]['vinculo_operaciones'] = [0, 0]
        initial = saved_layout(before, 'salta')
        old_target = initial['bindings'][f'area-{index}-team-0'][0]
        new_target = initial['bindings'][f'area-{index}-team-0-team-0'][0]
        result = update_layout(before, current, 'salta')
        self.assertEqual(rectangles(result['diagram']), rectangles(initial['diagram']))
        self.assertFalse(any(e['source'] == 'operations' and e['target'] == old_target for e in result['diagram']['edges']))
        self.assertTrue(any(e['source'] == 'operations' and e['target'] == new_target for e in result['diagram']['edges']))
        unchanged = [e for e in initial['diagram']['edges'] if not (e['source'] == 'operations' and e['target'] == old_target)]
        self.assertEqual(result['diagram']['edges'][:-1], unchanged)
        current['saved_layout'] = result
        removed = deepcopy(current)
        del removed['areas'][index]['vinculo_operaciones']
        final = update_layout(current, removed, 'salta')['diagram']
        self.assertEqual(final['edges'], unchanged)
        self.assertEqual(rectangles(final), rectangles(initial['diagram']))
