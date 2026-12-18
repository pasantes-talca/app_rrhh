from io import BytesIO
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient
from core.testing import OfflineTestCase
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa
from usuarios.models import UsuarioRol, PermisoUsuario


class RosterPhotoTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.west = Empresa.objects.create(nombre='Oeste')
        EmpleadoLegacy.objects.all().update(empresa_id=self.west.pk)

    def upload(self, color='red', user=None):
        self.login(user or self.owner)
        data = BytesIO()
        Image.new('RGB', (640, 480), color).save(data, format='PNG')
        response = self.client.post('/api/v1/profile/photo', {'photo': SimpleUploadedFile('foto.png', data.getvalue(), content_type='image/png')},
                                    format='multipart', **self.headers)
        self.assertEqual(response.status_code, 200)
        self.login(self.hr)

    def listed(self):
        return {row['id']: row for row in self.client.get('/api/v1/employees').json()['items']}

    def test_uploaded_profile_photo_appears_as_private_thumbnail_not_storage_path(self):
        self.upload()
        rows = self.listed()
        self.assertIsNone(rows[self.other_employee.pk]['photo_url'])
        url = rows[self.employee.pk]['photo_url']
        self.assertTrue(url.startswith(f'/api/v1/employees/{self.employee.pk}/photo?v='))
        self.assertNotIn('perfiles', str(rows))
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'image/png')
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertEqual(response['X-Content-Type-Options'], 'nosniff')
        image = Image.open(BytesIO(b''.join(response.streaming_content)))
        self.assertLessEqual(max(image.size), 96)
        self.assertEqual(image.getpixel((0, 0)), (255, 0, 0, 255))
        response.close()

    def test_change_and_remove_photo_refreshes_directory_without_affecting_employee(self):
        self.upload()
        original = self.listed()[self.employee.pk]['photo_url']
        self.upload('blue')
        self.assertNotEqual(self.listed()[self.employee.pk]['photo_url'], original)
        self.login(self.owner)
        self.assertEqual(self.client.delete('/api/v1/profile/photo', **self.headers).status_code, 204)
        self.login(self.hr)
        self.assertIsNone(self.listed()[self.employee.pk]['photo_url'])
        self.assertEqual(self.client.get(original).status_code, 404)
        self.employee.refresh_from_db()
        self.assertEqual(self.employee.nombre_apellido, 'Persona Sintética')

    def test_photo_requires_hr_or_administrator_and_individual_consult_permission(self):
        self.upload()
        url = self.listed()[self.employee.pk]['photo_url']
        self.assertIn(APIClient().get(url).status_code, (401, 403))
        for user in (self.owner, self.make_user('manager', 'gerencia')):
            self.login(user)
            self.assertEqual(self.client.get(url).status_code, 403)
        admin = self.make_user('sysadmin', 'administrador')
        dual = self.make_user('dual', 'gerencia')
        UsuarioRol.objects.create(usuario=dual, rol=self.roles['recursos_humanos'], creado_en=timezone.now())
        for user in (admin, dual):
            self.login(user)
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            response.close()
        PermisoUsuario.objects.create(usuario=self.hr, modulo='empleados', accion='consultar', permitido=False, actualizado_en=timezone.now())
        self.login(self.hr)
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_nominal_authorized_scope_cannot_be_bypassed_but_ui_filter_does_not_break_images(self):
        self.upload()
        url = self.listed()[self.employee.pk]['photo_url']
        elsewhere = Empresa.objects.create(nombre='PCM')
        self.employee.empresa_id = elsewhere.pk
        self.employee.save(update_fields=['empresa_id'])
        limited = self.make_user('salonso', 'recursos_humanos')
        self.login(limited)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.login(self.hr)
        session = self.client.session
        session['company_scope'] = ['oeste']
        session.save()
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        response.close()

    def test_missing_corrupt_and_out_of_folder_files_are_not_served(self):
        self.login(self.hr)
        for stored in ('missing.png', str(self.root / 'secret.txt'), '../secret.txt'):
            self.owner.foto_perfil = stored
            self.owner.save(update_fields=['foto_perfil'])
            self.assertEqual(self.client.get(f'/api/v1/employees/{self.employee.pk}/photo').status_code, 404)
        folder = self.root / 'perfiles'
        folder.mkdir()
        path = folder / 'corrupt.png'
        path.write_bytes(b'not an image')
        self.owner.foto_perfil = str(path)
        self.owner.save(update_fields=['foto_perfil'])
        self.assertEqual(self.client.get(f'/api/v1/employees/{self.employee.pk}/photo').status_code, 404)

    def test_photo_lookup_has_no_per_employee_queries_or_guessed_identity(self):
        self.upload()
        self.owner.empleado_id = None
        self.owner.save(update_fields=['empleado_id'])
        self.assertIsNone(self.listed()[self.employee.pk]['photo_url'])
        with CaptureQueriesContext(connection) as small:
            self.listed()
        for index in range(8):
            person = EmpleadoLegacy.objects.create(nombre_apellido=f'Sintética {index}', dni=f'PHOTO-{index}', empresa_id=self.west.pk)
            self.make_user(f'photo-{index}', 'empleado', person.pk)
        with CaptureQueriesContext(connection) as large:
            self.listed()
        self.assertEqual(len(small), len(large))

    def test_manager_metadata_does_not_reveal_photo_links(self):
        self.upload()
        manager = self.make_user('manager', 'gerencia')
        self.login(manager)
        self.assertTrue(all(row['photo_url'] is None for row in self.listed().values()))
