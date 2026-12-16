from django.utils import timezone
from core.testing import OfflineTestCase
from usuarios.models import PermisoUsuario
from .models import TareaChecklist


class PersonalChecklistTests(OfflineTestCase):
    def test_all_roles_with_restricted_permissions_can_manage_only_their_tasks(self):
        for role in ['empleado','gerencia','recursos_humanos','administrador']:
            with self.subTest(role=role):
                user=self.make_user('checklist-'+role,role)
                PermisoUsuario.objects.create(usuario=user,modulo='dashboard',accion='consultar',permitido=True,actualizado_en=timezone.now())
                self.login(user)
                created=self.post('/api/v1/checklist',{'description':'Tarea privada '+role,'usuario_id':self.other.pk})
                self.assertEqual(created.status_code,201)
                pk=created.data['id']
                self.assertEqual(TareaChecklist.objects.get(pk=pk).usuario_id,user.pk)
                self.assertEqual(self.post(f'/api/v1/checklist/{pk}/toggle',{}).status_code,200)
                self.assertTrue(TareaChecklist.objects.get(pk=pk).completada)
                self.login(self.other)
                self.assertNotIn(pk,[row['id'] for row in self.client.get('/api/v1/checklist').json()])
                self.assertEqual(self.post(f'/api/v1/checklist/{pk}/toggle',{}).status_code,404)
                self.assertEqual(self.client.delete(f'/api/v1/checklist/{pk}',**self.headers).status_code,404)
                self.login(user)
                self.assertEqual(self.client.delete(f'/api/v1/checklist/{pk}',**self.headers).status_code,204)

    def test_authentication_csrf_and_temporary_password_still_required(self):
        self.assertEqual(self.client.post('/api/v1/checklist',{'description':'Sin CSRF'},format='json').status_code,403)
        self.owner.debe_cambiar_password=True
        self.owner.save(update_fields=['debe_cambiar_password'])
        self.login(self.owner)
        self.assertEqual(self.post('/api/v1/checklist',{'description':'No guardar'}).status_code,403)
        self.client.logout()
        self.assertEqual(self.client.get('/api/v1/checklist').status_code,403)
        self.assertFalse(TareaChecklist.objects.exists())
