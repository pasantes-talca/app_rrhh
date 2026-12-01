"""Archivos privados: rutas acotadas y nombres generados por el servidor."""
from io import BytesIO
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError


def private_file(stored):
    from .storage import resolve
    return resolve(stored)


def save_image(upload, folder="noticias", formats=None):
    if upload.size > 10 * 1024 * 1024:
        raise ValidationError({"image": "El máximo es 10 MB."})
    source = upload.read()
    try:
        with Image.open(BytesIO(source)) as image:
            if image.format not in (formats or {"JPEG", "PNG", "WEBP", "GIF"}) or image.width * image.height > 25_000_000:
                raise ValueError()
            kind = image.format.lower()
            image.verify()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as error:
        raise ValidationError({"image": "La imagen no es válida."}) from error
    if folder not in {"noticias", "perfiles"}:
        raise ValueError("Unsupported storage folder")
    relative = Path(folder) / f"{uuid4().hex}.{kind}"
    destination = Path(settings.PRIVATE_UPLOAD_ROOT).resolve() / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("xb") as output:
        output.write(source)
    # Flask guarda rutas relativas a su carpeta de aplicación. Conservar ese
    # formato mantiene legibles las publicaciones nuevas durante el rollback.
    legacy_root = (settings.BASE_DIR / "legacy-flask").resolve()
    try:
        return str(destination.relative_to(legacy_root))
    except ValueError:
        return str(destination)
