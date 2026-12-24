import time
from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections, DatabaseError
from noticias.publication import publish_due, ready


class Command(BaseCommand):
    help = 'Notifica noticias que entraron en vigencia. La visibilidad se valida en cada lectura, sin depender del worker.'

    def add_arguments(self, parser):
        parser.add_argument('--worker', action='store_true')
        parser.add_argument('--interval', type=int, default=60)

    def handle(self, *args, **options):
        if not 15 <= options['interval'] <= 3600:
            raise CommandError('El intervalo debe estar entre 15 y 3600 segundos.')
        while True:
            try:
                close_old_connections()
                if not ready():
                    raise CommandError('Falta aplicar tramites 0002 (programación de noticias).')
                count = publish_due()
                if count:
                    self.stdout.write(f'Noticias: {count} avisos generados.')
            except (DatabaseError, CommandError):
                if not options['worker']:
                    raise
                self.stderr.write('Noticias: no se pudo comprobar la publicación. Se reintentará; revisá conexión y migración.')
            if not options['worker']:
                break
            try:
                time.sleep(options['interval'])
            except KeyboardInterrupt:
                break
