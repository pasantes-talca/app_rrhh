from copy import deepcopy
from unittest.mock import MagicMock, patch

from django.utils import timezone
from core.testing import OfflineTestCase
from .models import OrganigramaVersion
from .references import mendoza_diagram
from .diagram import connector, source_diagram_pdf
from .services import LEGACY_ORGANIGRAMA, ORGANIGRAMA, separate_mendoza_areas, validate_chart


class OrganizationDiagramTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        guard=patch('estructura.views._versions_ready',return_value=True)
        guard.start()
        self.addCleanup(guard.stop)

    def test_mendoza_separates_quality_safety_systems_and_legal_without_reassigning_employees(self):
        response=self.client.get('/api/v1/organization?site=mendoza')
        self.assertEqual(response.status_code,200)
        areas={area['name']:area for area in response.json()['areas']}
        self.assertNotIn('Calidad, Seguridad y Tecnología',areas)
        self.assertEqual(areas['Calidad y Jarabe']['manager']['name'],'Agustin Rodriguez')
        self.assertEqual(areas['Sistemas']['manager']['name'],'Daniel Rinaldi')
        self.assertEqual(areas['Higiene y Seguridad']['manager']['name'],'Celeste Rosales')
        self.assertEqual(areas['Higiene y Seguridad']['reporting_style'],'funcional')
        self.assertEqual(areas['Legales']['reports_to'],'direccion')
        self.assertIsNone(self.employee.supervisor_id)
        self.assertFalse(OrganigramaVersion.objects.exists())

    def test_normalization_is_idempotent_and_preserves_history_and_custom_changes(self):
        historical=validate_chart(deepcopy(LEGACY_ORGANIGRAMA))
        for area in historical['areas']:
            area.setdefault('reporta_a','operaciones')
            area.setdefault('tipo_relacion','jerarquica')
        revision=OrganigramaVersion.objects.create(id='historical',anterior='initial',contenido=historical,
            publicado_por=self.hr.pk,publicado_en=timezone.now())
        data=self.client.get('/api/v1/organization?site=mendoza').json()
        self.assertEqual(len(data['areas']),12)
        self.assertEqual(data['version'],'historical')
        self.assertIn('diagram',data)
        revision.refresh_from_db()
        self.assertEqual(revision.contenido,historical)
        self.assertEqual(separate_mendoza_areas(ORGANIGRAMA),ORGANIGRAMA)
        changed=deepcopy(historical)
        changed['areas'][-1]['responsable'][1]='Responsable editado por RRHH'
        self.assertEqual(separate_mendoza_areas(changed),changed)

    def test_source_contains_every_drawio_box_and_connection_with_no_embedded_html(self):
        diagram=mendoza_diagram()
        self.assertEqual(diagram['sha256'],'12a6cd03094cd72eab7cdc63fd35d3668719c3399456e60d128187e67af4a649')
        self.assertEqual(len(diagram['nodes']),45)
        self.assertEqual(len(diagram['edges']),46)
        ids={node['id'] for node in diagram['nodes']}
        self.assertIn(diagram['focus_id'],ids)
        for node in diagram['nodes']:
            self.assertNotIn('<',node['title'])
            self.assertGreaterEqual(node['x'],0)
            self.assertLessEqual(node['x']+node['width'],diagram['width'])
        for edge in diagram['edges']:
            for key in ('source','target'):
                if edge[key]: self.assertIn(edge[key],ids)
            for (x1,y1),(x2,y2) in zip(edge['points'],edge['points'][1:]):
                self.assertTrue(x1==x2 or y1==y2)

    def test_edited_revision_uses_live_hierarchy_not_stale_drawio_and_salta_is_unchanged(self):
        custom=validate_chart(deepcopy(ORGANIGRAMA))
        custom['areas'][0]['nombre']='Área publicada de prueba'
        OrganigramaVersion.objects.create(id='custom',anterior='initial',contenido=custom,
            publicado_por=self.hr.pk,publicado_en=timezone.now())
        data=self.client.get('/api/v1/organization?site=mendoza').json()
        self.assertNotIn('diagram',data)
        self.assertEqual(data['reference_diagram'],mendoza_diagram())
        self.assertEqual(data['areas'][0]['name'],'Área publicada de prueba')
        salta=self.client.get('/api/v1/organization?site=salta').json()
        self.assertEqual(salta['version'],'initial-salta')
        self.assertNotIn('diagram',salta)
        self.assertIn('Adolfo Li',str(salta['areas']))
        self.assertNotIn('reference_diagram',salta)

    def test_drawio_text_keeps_titles_and_individual_names_without_merging_html_blocks(self):
        nodes={node['id']:node for node in mendoza_diagram()['nodes']}
        self.assertEqual(nodes['b4K4k2bPxyqR2nurqcy7-32']['title'],'Supervisores de Producción')
        self.assertEqual(nodes['b4K4k2bPxyqR2nurqcy7-32']['members'],['Marcelo Paez','Jorge Sotelo','Juan Sevilla','Darío Azzolina'])
        self.assertEqual(nodes['q83e9-orNUxtLjw2ndh3-12']['members'][:2],['Emiliano Calle','Fabián Cordoba'])
        self.assertEqual(nodes['b4K4k2bPxyqR2nurqcy7-29']['title'],'Gerente Canal Supermercados')

    def test_source_pdf_uses_exact_drawio_even_with_an_independent_published_revision(self):
        custom=validate_chart(deepcopy(ORGANIGRAMA))
        custom['areas'][0]['nombre']='Área publicada de prueba'
        revision=OrganigramaVersion.objects.create(id='custom-pdf',anterior='initial',contenido=custom,
            publicado_por=self.hr.pk,publicado_en=timezone.now())
        self.login(self.hr)
        with patch('estructura.diagram.source_diagram_pdf',wraps=source_diagram_pdf) as render:
            response=self.client.get('/api/v1/organization/pdf?site=mendoza&layout=source')
            self.assertEqual(response.status_code,200)
            self.assertEqual(b''.join(response.streaming_content)[:4],b'%PDF')
            render.assert_called_once_with(mendoza_diagram())
        revision.refresh_from_db()
        self.assertEqual(revision.contenido,custom)
        self.assertEqual(self.client.get('/api/v1/organization/pdf?site=mendoza&layout=invalid').status_code,400)
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/organization/pdf?site=mendoza&layout=source').status_code,403)

    def test_pdf_preserves_every_original_connection_and_its_arrow_style(self):
        diagram=mendoza_diagram()
        with patch('estructura.diagram.connector') as draw:
            document=source_diagram_pdf(diagram)
        self.assertEqual(document.getvalue()[:4],b'%PDF')
        self.assertEqual(draw.call_count,len(diagram['edges']))
        for call,edge in zip(draw.call_args_list,diagram['edges']):
            self.assertEqual(call.args[1],[(x,diagram['height']-y) for x,y in edge['points']])
            self.assertEqual(call.kwargs,{'dashed':edge['dashed'],'arrow':edge['arrow']})

    def test_pdf_connector_draws_small_classic_tip_only_for_arrowed_relationships(self):
        canvas=MagicMock()
        connector(canvas,[(0,0),(0,20)])
        self.assertEqual(canvas.drawPath.call_count,2)
        self.assertEqual(canvas.drawPath.call_args.kwargs,{'fill':1,'stroke':0})
        canvas.beginPath.return_value.lineTo.assert_any_call(0,20)
        canvas.restoreState.assert_called_once()
        canvas.reset_mock()
        connector(canvas,[(0,0),(0,20),(0,20)],dashed=True,arrow=False)
        canvas.setDash.assert_called_once_with(3,6)
        self.assertEqual(canvas.drawPath.call_count,1)
