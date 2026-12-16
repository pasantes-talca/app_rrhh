from copy import deepcopy
from datetime import timedelta
from io import BytesIO
from unittest.mock import patch

from django.utils import timezone
from pypdf import PdfReader
from core.testing import OfflineTestCase
from .models import OrganigramaVersion
from .services import ORGANIGRAMA, validate_chart
from .salta import ORGANIGRAMA_SALTA


class OrganizationSiteTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        guard = patch('estructura.views._versions_ready',return_value=True)
        guard.start()
        self.addCleanup(guard.stop)
        self.chart = {'direccion':{'cargo':'Dirección','nombre':'Persona Uno'},
                      'operaciones':{'cargo':'Operaciones','nombre':'Persona Dos'},
                      'areas':[{'nombre':'Mendoza sintético','icono':'bi-people','color':'red',
                                'responsable':['Responsable','Persona Tres'],'equipos':[['Equipo',['Persona Cuatro']]]}]}
        self.login(self.hr)

    def publish(self,site,version,chart):
        return self.client.put('/api/v1/organization?site='+site,{'version':version,'chart':chart},format='json',**self.headers)

    def legacy(self):
        return OrganigramaVersion.objects.create(id='legacy-mendoza',anterior='initial',contenido=deepcopy(self.chart),
            publicado_por=self.hr.pk,publicado_en=timezone.now()-timedelta(days=2))

    def test_base_views_have_distinct_people_and_revision_roots(self):
        mendoza = self.client.get('/api/v1/organization?site=mendoza').json()
        salta = self.client.get('/api/v1/organization?site=salta').json()
        self.assertEqual(mendoza['site'],'mendoza')
        self.assertEqual(salta['site'],'salta')
        self.assertEqual(mendoza['version'],'initial')
        self.assertEqual(salta['version'],'initial-salta')
        self.assertEqual(salta['total_people'],36)
        self.assertIn('Adolfo Li',str(salta['areas']))
        self.assertNotIn('Adolfo Li',str(mendoza['areas']))
        self.assertEqual([row['label'] for row in salta['sites']],['Mendoza','Salta'])

    def test_default_uses_master_workplace_not_personal_province(self):
        self.employee.plaza,self.employee.provincia = ' SALTA ','Mendoza'
        self.employee.save()
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/organization').json()['site'],'salta')
        self.assertEqual(self.client.get('/api/v1/organization?site=mendoza').json()['site'],'mendoza')
        self.employee.plaza,self.employee.provincia = None,'Salta'
        self.employee.save()
        self.assertEqual(self.client.get('/api/v1/organization').json()['site'],'mendoza')

    def test_latest_salta_revision_does_not_replace_legacy_mendoza(self):
        self.legacy()
        updated = deepcopy(self.chart)
        updated['areas'][0]['nombre'] = 'Salta sintético'
        response = self.publish('salta','initial-salta',updated)
        self.assertEqual(response.status_code,200,response.data)
        self.assertEqual(response.json()['site'],'salta')
        stored = OrganigramaVersion.objects.get(pk=response.json()['version'])
        self.assertEqual(stored.contenido['site'],'salta')
        self.assertEqual(stored.anterior,'initial-salta')
        mendoza = self.client.get('/api/v1/organization?site=mendoza').json()
        self.assertEqual(mendoza['version'],'legacy-mendoza')
        self.assertEqual(mendoza['areas'][0]['name'],'Mendoza sintético')
        self.assertEqual(OrganigramaVersion.objects.get(pk='legacy-mendoza').contenido,self.chart)

    def test_each_site_can_publish_without_conflicting_with_other_root(self):
        self.assertEqual(self.publish('mendoza','initial',self.chart).status_code,200)
        self.assertEqual(self.publish('salta','initial-salta',self.chart).status_code,200)
        self.assertEqual(OrganigramaVersion.objects.count(),2)
        self.assertEqual(set(OrganigramaVersion.objects.values_list('contenido__site',flat=True)),{'mendoza','salta'})

    def test_cross_site_and_stale_versions_cannot_publish(self):
        self.legacy()
        self.assertEqual(self.publish('salta','legacy-mendoza',self.chart).status_code,409)
        first = self.publish('salta','initial-salta',self.chart)
        self.assertEqual(first.status_code,200)
        self.assertEqual(self.publish('salta','initial-salta',self.chart).status_code,409)
        self.assertEqual(OrganigramaVersion.objects.count(),2)

    def test_forged_site_in_chart_does_not_choose_storage_scope(self):
        forged = {**self.chart,'site':'mendoza'}
        result = self.publish('salta','initial-salta',forged)
        self.assertEqual(result.status_code,200)
        self.assertEqual(OrganigramaVersion.objects.get(pk=result.json()['version']).contenido['site'],'salta')
        self.assertEqual(self.client.get('/api/v1/organization?site=mendoza').json()['version'],'initial')

    def test_invalid_site_rejected_for_read_write_and_pdf(self):
        self.assertEqual(self.client.get('/api/v1/organization?site=unknown').status_code,400)
        self.assertEqual(self.client.get('/api/v1/organization/pdf?site=unknown').status_code,400)
        self.assertEqual(self.publish('unknown','initial',self.chart).status_code,400)
        self.assertFalse(OrganigramaVersion.objects.exists())

    def test_pdf_includes_only_requested_chart_and_site_title(self):
        for site,present,absent in [('salta','Adolfo Li','Giuliana Bonora'),('mendoza','Giuliana Bonora','Adolfo Li')]:
            response = self.client.get('/api/v1/organization/pdf?site='+site)
            self.assertEqual(response.status_code,200)
            pdf = b''.join(response.streaming_content)
            text = ' '.join(' '.join(page.extract_text().split()) for page in PdfReader(BytesIO(pdf)).pages)
            self.assertIn(present,text)
            self.assertNotIn(absent,text)
            if site=='mendoza':
                self.assertIn(site.title(),text)
            self.assertIn('organigrama-talca-'+site+'.pdf',response['Content-Disposition'])

    def test_employee_reads_both_without_editing_or_downloading(self):
        self.login(self.owner)
        for site in ('salta','mendoza'):
            self.assertEqual(self.client.get('/api/v1/organization?site='+site).status_code,200)
            self.assertEqual(self.publish(site,'initial',self.chart).status_code,403)
            self.assertEqual(self.client.get('/api/v1/organization/pdf?site='+site).status_code,403)

    def test_missing_version_table_preserves_both_base_views(self):
        with patch('estructura.views._versions_ready',return_value=False):
            for site in ('salta','mendoza'):
                result = self.client.get('/api/v1/organization?site='+site)
                self.assertEqual(result.status_code,200)
                self.assertFalse(result.json()['editor_ready'])
                self.assertEqual(result.json()['site'],site)

    def test_salta_base_validates_and_does_not_mutate_mendoza(self):
        original = deepcopy(ORGANIGRAMA)
        self.assertEqual(len(validate_chart(ORGANIGRAMA_SALTA)['areas']),12)
        self.assertEqual(ORGANIGRAMA,original)

    def test_postgres_query_casts_legacy_json_before_jsonb_operators_without_connecting(self):
        from django.db.backends.postgresql.base import DatabaseWrapper
        from .views import _site_versions
        offline_postgres = DatabaseWrapper({'ENGINE':'django.db.backends.postgresql','NAME':'synthetic-no-connection'},alias='synthetic')
        for site in ('mendoza','salta'):
            query = _site_versions(site).query
            statement,_ = query.get_compiler(connection=offline_postgres).as_sql()
            self.assertIn('::jsonb',statement)
            self.assertIn('site_content',statement)
        self.assertIsNone(offline_postgres.connection)
