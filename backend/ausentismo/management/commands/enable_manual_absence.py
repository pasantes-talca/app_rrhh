"""Cambio aditivo con respaldo verificado; no carga registros de prueba."""
import hashlib
import json
from pathlib import Path
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection


class Command(BaseCommand):
    help = 'Agrega sólo ausencias.empleado_id e índice, con respaldo privado verificado obligatorio.'

    def add_arguments(self, parser):
        parser.add_argument('--backup-manifest', required=True)
        parser.add_argument('--apply', action='store_true')

    def handle(self, *args, **options):
        if connection.vendor != 'postgresql' or getattr(settings, 'OFFLINE_TESTING', False):
            raise CommandError('Sólo se aplica al PostgreSQL operativo, nunca a la base de pruebas.')
        manifest_path = Path(options['backup_manifest']).resolve()
        try:
            manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
            archive = (manifest_path.parent / manifest['postgresql']['file']).resolve()
            if archive.parent != manifest_path.parent or manifest['status'] != 'verified' or not manifest['postgresql']['archive_verified']:
                raise ValueError()
            if manifest['database'] != settings.DATABASES['default']['NAME']:
                raise ValueError()
            with archive.open('rb') as source:
                digest = hashlib.file_digest(source, 'sha256').hexdigest()
            if digest != manifest['postgresql']['sha256']:
                raise ValueError()
        except (OSError, ValueError, KeyError, TypeError):
            raise CommandError('Falta un respaldo verificado de esta BD o no coincide su checksum.') from None
        if not options['apply']:
            self.stdout.write('Respaldo verificado. Sin --apply no se modifica la BD.')
            return
        sql = (settings.BASE_DIR / 'ausentismo/migrations/20261230_carga_manual.sql').read_text(encoding='utf-8')
        with connection.cursor() as cursor:
            cursor.execute(sql)
        self.stdout.write(self.style.SUCCESS('Habilitación completada: columna e índice disponibles; históricos sin modificar.'))
