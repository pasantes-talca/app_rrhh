import hashlib
import json
import re

from django.utils import timezone
from core.testing import OfflineTestCase
from core.handbook import DOCUMENT
from usuarios.models import Rol, PermisoUsuario


SOURCE_SHA256 = 'ed15509c8679c2a313ed9a38dc53f493924b14c8856c0429275b933579654eab'


class WorkerHandbookTests(OfflineTestCase):
    def test_document_keeps_the_exact_user_attachment(self):
        content = json.loads(DOCUMENT.read_text(encoding='utf-8'))['content']
        self.assertEqual(hashlib.sha256(content.encode('utf-8')).hexdigest(),SOURCE_SHA256)
        self.assertEqual(len(re.findall(r'^# ',content,re.MULTILINE)),10)
        self.assertIn('vía whassap',content)  # Sin correcciones editoriales.
        self.assertIn('✓ Supervisor de línea',content)
        self.assertIn('**Jornada de 12 hs:**',content)

    def test_all_roles_receive_the_full_original_document(self):
        self.roles['supervisor'] = Rol.objects.create(nombre='supervisor')
        for role in ('empleado','supervisor','gerencia','recursos_humanos','administrador'):
            self.login(self.make_user('reader-'+role,role))
            result = self.client.get('/api/v1/worker-handbook')
            self.assertEqual(result.status_code,200)
            self.assertEqual(result.json()['title'],'Manual del trabajador')
            self.assertEqual(result.json()['sha256'],SOURCE_SHA256)
            self.assertEqual(hashlib.sha256(result.json()['content'].encode('utf-8')).hexdigest(),SOURCE_SHA256)
            self.assertEqual(result['Cache-Control'],'private, no-store')

    def test_no_management_permission_or_company_selection_required(self):
        PermisoUsuario.objects.create(usuario=self.owner,modulo='_config',accion='_configured',permitido=True,actualizado_en=timezone.now())
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/worker-handbook?company=pcm&plazas=salta').status_code,200)

    def test_anonymous_cannot_read_the_manual(self):
        self.client.logout()
        self.assertIn(self.client.get('/api/v1/worker-handbook').status_code,(401,403))

    def test_manual_cannot_be_modified_through_api(self):
        self.login(self.hr)
        for method in ('post','put','patch','delete'):
            result = getattr(self.client,method)('/api/v1/worker-handbook',{},format='json',**self.headers)
            self.assertEqual(result.status_code,405)
        self.assertEqual(self.client.get('/api/v1/worker-handbook').json()['sha256'],SOURCE_SHA256)

    def test_existing_password_and_inactive_employee_guards_remain(self):
        self.owner.debe_cambiar_password = True
        self.owner.save()
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/worker-handbook').status_code,403)
        self.owner.debe_cambiar_password = False
        self.owner.save()
        self.employee.estado = 'Baja'
        self.employee.save()
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/worker-handbook').status_code,403)
