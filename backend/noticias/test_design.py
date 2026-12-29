from io import BytesIO
import json
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image
from core.testing import OfflineTestCase
from notificaciones.models import Notificacion
from .design import PREFIX, unpack, pack_content
from .models import Noticia


class NewsDesignTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.login(self.hr)

    def payload(self, template='bienvenida', **data):
        return {'title': 'Novedad sintética', 'content': 'Mensaje legible para todos los canales.',
                'audience_mode': 'todos', 'requires_acknowledgement': True,
                'design': {'template': template, 'data': {'palette': 'azul', 'person_name': 'Persona de prueba', 'position': 'Puesto de prueba', **data}}}

    def test_round_trip_in_existing_content_and_plain_personal_channels(self):
        response = self.post('/api/v1/news', self.payload())
        self.assertEqual(response.status_code, 201, response.data)
        pk = response.data['id']
        self.assertEqual(response.data['content'], 'Mensaje legible para todos los canales.')
        self.assertEqual(response.data['design']['data']['person_name'], 'Persona de prueba')
        self.assertTrue(Noticia.objects.get(pk=pk).contenido.startswith(PREFIX))
        self.assertTrue(Notificacion.objects.filter(referencia_id=pk).exists())
        self.assertEqual(set(Notificacion.objects.filter(referencia_id=pk).values_list('mensaje', flat=True)), {'Mensaje legible para todos los canales.'})
        self.login(self.owner)
        for route in ['/api/v1/news', '/api/v1/news/featured']:
            item = next(row for row in self.client.get(route).json() if row['id'] == pk)
            self.assertEqual(item['content'], response.data['content'])
            self.assertEqual(item['design'], response.data['design'])

    def test_legacy_text_is_not_migrated_or_rewritten_by_get(self):
        for content in ['Texto original', '{"text":"Es una noticia JSON"}', PREFIX + 'texto que no es un sobre']:
            item = Noticia.objects.create(titulo='Anterior', contenido=content, visible_todos=True, creado_en=timezone.now())
            result = next(row for row in self.client.get('/api/v1/news?manage=1').json() if row['id'] == item.pk)
            self.assertEqual(result['content'], content)
            self.assertIsNone(result['design'])
            item.refresh_from_db()
            self.assertEqual(item.contenido, content)

    def test_reference_layout_and_literal_copy_round_trip_without_rewriting_existing_news(self):
        previous = Noticia.objects.create(titulo='Anterior', contenido='Texto que no se toca', visible_todos=True, creado_en=timezone.now())
        payload = self.payload('nacimiento', reference=True, birth_variant='hija', collaborator='Colaborador sintético', event_date='2026-12-28')
        payload['title'] = '¡Bienvenida!'
        payload['content'] = 'Le damos la bienvenida a la familia Talca y felicitamos a nuestro colaborador Colaborador sintético por el nacimiento de su hija.\n\n¡Le enviamos nuestros mejores deseos!'
        result = self.post('/api/v1/news', payload)
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data['content'], payload['content'])
        self.assertEqual(result.data['design']['data']['reference'], True)
        self.assertEqual(result.data['design']['data']['birth_variant'], 'hija')
        self.login(self.owner)
        item = next(row for row in self.client.get('/api/v1/news').json() if row['id'] == result.data['id'])
        self.assertEqual(item['content'], payload['content'])
        self.assertEqual(item['design'], result.data['design'])
        previous.refresh_from_db()
        self.assertEqual(previous.contenido, 'Texto que no se toca')

    def test_reserved_prefix_as_user_text_round_trips_without_being_interpreted(self):
        forged = pack_content('Texto interno', self.payload()['design'])
        self.assertEqual(unpack(pack_content(forged, {'template': 'comunicado', 'data': {}}))[0], forged)

    def test_edit_preserves_design_for_old_client_and_can_explicitly_remove_it(self):
        response = self.post('/api/v1/news', self.payload())
        pk = response.data['id']
        legacy = {'title': 'Editado', 'content': 'Nuevo texto', 'audience_mode': 'todos'}
        result = self.client.put(f'/api/v1/news/{pk}', legacy, format='json', **self.headers)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data['design'], response.data['design'])
        result = self.client.put(f'/api/v1/news/{pk}', {**legacy, 'design': {'template': 'comunicado', 'data': {}}}, format='json', **self.headers)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertIsNone(result.data['design'])
        self.assertEqual(Noticia.objects.get(pk=pk).contenido, 'Nuevo texto')

    def test_each_template_validates_and_round_trips_without_extra_tables(self):
        samples = {
            'comunicado': {}, 'bienvenida': {'person_name': 'Prueba', 'position': 'Cargo'},
            'nacimiento': {'person_name': 'Bebé', 'collaborator': 'Colaborador', 'event_date': '2026-12-24'},
            'cumpleanos': {'month': 2, 'people': [{'day': 29, 'name': 'Prueba', 'sector': 'Área'}]},
            'jubilacion': {'person_name': 'Prueba'}, 'aniversario': {'years': 21},
            'evento': {'event_date': '2027-01-10', 'time_from': '18:00', 'time_until': '20:00', 'place': 'Planta', 'rsvp': 'Confirmar a RRHH', 'rescheduled': True},
            'efemeride': {}, 'valor': {},
            'pausas_activas': {'intro': 'Próximos encuentros', 'instructor': 'Persona sintética'},
        }
        for template, data in samples.items():
            with self.subTest(template=template):
                payload = self.payload(template)
                payload['design']['data'] = {'palette': 'rosa', **data}
                result = self.post('/api/v1/news', payload)
                self.assertEqual(result.status_code, 201, result.data)
                if template != 'comunicado':
                    self.assertEqual(result.data['design']['data'], {'palette': 'rosa', **data})

    def test_rejects_invalid_data_before_saving_or_notifying(self):
        bad = [
            {'template': 'script', 'data': {}}, {'template': 'bienvenida', 'data': {}},
            {'template': 'valor', 'data': {'html': '<script>alert(1)</script>'}},
            {'template': 'valor', 'data': {'palette': 'url(https://example.test/)'}},
            {'template': 'cumpleanos', 'data': {'month': 4, 'people': [{'day': 31, 'name': 'Prueba'}]}},
            {'template': 'evento', 'data': {'event_date': '2027-01-10', 'time_from': '20:00', 'time_until': '18:00', 'place': 'Planta'}},
            {'template': 'valor', 'data': {'person_name': 'x'*141}},
            {'template': 'pausas_activas', 'data': {'intro': 'x'*241}},
            {'template': 'pausas_activas', 'data': {'instructor': 'x'*141}},
            {'template': 'afiche', 'data': {}}, [], None,
        ]
        for design in bad:
            with self.subTest(design=design):
                result = self.post('/api/v1/news', {**self.payload(), 'design': design})
                self.assertEqual(result.status_code, 400, result.data)
        self.assertEqual(Noticia.objects.count(), 0)
        self.assertEqual(Notificacion.objects.count(), 0)

    def test_multipart_image_and_encoded_design_keep_audience_protection(self):
        image = BytesIO()
        Image.new('RGB', (3, 7), 'blue').save(image, format='PNG')
        payload = {'title': 'Afiche privado', 'content': 'Descripción accesible',
                   'design': json.dumps({'template': 'afiche', 'data': {'palette': 'azul'}}),
                   'audience_mode': 'seleccion', 'included_employee_ids': json.dumps([self.employee.pk]),
                   'image': SimpleUploadedFile('afiche.png', image.getvalue(), content_type='image/png')}
        response = self.client.post('/api/v1/news', payload, format='multipart', **self.headers)
        self.assertEqual(response.status_code, 201, response.data)
        pk = response.data['id']
        self.login(self.owner)
        image_response = self.client.get(f'/api/v1/news/{pk}/image')
        self.assertEqual(image_response.status_code, 200)
        image_response.close()
        self.assertEqual(self.client.get('/api/v1/news').json()[0]['design']['template'], 'afiche')
        self.login(self.other)
        self.assertEqual(self.client.get(f'/api/v1/news/{pk}/image').status_code, 404)
        self.assertEqual(self.client.get('/api/v1/news').json(), [])

    def test_design_change_invalidates_acknowledgement_and_tracking_uses_same_version(self):
        response = self.post('/api/v1/news', self.payload())
        pk = response.data['id']
        route = f'/api/v1/workflows/communications/noticia/{pk}'
        self.login(self.owner)
        old = self.client.get(route).json()['version_hash']
        self.assertEqual(self.post(route, {'confirmed': True, 'version_hash': old}).status_code, 200)
        self.login(self.hr)
        payload = self.payload()
        payload['design']['data']['position'] = 'Otro cargo'
        result = self.client.put(f'/api/v1/news/{pk}', payload, format='json', **self.headers)
        self.assertEqual(result.status_code, 200, result.data)
        tracking = self.client.get(route+'/readers').json()
        self.assertNotEqual(tracking['version_hash'], old)
        self.assertEqual(tracking['confirmed'], 0)
        self.login(self.owner)
        self.assertEqual(self.post(route, {'confirmed': True, 'version_hash': old}).status_code, 400)
        current = self.client.get(route).json()
        self.assertFalse(current['confirmed'])
        self.assertEqual(current['version_hash'], tracking['version_hash'])

    def test_non_publisher_cannot_post_design(self):
        self.login(self.owner)
        self.assertEqual(self.post('/api/v1/news', self.payload()).status_code, 403)

    def test_visual_occasions_round_trip_and_are_validated_without_schema_changes(self):
        for template, occasions in [('efemeride', ['patria', 'san_martin', 'bandera', 'revolucion_mayo', 'trabajador', 'aguas_gaseosas', 'mujer', 'madre', 'padre', 'ninez', 'navidad']),
                                    ('valor', ['respeto', 'recursos', 'transparencia', 'personas', 'flexibilidad'])]:
            for occasion in occasions:
                result = self.post('/api/v1/news', self.payload(template, occasion=occasion))
                self.assertEqual(result.status_code, 201, result.data)
                self.assertEqual(result.data['design']['data']['occasion'], occasion)
                self.assertEqual(unpack(Noticia.objects.get(pk=result.data['id']).contenido)[1], result.data['design'])
        for template, occasion in [('valor', 'patria'), ('bienvenida', 'madre'), ('valor', 'navidad'), ('efemeride', '<script>')]:
            result = self.post('/api/v1/news', self.payload(template, occasion=occasion))
            self.assertEqual(result.status_code, 400, result.data)

    def test_active_breaks_editable_fields_survive_save_edit_and_personal_channels(self):
        payload = self.payload('pausas_activas', reference=True, intro='NO TE PIERDAS DE\nNUESTROS PRÓXIMOS ENCUENTROS', instructor='Persona sintética')
        payload['title'] = 'Pausas\nactivas'
        payload['content'] = 'Viernes 5/6\nViernes 12/6\nViernes 19/6\n\nMueve el cuerpo,\ndespeja la mente!'
        created = self.post('/api/v1/news', payload)
        self.assertEqual(created.status_code, 201, created.data)
        pk = created.data['id']
        payload['design']['data']['instructor'] = 'Otra persona sintética'
        updated = self.client.put(f'/api/v1/news/{pk}', payload, format='json', **self.headers)
        self.assertEqual(updated.status_code, 200, updated.data)
        self.login(self.owner)
        for route in ['/api/v1/news', '/api/v1/news/featured']:
            saved = next(item for item in self.client.get(route).json() if item['id'] == pk)
            self.assertEqual(saved['content'], payload['content'])
            self.assertEqual(saved['design'], updated.data['design'])
            self.assertEqual(saved['design']['data']['instructor'], 'Otra persona sintética')
