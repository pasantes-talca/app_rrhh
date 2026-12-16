from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase
from .management.commands.backup_portal import archive_files, checksum


class BackupTests(SimpleTestCase):
    def test_archives_all_available_roots_and_verifies_content(self):
        with TemporaryDirectory() as temporary:
            base = Path(temporary).resolve()
            source, output = base/'source', base/'backup'
            source.mkdir()
            output.mkdir()
            file = source/'documento.txt'
            file.write_bytes(b'Only synthetic data')
            manifest = archive_files(output, [source, base/'absent'])
            self.assertEqual(manifest['sha256'],checksum(output/'archivos-privados.zip'))
            self.assertFalse(manifest['roots'][1]['exists'])
            with ZipFile(output/'archivos-privados.zip') as archive:
                self.assertEqual(archive.read('root-0/documento.txt'),b'Only synthetic data')
            self.assertTrue(file.exists())

    def test_archive_refuses_root_and_preserves_source_on_failure(self):
        with TemporaryDirectory() as temporary:
            with self.assertRaises(CommandError):
                archive_files(Path(temporary),[Path(temporary).anchor])

    def test_sqlite_cannot_be_backed_up_as_postgresql(self):
        with TemporaryDirectory() as temporary:
            with self.assertRaises(CommandError):
                call_command('backup_portal',output_root=temporary)
