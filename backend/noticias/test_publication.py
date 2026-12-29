from datetime import timedelta
from io import BytesIO, StringIO
from unittest.mock import patch
from django.core.management import call_command, CommandError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image
from core.testing import OfflineTestCase
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa
from notificaciones.models import Notificacion
from tramites.models import PublicacionNoticia, DestinatarioNoticia
from .models import Noticia
from .publication import publish_due


class NewsPublicationTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.now = timezone.now().replace(microsecond=0)
        self.west = Empresa.objects.create(nombre='Oeste')
        self.employee.empresa_id = self.west.pk
        self.employee.save(update_fields=['empresa_id'])
        self.other_employee.empresa_id = Empresa.objects.create(nombre='Oelsas').pk
        self.other_employee.save(update_fields=['empresa_id'])
        self.login(self.hr)

    def create(self, **changes):
        return self.post('/api/v1/news', {
            'title': 'Aviso privado', 'content': 'Información de prueba',
            'audience_mode': 'seleccion', 'included_employee_ids': [self.employee.pk],
            'publish_from': (self.now-timedelta(minutes=1)).isoformat(), **changes,
        })

    def ids(self, user, url='/api/v1/news'):
        self.login(user)
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200, response.data)
        return {row['id'] for row in response.json()}

    def test_selected_employees_only_and_management_is_not_a_recipient(self):
        response = self.create(requires_acknowledgement=True)
        self.assertEqual(response.status_code, 201, response.data)
        pk = response.data['id']
        self.assertFalse(response.data['can_read'])
        self.assertEqual(self.ids(self.owner), {pk})
        value = self.client.get('/api/v1/news').json()[0]
        self.assertEqual(value['included_employee_ids'], [])  # No revela los demás destinatarios.
        self.assertEqual(self.ids(self.other), set())
        self.assertEqual(self.ids(self.hr), set())
        self.assertEqual(self.ids(self.hr, '/api/v1/news?manage=1'), {pk})
        self.assertEqual(set(Notificacion.objects.filter(referencia_id=pk).values_list('usuario_id', flat=True)), {self.owner.pk})
        self.assertEqual(self.client.get(f'/api/v1/workflows/communications/noticia/{pk}/readers').json()['pending'], 1)
        self.login(self.other)
        self.assertEqual(self.client.get('/api/v1/news?manage=1').status_code, 403)
        self.assertEqual(self.client.get(f'/api/v1/workflows/communications/noticia/{pk}').status_code, 404)

    def test_all_except_exclusions_and_revoke_old_notification_content(self):
        response = self.create(audience_mode='todos', included_employee_ids=[])
        pk = response.data['id']
        self.assertEqual(self.ids(self.other), {pk})
        self.login(self.hr)
        payload = {'title': 'Aviso privado', 'content': 'Información de prueba', 'audience_mode': 'todos',
                   'excluded_employee_ids': [self.other_employee.pk], 'publish_from': (self.now-timedelta(minutes=1)).isoformat()}
        self.assertEqual(self.client.put(f'/api/v1/news/{pk}', payload, format='json', **self.headers).status_code, 200)
        self.assertEqual(self.ids(self.other), set())
        self.assertEqual(self.client.get('/api/v1/notifications').json(), [])
        self.assertEqual(self.ids(self.owner), {pk})

    def test_schedule_boundaries_hide_from_every_personal_channel_and_notify_once_when_due(self):
        start, end = self.now+timedelta(hours=1), self.now+timedelta(hours=2)
        response = self.create(publish_from=start.isoformat(), publish_until=end.isoformat())
        self.assertEqual(response.status_code, 201, response.data)
        pk = response.data['id']
        self.assertEqual(response.data['publication_status'], 'scheduled')
        self.assertFalse(Notificacion.objects.exists())
        self.assertEqual(self.ids(self.owner), set())
        self.assertEqual(self.ids(self.owner, '/api/v1/news/featured'), set())
        self.assertEqual(publish_due(), 0)
        with patch('django.utils.timezone.now', return_value=start):
            self.assertEqual(self.ids(self.owner), {pk})
            self.assertEqual(self.ids(self.owner, '/api/v1/news/featured'), {pk})
            self.assertEqual(self.ids(self.hr, '/api/v1/news?manage=1'), {pk})
            self.assertEqual(self.client.get('/api/v1/news?manage=1').json()[0]['publication_status'], 'published')
            self.login(self.owner)
            self.assertEqual(publish_due(), 1)
            self.assertEqual(publish_due(), 0)
            self.assertTrue(self.client.get('/api/v1/notifications').json())
        with patch('django.utils.timezone.now', return_value=end):
            self.assertEqual(self.ids(self.owner), set())
            self.assertEqual(self.ids(self.owner, '/api/v1/news/featured'), set())
            self.assertEqual(self.client.get('/api/v1/notifications').json(), [])
            self.assertEqual(self.client.get(f'/api/v1/workflows/communications/noticia/{pk}').status_code, 404)
            self.assertEqual(self.ids(self.hr, '/api/v1/news?manage=1'), {pk})
            self.assertEqual(self.client.get('/api/v1/news?manage=1').json()[0]['publication_status'], 'expired')

    def test_calendar_checks_audience_and_period(self):
        response = self.create(is_important_date=True, important_date=self.now.date().isoformat())
        pk = response.data['id']
        url = f'/api/v1/dashboard?year={self.now.year}&month={self.now.month}'
        for user, allowed in [(self.owner, True), (self.other, False)]:
            self.login(user)
            events = self.client.get(url).json()['calendar_events']
            self.assertEqual(any(event.get('url') == f'/noticias?referencia={pk}' for event in events), allowed)
        PublicacionNoticia.objects.filter(noticia_id=pk).update(hasta=self.now)
        with patch('django.utils.timezone.now', return_value=self.now):
            self.login(self.owner)
            self.assertFalse(any(event.get('url') == f'/noticias?referencia={pk}' for event in self.client.get(url).json()['calendar_events']))

    def test_image_protection_and_multipart_arrays_blank_dates(self):
        image = BytesIO()
        Image.new('RGB', (2, 2), 'red').save(image, format='PNG')
        response = self.client.post('/api/v1/news', {
            'title': 'Imagen privada', 'content': 'Texto', 'audience_mode': 'seleccion',
            'included_employee_ids': f'[{self.employee.pk}]', 'excluded_employee_ids': '[]',
            'publish_from': '', 'publish_until': '',
            'image': SimpleUploadedFile('news.png', image.getvalue(), content_type='image/png'),
        }, format='multipart', **self.headers)
        self.assertEqual(response.status_code, 201, response.data)
        pk = response.data['id']
        for user, status in [(self.owner, 200), (self.other, 404), (self.hr, 404)]:
            self.login(user)
            result = self.client.get(f'/api/v1/news/{pk}/image')
            self.assertEqual(result.status_code, status)
            if status == 200:
                result.close()
        result = self.client.get(f'/api/v1/news/{pk}/image?manage=1')
        self.assertEqual(result.status_code, 200)
        result.close()
        self.login(self.other)
        self.assertEqual(self.client.get(f'/api/v1/news/{pk}/image?manage=1').status_code, 403)

    def test_invalid_recipient_ids_schedule_and_empty_selection_do_not_write(self):
        for changes in [{'included_employee_ids': []}, {'included_employee_ids': [999999]},
                        {'excluded_employee_ids': [self.employee.pk]},
                        {'publish_until': (self.now-timedelta(days=1)).isoformat()},
                        {'included_employee_ids': 'invalid'}, {'publish_from': 'invalid'}]:
            with self.subTest(changes=changes):
                response = self.create(**changes)
                self.assertEqual(response.status_code, 400, response.data)
                self.assertFalse(Noticia.objects.exists())
                self.assertFalse(PublicacionNoticia.objects.exists())

    def test_recipients_endpoint_limited_fields_scope_and_only_management(self):
        self.login(self.owner)
        self.assertEqual(self.client.get('/api/v1/news/recipients').status_code, 403)
        manager = self.make_user('news-manager', 'gerencia', self.employee.pk)
        self.login(manager)
        rows = self.client.get('/api/v1/news/recipients').json()
        self.assertEqual({row['id'] for row in rows}, {self.employee.pk, self.other_employee.pk})
        self.assertEqual(set(rows[0]), {'id', 'name', 'employee_number', 'company', 'plaza', 'has_access'})
        outsider = EmpleadoLegacy.objects.create(nombre_apellido='Fuera de alcance', estado='Activo', dni='NEWS-OUT', empresa_id=Empresa.objects.create(nombre='PCM').pk)
        self.assertEqual(self.create(included_employee_ids=[outsider.pk]).status_code, 400)
        outsider.estado = 'Inactivo'
        outsider.save()
        self.login(self.hr)
        self.assertNotIn(outsider.pk, {row['id'] for row in self.client.get('/api/v1/news/recipients').json()})

    def test_transaction_rolls_back_both_new_tables_if_notification_fails(self):
        with patch('noticias.views._notify', side_effect=RuntimeError('synthetic')):
            with self.assertRaises(RuntimeError):
                self.create()
        self.assertFalse(Noticia.objects.exists())
        self.assertFalse(PublicacionNoticia.objects.exists())
        self.assertFalse(DestinatarioNoticia.objects.exists())

    def test_pending_migration_keeps_legacy_reads_and_rejects_new_features_without_side_effects(self):
        Noticia.objects.create(titulo='Anterior', contenido='Se conserva', visible_todos=True, creado_en=self.now)
        with patch('noticias.publication.ready', return_value=False):
            self.assertEqual(len(self.ids(self.owner)), 1)
            self.login(self.hr)
            self.assertEqual(self.create().status_code, 503)
        self.assertEqual(Noticia.objects.count(), 1)

    def test_publication_command_is_idempotent_and_delete_cleans_only_its_configuration(self):
        response = self.create(publish_from=(self.now+timedelta(minutes=1)).isoformat())
        pk = response.data['id']
        with patch('django.utils.timezone.now', return_value=self.now+timedelta(minutes=2)):
            for _ in range(2):
                call_command('publicar_noticias', stdout=StringIO())
        self.assertEqual(Notificacion.objects.count(), 1)
        self.assertEqual(self.client.delete(f'/api/v1/news/{pk}', **self.headers).status_code, 204)
        self.assertFalse(PublicacionNoticia.objects.exists())
        self.assertFalse(DestinatarioNoticia.objects.exists())

    def test_news_worker_uses_own_process_and_offline_tests_cannot_launch_it(self):
        from core.management.commands.servir_rrhh import Command
        command = Command(stdout=StringIO(), stderr=StringIO())
        with patch('core.management.commands.servir_rrhh.subprocess.Popen') as start:
            self.assertIsNone(command.start_news_worker(False))
            with self.assertRaises(CommandError):
                command.start_news_worker(True)
            start.assert_not_called()
            with self.settings(OFFLINE_TESTING=False):
                self.assertIs(command.start_news_worker(True), start.return_value)
            self.assertIn('publicar_noticias', start.call_args.args[0])
            self.assertIn('--worker', start.call_args.args[0])
            self.assertNotIn('TALCA_LAN_HTTP_ENABLED', start.call_args.kwargs['env'])

    def test_worker_retries_database_failure_without_changing_audience(self):
        from django.db import DatabaseError
        errors = StringIO()
        with patch('noticias.management.commands.publicar_noticias.ready', side_effect=DatabaseError('synthetic')):
            with patch('noticias.management.commands.publicar_noticias.time.sleep', side_effect=KeyboardInterrupt):
                call_command('publicar_noticias', worker=True, stderr=errors, stdout=StringIO())
        self.assertIn('Se reintentará', errors.getvalue())
        self.assertFalse(PublicacionNoticia.objects.exists())

    def test_worker_publishes_saved_schedule_after_author_logs_out_without_another_save(self):
        start = self.now + timedelta(hours=1)
        response = self.create(publish_from=start.isoformat())
        pk = response.data['id']
        self.client.logout()
        clock = [self.now]

        def next_tick(_interval):
            if clock[0] == start:
                raise KeyboardInterrupt
            clock[0] = start

        with patch('django.utils.timezone.now', side_effect=lambda: clock[0]):
            with patch('noticias.management.commands.publicar_noticias.time.sleep', side_effect=next_tick):
                call_command('publicar_noticias', worker=True, stdout=StringIO())
        publication = PublicacionNoticia.objects.get(noticia_id=pk)
        self.assertTrue(publication.notificada)
        self.assertEqual(publication.desde, start)
        self.assertEqual(Notificacion.objects.filter(referencia_id=pk, usuario_id=self.owner.pk).count(), 1)
        with patch('django.utils.timezone.now', return_value=start):
            self.assertEqual(self.ids(self.owner), {pk})
            self.assertEqual(self.ids(self.owner, '/api/v1/news/featured'), {pk})
