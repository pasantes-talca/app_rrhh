"""Copia verificada y repetible. Conserva originales; jamás cambia la base de datos."""
import hashlib
from pathlib import Path
import shutil
import os
from uuid import uuid4
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


class Command(BaseCommand):
    help = "Planifica la copia de uploads históricos a PRIVATE_UPLOAD_ROOT. --apply copia sin borrar ni sobrescribir."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")

    def handle(self, *args, **options):
        target = Path(settings.PRIVATE_UPLOAD_ROOT).resolve()
        sources = tuple(dict.fromkeys(Path(root).resolve() for root in (settings.LEGACY_UPLOAD_ROOT, settings.LEGACY_MEDIA_ROOT)))
        pending = {}
        identical = 0
        for source in sources:
            if source == target or not source.exists():
                continue
            if source in target.parents or target in source.parents:
                raise CommandError("El destino y el origen no pueden estar anidados.")
            for path in source.rglob("*"):
                if path.is_symlink():
                    raise CommandError("Se encontró un enlace simbólico; revisar almacenamiento antes de copiar.")
                if not path.is_file():
                    continue
                if source not in path.resolve().parents:
                    raise CommandError("Se detectó una ruta fuera del origen.")
                relative = path.relative_to(source)
                destination = target / relative
                if target not in destination.resolve().parents:
                    raise CommandError("Una ruta del destino sale de la carpeta autorizada.")
                previous = destination if destination.exists() else pending.get(relative)
                if previous:
                    if not previous.is_file() or digest(previous) != digest(path):
                        raise CommandError("Hay archivos con la misma ruta y contenido diferente. No se copió nada; revisar manualmente.")
                    identical += 1
                else:
                    pending[relative] = path
        if options["apply"]:
            for relative, source in pending.items():
                destination = target / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                temporary = destination.parent / (".copy-" + uuid4().hex)
                try:
                    with source.open("rb") as original, temporary.open("xb") as output:
                        shutil.copyfileobj(original, output)
                    if digest(source) != digest(temporary):
                        raise CommandError("No coincide la copia. Se conserva el original; repetir tras revisar el almacenamiento.")
                    # Publicar solo archivos completos; link falla si el destino existe.
                    os.link(temporary, destination)
                except OSError:
                    raise CommandError("No se pudo completar la copia. Se conservan originales; revisar permisos y repetir.") from None
                finally:
                    temporary.unlink(missing_ok=True)
        self.stdout.write(f"Archivos {'copiados' if options['apply'] else 'por copiar'}: {len(pending)}. Ya idénticos: {identical}. Originales conservados. Sin cambios de BD.")
