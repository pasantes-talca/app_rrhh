from core.testing import OfflineTestCase
from perfil.models import Empresa
from usuarios.models import Usuario


class ConsultancyAccountAdministrationTests(OfflineTestCase):
    def test_no_manual_accounts_activation_or_passwords_for_consultancies(self):
        admin = self.make_user('admin','administrador')
        self.login(admin)
        original_password = self.other.password
        for name in ('Consultora Officient','Consultora Bakim'):
            company = Empresa.objects.create(nombre=name)
            self.other_employee.empresa_id = company.pk
            self.other_employee.save()
            data = dict(username='externo-nuevo',display_name='Persona externa',email=None,
                        employee_id=self.other_employee.pk,role_id=self.roles['empleado'].pk,
                        active=True,password='Synthetic!NEW')
            self.assertEqual(self.post('/api/v1/administration/users',data).status_code,403)
            self.assertFalse(Usuario.objects.filter(usuario='externo-nuevo').exists())
            self.assertNotIn(self.other_employee.pk,[row['id'] for row in self.client.get('/api/v1/administration/employees').json()])
            self.assertEqual(self.post(f'/api/v1/administration/users/{self.other.pk}/password',
                                      {'password':'Synthetic!NEW'}).status_code,403)
            data.update(username=self.other.usuario,password=None)
            response = self.client.put(f'/api/v1/administration/users/{self.other.pk}',data,format='json',**self.headers)
            self.assertEqual(response.status_code,403)
            # Sí se permite desactivar una cuenta histórica, nunca se obliga a conservarla activa.
            data['active'] = False
            self.assertEqual(self.client.put(f'/api/v1/administration/users/{self.other.pk}',data,
                                            format='json',**self.headers).status_code,200)
            self.other.refresh_from_db()
            self.assertFalse(self.other.activo)
            self.assertEqual(self.other.password,original_password)
