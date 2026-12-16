"""Respaldo de PostgreSQL y archivos privados; nunca elimina ni restaura datos."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
from datetime import datetime, timezone
from uuid import uuid4
from zipfile import ZipFile, ZIP_DEFLATED

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from core.storage import roots


def checksum(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def secure_folder(path):
    path.mkdir(mode=0o700, parents=False, exist_ok=False)
    if os.name == 'nt':
        sid = subprocess.run(['powershell.exe', '-NoProfile', '-Command',
            '[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value'],
            check=True, capture_output=True, text=True, timeout=30).stdout.strip()
        if not sid.startswith('S-1-') or any(c not in 'S0123456789-' for c in sid):
            raise CommandError('No se pudo determinar el propietario del respaldo.')
        subprocess.run(['icacls.exe', str(path), '/inheritance:r', '/grant:r',
            f'*{sid}:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F'],
            check=True, capture_output=True, timeout=30)
    else:
        path.chmod(0o700)


def archive_files(folder, sources):
    inventory = []
    path = folder / 'archivos-privados.zip'
    with ZipFile(path, 'x', compression=ZIP_DEFLATED) as archive:
        for index, source in enumerate(sources):
            root = Path(source).resolve()
            item = {'source': str(root), 'archive_root': f'root-{index}', 'exists': root.exists(), 'files': []}
            inventory.append(item)
            if not root.exists():
                continue
            if not root.is_dir() or root == Path(root.anchor):
                raise CommandError('Origen de archivos no válido para el respaldo.')
            for original in sorted(root.rglob('*')):
                if original.is_symlink() or original.resolve() != original:
                    raise CommandError('Hay enlaces o redirecciones en el origen; Sistemas debe revisarlos antes de respaldar.')
                if not original.is_file():
                    continue
                before = original.stat()
                digest = checksum(original)
                name = f'root-{index}/' + original.relative_to(root).as_posix()
                archive.write(original, name)
                after = original.stat()
                if (before.st_size, before.st_mtime_ns) != (after.st_size, after.st_mtime_ns):
                    raise CommandError('Un archivo cambió durante el respaldo. Pausá las escrituras y repetí la operación.')
                item['files'].append({'file': name, 'sha256': digest, 'bytes': after.st_size})
    with ZipFile(path) as archive:
        if archive.testzip() is not None:
            raise CommandError('No se pudo verificar el archivo ZIP.')
        for item in inventory:
            for saved in item['files']:
                with archive.open(saved['file']) as stream:
                    if hashlib.file_digest(stream, 'sha256').hexdigest() != saved['sha256']:
                        raise CommandError('No coincide la integridad de un archivo respaldado.')
    return {'file': path.name, 'bytes': path.stat().st_size, 'sha256': checksum(path), 'roots': inventory}


class Command(BaseCommand):
    help = 'Respalda la BD completa y todos los orígenes privados locales; verifica los archivos sin restaurarlos. No borra respaldos anteriores.'

    def add_arguments(self, parser):
        parser.add_argument('--output-root', required=True, help='Carpeta existente, fuera de archivos públicos, para guardar respaldos privados.')
        parser.add_argument('--postgres-bin', help='Carpeta con pg_dump y pg_restore de versión compatible con el servidor.')
        parser.add_argument('--database-only', action='store_true', help='Solo BD, para migraciones. No equivale al respaldo completo de recuperación.')

    def handle(self, *args, **options):
        database = settings.DATABASES['default']
        if connection.vendor != 'postgresql':
            raise CommandError('Este comando requiere PostgreSQL. No se respalda una base de pruebas SQLite como si fuera productiva.')
        parent = Path(options['output_root']).resolve()
        sources = roots()
        forbidden = (*sources, settings.FRONTEND_DIST, settings.STATIC_ROOT)
        if not parent.is_dir() or parent == Path(parent.anchor) or any(parent == Path(root).resolve() or Path(root).resolve() in parent.parents for root in forbidden):
            raise CommandError('Elegí una carpeta existente fuera de los archivos públicos y de los orígenes a respaldar.')
        suffix = '.exe' if os.name == 'nt' else ''
        def executable(name):
            value = Path(options['postgres_bin']) / (name + suffix) if options['postgres_bin'] else shutil.which(name)
            if not value or not Path(value).is_file():
                raise CommandError('Falta pg_dump/pg_restore. Instalá el cliente PostgreSQL compatible o indicá --postgres-bin.')
            return str(value)
        dump, restore = executable('pg_dump'), executable('pg_restore')
        folder = parent / ('talca-' + datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-') + uuid4().hex[:8])
        manifest = {'status': 'incomplete', 'created_at': datetime.now(timezone.utc).isoformat(),
                    'database': database['NAME'], 'files_included': not options['database_only']}
        manifest_path = folder / 'manifest.json'
        def save_manifest():
            manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding='utf-8')
        try:
            secure_folder(folder)
            save_manifest()
            destination = folder / 'database.dump'
            environment = os.environ.copy()
            environment.update(PGPASSWORD=database.get('PASSWORD', ''), PGCLIENTENCODING='UTF8', PGOPTIONS='-c default_transaction_read_only=on')
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
                    cursor.execute('SELECT pg_export_snapshot()')
                    snapshot = cursor.fetchone()[0]
                subprocess.run([dump, '--no-password', '-h', database.get('HOST') or 'localhost',
                    '-p', str(database.get('PORT') or 5432), '-U', database.get('USER') or '', '-d', database['NAME'],
                    '--format=custom', '--file', str(destination), '--snapshot', snapshot, '--lock-wait-timeout=10000'],
                    env=environment, check=True, capture_output=True, timeout=1800)
            # Recorrer todos los datos del dump, no solo su índice. Nunca conectar pg_restore a una BD.
            subprocess.run([restore, '--file=' + os.devnull, str(destination)], check=True, capture_output=True, timeout=1800)
            manifest['postgresql'] = {'file': destination.name, 'sha256': checksum(destination), 'bytes': destination.stat().st_size, 'archive_verified': True}
            if not options['database_only']:
                manifest['uploads'] = archive_files(folder, sources)
            manifest['status'] = 'verified'
            save_manifest()
        except Exception as error:
            # No publicar stderr de PostgreSQL, contraseñas, rutas de documentos ni datos personales.
            if manifest_path.exists():
                manifest['status'] = 'failed'
                save_manifest()
            raise CommandError('El respaldo no se completó. Se conservaron los archivos parciales para revisión; no se modificó ni eliminó el origen. Error: ' + type(error).__name__) from None
        self.stdout.write(self.style.SUCCESS('Respaldo verificado: ' + str(folder)))
        if options['database_only']:
            self.stdout.write('Solo BD. Para recuperación completa también se necesitan los archivos privados y la configuración segura del servidor.')
