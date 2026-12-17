from copy import deepcopy
from unittest.mock import patch

from django.utils import timezone
from core.testing import OfflineTestCase
from .models import OrganigramaVersion
from .references import mendoza_diagram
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
        self.assertEqual(data['areas'][0]['name'],'Área publicada de prueba')
        salta=self.client.get('/api/v1/organization?site=salta').json()
        self.assertEqual(salta['version'],'initial-salta')
        self.assertNotIn('diagram',salta)
        self.assertIn('Adolfo Li',str(salta['areas']))
