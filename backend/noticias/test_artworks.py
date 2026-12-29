from datetime import timedelta
from io import BytesIO
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image
from core.files import private_file
from core.testing import OfflineTestCase
from notificaciones.models import Notificacion
from .artworks import OCCASIONS, original
from .models import Noticia


class OriginalArtworkTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.folder = self.root / 'originales'
        self.folder.mkdir()
        override = self.settings(NEWS_ARTWORK_ROOT=self.folder)
        override.enable()
        self.addCleanup(override.disable)
        self.login(self.hr)

    def install(self, occasion='trabajador', color='blue'):
        output = BytesIO()
        Image.new('RGB', (90, 160), color).save(output, format='JPEG')
        source = output.getvalue()
        (self.folder / f'{occasion}.jpg').write_bytes(source)
        return source

    def payload(self, occasion='trabajador', **changes):
        return {'title': 'Día especial', 'content': 'Texto accesible de la pieza.', 'audience_mode': 'todos',
                'design': {'template': 'efemeride', 'data': {'palette': 'azul', 'occasion': occasion, 'fixed_artwork': True}}, **changes}

    def test_all_eleven_copy_the_original_bytes_and_use_existing_private_image_route(self):
        self.assertEqual(len(OCCASIONS), 11)
        for occasion in OCCASIONS:
            with self.subTest(occasion=occasion):
                source = self.install(occasion)
                preview = self.client.get(f'/api/v1/news/artworks/{occasion}')
                self.assertEqual(preview.status_code, 200)
                self.assertEqual(preview.content, source)
                response = self.post('/api/v1/news', self.payload(occasion))
                self.assertEqual(response.status_code, 201, response.data)
                self.assertTrue(response.data['has_image'])
                self.assertTrue(response.data['design']['data']['fixed_artwork'])
                item = Noticia.objects.get(pk=response.data['id'])
                self.assertEqual(private_file(item.imagen).read_bytes(), source)
                image = self.client.get(f'/api/v1/news/{item.pk}/image?manage=1')
                self.assertEqual(b''.join(image.streaming_content), source)

    def test_missing_or_invalid_original_does_not_save_or_notify(self):
        for source in (None, b'not a JPEG', b'<svg/>'):
            if source is not None:
                (self.folder / 'trabajador.jpg').write_bytes(source)
            response = self.post('/api/v1/news', self.payload())
            self.assertEqual(response.status_code, 400, response.data)
            self.assertEqual(self.client.get('/api/v1/news/artworks/trabajador').status_code, 404)
        self.assertFalse(Noticia.objects.exists())
        self.assertFalse(Notificacion.objects.exists())
        self.assertFalse((self.root / 'noticias').exists())

    def test_catalogue_changes_do_not_replace_saved_image_and_legacy_edits_keep_it(self):
        source = self.install()
        response = self.post('/api/v1/news', self.payload())
        pk = response.data['id']
        path = Noticia.objects.get(pk=pk).imagen
        self.install(color='red')
        for payload in (self.payload(), {'title': 'Mismo afiche', 'content': 'Texto accesible', 'audience_mode': 'todos'}):
            result = self.client.put(f'/api/v1/news/{pk}', payload, format='json', **self.headers)
            self.assertEqual(result.status_code, 200, result.data)
            self.assertEqual(Noticia.objects.get(pk=pk).imagen, path)
            self.assertEqual(private_file(path).read_bytes(), source)

    def test_changing_occasion_selects_new_image_and_leaving_fixed_type_detaches_old_one(self):
        self.install()
        target = self.install('mujer', color='red')
        response = self.post('/api/v1/news', self.payload())
        pk = response.data['id']
        result = self.client.put(f'/api/v1/news/{pk}', self.payload('mujer'), format='json', **self.headers)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(private_file(Noticia.objects.get(pk=pk).imagen).read_bytes(), target)
        result = self.client.put(f'/api/v1/news/{pk}', self.payload(design={'template': 'afiche', 'data': {}}), format='json', **self.headers)
        self.assertEqual(result.status_code, 400, result.data)
        self.assertEqual(private_file(Noticia.objects.get(pk=pk).imagen).read_bytes(), target)
        payload = self.payload(design={'template': 'comunicado', 'data': {}})
        result = self.client.put(f'/api/v1/news/{pk}', payload, format='json', **self.headers)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertFalse(result.data['has_image'])

    def test_fixed_flag_requires_supported_occasion_and_does_not_change_old_designs(self):
        for template, occasion in [('valor', 'respeto'), ('efemeride', 'general'), ('nacimiento', 'trabajador')]:
            payload = self.payload(occasion)
            payload['design']['template'] = template
            self.assertEqual(self.post('/api/v1/news', payload).status_code, 400)
        payload = self.payload()
        del payload['design']['data']['fixed_artwork']
        response = self.post('/api/v1/news', payload)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertFalse(response.data['has_image'])

    def test_cannot_override_fixed_image_with_upload(self):
        self.install()
        import json
        payload = self.payload()
        payload['design'] = json.dumps(payload['design'])
        payload['image'] = SimpleUploadedFile('another.jpg', self.install('madre', 'red'), content_type='image/jpeg')
        response = self.client.post('/api/v1/news', payload, format='multipart', **self.headers)
        self.assertEqual(response.status_code, 400, response.data)
        self.assertFalse(Noticia.objects.exists())

    def test_catalogue_is_only_for_publishers_and_saved_image_respects_audience_and_schedule(self):
        self.install()
        response = self.post('/api/v1/news', self.payload(audience_mode='seleccion', included_employee_ids=[self.employee.pk]))
        pk = response.data['id']
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/news/artworks/trabajador').status_code, 403)
        image = self.client.get(f'/api/v1/news/{pk}/image')
        self.assertEqual(image.status_code, 200)
        image.close()
        self.login(self.other)
        self.assertEqual(self.client.get(f'/api/v1/news/{pk}/image').status_code, 404)
        self.login(self.hr)
        response = self.post('/api/v1/news', self.payload(publish_from=(timezone.now() + timedelta(days=1)).isoformat()))
        scheduled = response.data['id']
        self.login(self.owner)
        self.assertEqual(self.client.get(f'/api/v1/news/{scheduled}/image').status_code, 404)

    def test_unknown_catalogue_paths_are_not_readable(self):
        from rest_framework.exceptions import ValidationError
        for occasion in ('../../secret', 'missing', 'general'):
            with self.assertRaises(ValidationError):
                original(occasion)
        self.assertEqual(self.client.get('/api/v1/news/artworks/missing').status_code, 404)
