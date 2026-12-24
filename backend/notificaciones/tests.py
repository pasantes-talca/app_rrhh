"""Pruebas sintéticas del historial y la bandeja personal."""
from datetime import timedelta
from unittest.mock import patch
from django.utils import timezone
from rest_framework.test import APIClient
from core.testing import OfflineTestCase
from tramites.models import NotificacionOculta
from .models import Notificacion


class NotificationInboxTests(OfflineTestCase):
    def setUp(self):
        super().setUp()
        self.notice = self.create(self.owner, 'Aviso propio')
        self.foreign = self.create(self.other, 'Aviso ajeno')

    def create(self, user, title, **extra):
        return Notificacion.objects.create(usuario_id=user.pk, titulo=title, mensaje='Mensaje sintético',
            tipo='general', creado_en=timezone.now(), **extra)

    def test_dismiss_keeps_original_unread_and_history_then_restore_is_idempotent(self):
        for _ in range(2):
            self.assertEqual(self.post(f'/api/v1/notifications/{self.notice.pk}/dismiss', {}).status_code, 204)
        self.assertEqual(NotificacionOculta.objects.count(), 1)
        self.notice.refresh_from_db()
        self.assertFalse(self.notice.leida)
        self.assertIsNone(self.notice.leida_en)
        self.assertEqual(self.client.get('/api/v1/notifications?view=bell').json(), [])
        history = self.client.get('/api/v1/notifications/history').json()
        self.assertEqual(history['count'], 1)
        self.assertEqual(history['unread_count'], 1)
        self.assertEqual(history['items'][0]['id'], self.notice.pk)
        self.assertTrue(history['items'][0]['hidden_in_bell'])
        # El endpoint histórico conservado tampoco elimina el aviso.
        self.assertEqual(len(self.client.get('/api/v1/notifications').json()), 1)
        for _ in range(2):
            self.assertEqual(self.post(f'/api/v1/notifications/{self.notice.pk}/restore', {}).status_code, 204)
        self.assertEqual(NotificacionOculta.objects.count(), 0)
        self.assertEqual(self.client.get('/api/v1/notifications?view=bell').json()[0]['id'], self.notice.pk)
        self.assertEqual(Notificacion.objects.count(), 2)

    def test_preferences_persist_in_another_session_without_affecting_other_users(self):
        self.post(f'/api/v1/notifications/{self.notice.pk}/dismiss', {})
        other_session = APIClient(enforce_csrf_checks=True)
        self.login(self.owner, client=other_session)
        self.assertEqual(other_session.get('/api/v1/notifications?view=bell').json(), [])
        self.login(self.other)
        self.assertEqual(self.client.get('/api/v1/notifications?view=bell').json()[0]['id'], self.foreign.pk)

    def test_foreign_or_missing_notifications_cannot_be_read_hidden_or_restored(self):
        for pk in [self.foreign.pk, 999999]:
            for action in ['read', 'dismiss', 'restore']:
                with self.subTest(pk=pk, action=action):
                    self.assertEqual(self.post(f'/api/v1/notifications/{pk}/{action}', {}).status_code, 404)
        self.assertFalse(NotificacionOculta.objects.exists())
        self.foreign.refresh_from_db()
        self.assertFalse(self.foreign.leida)

    def test_read_and_read_all_keep_hidden_history_and_original_read_timestamp(self):
        self.post(f'/api/v1/notifications/{self.notice.pk}/dismiss', {})
        self.assertEqual(self.post(f'/api/v1/notifications/{self.notice.pk}/read', {}).status_code, 204)
        self.notice.refresh_from_db()
        first_read = self.notice.leida_en
        self.assertEqual(self.post(f'/api/v1/notifications/{self.notice.pk}/read', {}).status_code, 204)
        self.notice.refresh_from_db()
        self.assertEqual(self.notice.leida_en, first_read)
        another = self.create(self.owner, 'Otro aviso')
        self.assertEqual(self.post('/api/v1/notifications/read-all', {}).status_code, 204)
        another.refresh_from_db()
        self.assertTrue(another.leida)
        self.assertEqual(self.client.get('/api/v1/notifications/history?state=read').json()['count'], 2)
        self.assertEqual(self.client.get('/api/v1/notifications/history?state=unread').json()['count'], 0)
        self.assertEqual(NotificacionOculta.objects.count(), 1)
        self.foreign.refresh_from_db()
        self.assertFalse(self.foreign.leida)

    def test_history_paginates_beyond_the_old_100_notice_limit_and_validates_parameters(self):
        now = timezone.now()
        Notificacion.objects.bulk_create([Notificacion(usuario_id=self.owner.pk, titulo=f'Histórico {index}',
            mensaje='Aviso sintético', tipo='general', leida=index % 2 == 0,
            creado_en=now-timedelta(days=index+1)) for index in range(105)])
        first = self.client.get('/api/v1/notifications/history').json()
        last = self.client.get('/api/v1/notifications/history?page=6').json()
        self.assertEqual(first['count'], 106)
        self.assertEqual(len(first['items']), 20)
        self.assertEqual(len(last['items']), 6)
        self.assertNotIn(first['items'][0]['id'], [item['id'] for item in last['items']])
        self.assertEqual(len(self.client.get('/api/v1/notifications?view=bell').json()), 100)
        for suffix in ['page=0', 'page=-1', 'page=abc', 'state=invalid']:
            self.assertEqual(self.client.get('/api/v1/notifications/history?'+suffix).status_code, 400)

    def test_mutations_require_csrf_and_get_never_mutates(self):
        for action in ['dismiss', 'restore', 'read']:
            url = f'/api/v1/notifications/{self.notice.pk}/{action}'
            self.assertEqual(self.client.get(url).status_code, 405)
            self.assertEqual(self.client.post(url, {}, format='json').status_code, 403)
        self.assertFalse(NotificacionOculta.objects.exists())
        self.notice.refresh_from_db()
        self.assertFalse(self.notice.leida)

    def test_missing_migration_does_not_break_bell_or_history_or_delete_the_notice(self):
        with patch('notificaciones.inbox.ready', return_value=False):
            self.assertEqual(len(self.client.get('/api/v1/notifications?view=bell').json()), 1)
            self.assertEqual(self.client.get('/api/v1/notifications/history').json()['count'], 1)
            self.assertEqual(self.post(f'/api/v1/notifications/{self.notice.pk}/dismiss', {}).status_code, 503)
        self.assertEqual(Notificacion.objects.count(), 2)
        self.assertFalse(NotificacionOculta.objects.exists())

    def test_new_preferences_do_not_bypass_role_or_news_visibility(self):
        restricted = Notificacion.objects.create(
            usuario_id=self.owner.pk, titulo='Aviso sólo RRHH', mensaje='Dato privado',
            tipo='tramite_rrhh', creado_en=timezone.now())
        for path in ['/api/v1/notifications?view=bell', '/api/v1/notifications/history']:
            body = self.client.get(path).json()
            items = body if isinstance(body, list) else body['items']
            self.assertNotIn(restricted.pk, [item['id'] for item in items])
        self.assertEqual(self.post(f'/api/v1/notifications/{restricted.pk}/dismiss', {}).status_code, 404)
