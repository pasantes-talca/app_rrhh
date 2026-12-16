from core.testing import OfflineTestCase
from noticias.models import Noticia
from usuarios.models import PermisoUsuario
from django.utils import timezone


class NewsPublisherRoleTests(OfflineTestCase):
    def test_hr_manager_admin_can_publish_edit_and_delete_without_nominal_list(self):
        for role in ('recursos_humanos', 'gerencia', 'administrador'):
            user = self.make_user('editor-' + role, role)
            self.login(user)
            payload = {'title': 'Noticia sintética', 'content': 'Contenido de prueba', 'visible_to_all': True}
            response = self.post('/api/v1/news', payload)
            self.assertEqual(response.status_code, 201, response.content)
            identifier = response.json()['id']
            response = self.client.put(f'/api/v1/news/{identifier}', {**payload, 'title': 'Editada'}, format='json', **self.headers)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.json()['title'], 'Editada')
            self.assertEqual(self.client.delete(f'/api/v1/news/{identifier}', **self.headers).status_code, 204)
            self.assertFalse(Noticia.objects.filter(pk=identifier).exists())

    def test_employee_cannot_publish(self):
        self.assertEqual(self.post('/api/v1/news', {'title': 'No', 'content': 'No'}).status_code, 403)

    def test_permissions_in_other_modules_do_not_hide_news_but_explicit_denial_remains(self):
        self.login(self.hr)
        PermisoUsuario.objects.create(usuario=self.hr, modulo='licencias', accion='consultar', permitido=True, actualizado_en=timezone.now())
        self.assertEqual(self.post('/api/v1/news', {'title':'Prueba', 'content':'Prueba'}).status_code, 201)
        PermisoUsuario.objects.create(usuario=self.hr, modulo='noticias', accion='crear', permitido=False, actualizado_en=timezone.now())
        self.assertEqual(self.post('/api/v1/news', {'title':'Prueba', 'content':'Prueba'}).status_code, 403)
