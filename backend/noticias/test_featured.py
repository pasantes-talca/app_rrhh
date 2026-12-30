from datetime import timedelta
from unittest.mock import patch

from django.utils import timezone

from core.testing import OfflineTestCase
from tramites.models import DestinatarioNoticia, PublicacionNoticia
from .models import Noticia


class WeeklyNewsTests(OfflineTestCase):
    def test_all_last_seven_days_sorted_and_no_future_drafts_or_older_news(self):
        now = timezone.now().replace(microsecond=0)

        def create(date, **changes):
            return Noticia.objects.create(titulo='Noticia semanal', contenido='Mensaje', creado_en=now,
                                          fecha_publicacion=date, **changes)

        rows = [create(now - timedelta(days=day)) for day in range(8)]
        tied = create(now)
        create(now - timedelta(days=7, seconds=1))
        create(now + timedelta(seconds=1))
        create(now, estado='Borrador')
        create(None)
        with patch('django.utils.timezone.now', return_value=now):
            response = self.client.get('/api/v1/news/featured')
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row['id'] for row in response.json()], [tied.pk] + [row.pk for row in rows])

    def test_carousel_preserves_audience_schedule_and_expiration(self):
        now = timezone.now().replace(microsecond=0)
        allowed = []
        for index in range(6):
            row = Noticia.objects.create(titulo=f'Noticia {index}', contenido='Mensaje', creado_en=now,
                                         fecha_publicacion=now)
            pub = PublicacionNoticia.objects.create(noticia_id=row.pk, audiencia='seleccion',
                desde=now - timedelta(minutes=1), hasta=None)
            DestinatarioNoticia.objects.create(publicacion=pub, empleado_id=self.employee.pk, excluido=False)
            allowed.append(row.pk)
        expired = Noticia.objects.create(titulo='Vencida', contenido='Mensaje', creado_en=now, fecha_publicacion=now)
        PublicacionNoticia.objects.create(noticia_id=expired.pk, audiencia='todos', desde=now - timedelta(days=1), hasta=now)
        future = Noticia.objects.create(titulo='Programada', contenido='Mensaje', creado_en=now, fecha_publicacion=now)
        PublicacionNoticia.objects.create(noticia_id=future.pk, audiencia='todos', desde=now + timedelta(hours=1))
        with patch('django.utils.timezone.now', return_value=now):
            response = self.client.get('/api/v1/news/featured')
            self.assertEqual(response.status_code, 200)
            self.assertEqual([row['id'] for row in response.json()], list(reversed(allowed)))
            self.login(self.other)
            self.assertEqual(self.client.get('/api/v1/news/featured').json(), [])
            self.login(self.hr)
            self.assertEqual(self.client.get('/api/v1/news/featured').json(), [])
