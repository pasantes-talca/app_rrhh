from copy import deepcopy
import hashlib
from io import BytesIO

from PIL import Image
from django.utils import timezone

from core.testing import OfflineTestCase
from .models import OrganigramaVersion
from .references import ROOT, manifest, same_chart
from .salta import ORGANIGRAMA_SALTA
from .services import ORGANIGRAMA, validate_chart


class OrganizationReferenceTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        from unittest.mock import patch
        guard=patch('estructura.views._versions_ready', return_value=True)
        guard.start()
        self.addCleanup(guard.stop)

    def test_reference_documents_have_every_page_and_match_original_hashes(self):
        for site,count in [('mendoza',13),('salta',1)]:
            with self.subTest(site=site):
                source=manifest()[site]
                self.assertEqual(len(source['pages']),count)
                self.assertEqual(hashlib.sha256((ROOT/f'{site}.pdf').read_bytes()).hexdigest(),source['sha256'])
                response=self.client.get('/api/v1/organization?site='+site)
                self.assertEqual(response.status_code,200)
                self.assertEqual(response.json()['reference']['matches_current'],site=='salta')
                for page,metadata in enumerate(source['pages'],1):
                    image=self.client.get(f'/api/v1/organization/reference/{page}?site={site}')
                    self.assertEqual(image.status_code,200)
                    content=b''.join(image.streaming_content)
                    with Image.open(BytesIO(content)) as bitmap:
                        self.assertEqual(bitmap.size,(metadata['width'],metadata['height']))
                    self.assertEqual(image['Cache-Control'],'private, no-store')

    def test_images_require_consult_permission_and_do_not_allow_other_files(self):
        for path in ['/api/v1/organization/reference/14?site=mendoza',
                     '/api/v1/organization/reference/2?site=salta',
                     '/api/v1/organization/reference/0?site=salta']:
            self.assertEqual(self.client.get(path).status_code,404)
        self.assertEqual(self.client.get('/api/v1/organization/reference/1?site=../../.env').status_code,400)
        from usuarios.models import PermisoUsuario
        PermisoUsuario.objects.create(usuario=self.owner,modulo='estructura',accion='consultar',permitido=False,actualizado_en=timezone.now())
        self.assertEqual(self.client.get('/api/v1/organization/reference/1?site=salta').status_code,403)
        self.client.logout()
        self.assertIn(self.client.get('/api/v1/organization/reference/1?site=salta').status_code,(401,403))

    def test_both_sites_export_native_scheme_and_original_salta_remains_available_explicitly(self):
        self.login(self.hr)
        for site in ['mendoza','salta']:
            response=self.client.get('/api/v1/organization/pdf?site='+site)
            self.assertEqual(response.status_code,200)
            content=b''.join(response.streaming_content)
            from pypdf import PdfReader
            pages=PdfReader(BytesIO(content)).pages
            self.assertEqual(len(pages),1)
            if site=='mendoza':
                self.assertIn('Celeste Rosales',pages[0].extract_text())
                self.assertIn('Daniel Rinaldi',pages[0].extract_text())
            else:
                self.assertIn('Adolfo Li',pages[0].extract_text())
                original=self.client.get('/api/v1/organization/pdf?site=salta&layout=source')
                self.assertEqual(hashlib.sha256(b''.join(original.streaming_content)).hexdigest(),manifest()[site]['sha256'])
        updated=validate_chart(deepcopy(ORGANIGRAMA_SALTA))
        updated['site']='salta'
        updated['areas'][0]['nombre']='Contabilidad editada sintética'
        OrganigramaVersion.objects.create(id='changed',anterior='initial-salta',contenido=updated,
                                           publicado_por=self.hr.pk,publicado_en=timezone.now())
        response=self.client.get('/api/v1/organization?site=salta')
        self.assertFalse(response.json()['reference']['matches_current'])
        self.assertEqual(response.json()['areas'][0]['name'],'Contabilidad editada sintética')
        response=self.client.get('/api/v1/organization/pdf?site=salta')
        self.assertNotEqual(hashlib.sha256(b''.join(response.streaming_content)).hexdigest(),manifest()['salta']['sha256'])
        self.assertEqual(OrganigramaVersion.objects.count(),1)

    def test_salta_preserves_direct_reports_and_nested_roles_from_document(self):
        areas={area['nombre']:area for area in validate_chart(ORGANIGRAMA_SALTA)['areas']}
        self.assertEqual({name for name,area in areas.items() if area.get('reporta_a')=='direccion'},
                         {'Contabilidad','Finanzas','Abastecimiento y Logística'})
        self.assertEqual(areas['Finanzas']['equipos'][0][2][0][1],['Gonzalo López'])
        logistics=areas['Abastecimiento y Logística']
        self.assertEqual(logistics['vinculo_operaciones'],[0])
        self.assertEqual(logistics['equipos'][0][1],['Mónica Jiménez'])
        self.assertEqual(logistics['equipos'][0][2][0][2][0][1],['Joaquín Conde'])
        self.assertEqual(areas['Canal Preventa']['equipos'][0][2][0][0],'Preventistas')
        self.assertEqual(areas['Seguridad e Higiene']['tipo_relacion'],'funcional')
        self.assertEqual(len(areas['Contabilidad']['equipos']),3)

    def test_invalid_links_are_rejected_and_defaults_do_not_change_reference_identity(self):
        chart=deepcopy(ORGANIGRAMA_SALTA)
        for invalid in [[],[100],[0,40],[True],'0']:
            with self.subTest(path=invalid):
                chart['areas'][4]['vinculo_operaciones']=invalid
                with self.assertRaises(ValueError):
                    validate_chart(chart)
        clean=validate_chart(ORGANIGRAMA)
        for area in clean['areas']:
            area.setdefault('reporta_a','operaciones')
            area.setdefault('tipo_relacion','jerarquica')
        self.assertTrue(same_chart(clean,ORGANIGRAMA))
