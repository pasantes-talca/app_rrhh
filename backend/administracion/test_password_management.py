from django.utils import timezone
from rest_framework.test import APIClient
from core.testing import OfflineTestCase
from core.personnel_policy import external_employee, external_user_ids
from empleados.models import Empleado
from perfil.models import Empresa
from usuarios.passwords import verify_password
from .models import Auditoria, SesionUsuario


class AdministratorPasswordManagementTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.make_user('sistemas', 'administrador')
        self.login(self.admin)

    def test_admin_resets_protected_employee_hr_and_manager_without_unlocking_account(self):
        for user in (self.owner, self.hr, self.make_user('gerente', 'gerencia')):
            user.cuenta_protegida = True
            user.save(update_fields=['cuenta_protegida'])
            old_hash, role = user.password, user.rol_id
            old_session = SesionUsuario.objects.create(id=f'test-{user.pk}', usuario=user,
                iniciada_en=timezone.now(), ultima_actividad=timezone.now())
            listed = next(row for row in self.client.get('/api/v1/administration/users').json() if row['id'] == user.pk)
            self.assertFalse(listed['editable'])
            self.assertTrue(listed['can_reset_password'])
            response = self.post(f'/api/v1/administration/users/{user.pk}/password', {'password': 'Synthetic!New2026'})
            self.assertEqual(response.status_code, 204)
            user.refresh_from_db()
            old_session.refresh_from_db()
            self.assertNotEqual(user.password, old_hash)
            self.assertTrue(verify_password(user.password, 'Synthetic!New2026'))
            self.assertFalse(verify_password(user.password, 'Synthetic!2026'))
            self.assertTrue(user.cuenta_protegida)
            self.assertEqual(user.rol_id, role)
            self.assertTrue(user.debe_cambiar_password)
            self.assertIsNotNone(old_session.cerrada_en)
            self.assertEqual(old_session.cerrada_por, self.admin.pk)
        self.assertEqual(Auditoria.objects.filter(accion='restablecer_password').count(), 3)
        self.assertFalse(Auditoria.objects.filter(detalle__contains='Synthetic!').exists())

    def test_non_admin_cannot_reset_any_password_and_self_admin_remains_protected(self):
        path = f'/api/v1/administration/users/{self.other.pk}/password'
        original = self.other.password
        for actor in (self.owner, self.hr, self.make_user('gerencia', 'gerencia')):
            self.login(actor)
            self.assertEqual(self.post(path, {'password': 'Synthetic!New2026'}).status_code, 403)
        self.other.refresh_from_db()
        self.assertEqual(self.other.password, original)
        self.login(self.admin)
        for user in (self.admin, self.make_user('otro-admin', 'administrador')):
            self.assertEqual(self.post(f'/api/v1/administration/users/{user.pk}/password',
                                      {'password': 'Synthetic!New2026'}).status_code, 403)

    def test_reset_keeps_csrf_validation_and_new_password_can_log_in(self):
        path = f'/api/v1/administration/users/{self.owner.pk}/password'
        self.assertEqual(self.client.post(path, {'password': 'Synthetic!New2026'}, format='json').status_code, 403)
        self.assertEqual(self.post(path, {'password': 'Synthetic!New2026'}).status_code, 204)
        client = APIClient(enforce_csrf_checks=True)
        token = client.get('/api/v1/auth/csrf').json()['csrf_token']
        response = client.post('/api/v1/auth/login', {'username': self.owner.usuario, 'password': 'Synthetic!New2026'},
                               format='json', HTTP_X_CSRF_TOKEN=token)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()['user']['must_change_password'])

    def test_bulk_external_flags_match_login_policy_without_per_user_queries(self):
        west = Empresa.objects.create(nombre='Oeste')
        external = Empresa.objects.create(nombre='Consultora Officient')
        source = Empleado.objects.create(nombre='Prueba', apellido='Fuente', empresa=str(external.pk))
        self.owner.empleado2_id = source.pk
        self.owner.save(update_fields=['empleado2_id'])
        people = [self.owner, self.other, self.hr]
        for company in (None, west.pk, external.pk):
            self.employee.empresa_id = company
            self.employee.save(update_fields=['empresa_id'])
            expected = {user.pk for user in people if external_employee(user)}
            with self.assertNumQueries(3 if company is None else 2):
                self.assertEqual(external_user_ids(people), expected)
            flags = {row['id']: row['can_reset_password'] for row in self.client.get('/api/v1/administration/users').json()}
            self.assertEqual(flags[self.owner.pk], self.owner.pk not in expected)
