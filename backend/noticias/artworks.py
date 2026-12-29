"""Catálogo local de JPG originales; no crea tablas ni modifica las piezas."""
from io import BytesIO
from pathlib import Path

from django.conf import settings
from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

OCCASIONS = frozenset(('trabajador', 'revolucion_mayo', 'ninez', 'madre', 'navidad',
                      'patria', 'aguas_gaseosas', 'padre', 'san_martin', 'bandera', 'mujer'))


def is_fixed(design):
    return bool(design and design['template'] == 'efemeride' and
                design['data'].get('fixed_artwork') and design['data'].get('occasion') in OCCASIONS)


def original(occasion):
    if occasion not in OCCASIONS:
        raise ValidationError({'image': 'La imagen fija elegida no existe.'})
    root = Path(getattr(settings, 'NEWS_ARTWORK_ROOT', Path(__file__).parent / 'originales')).resolve()
    path = (root / f'{occasion}.jpg').resolve()
    try:
        if path.parent != root or path.stat().st_size > 10 * 1024 * 1024:
            raise ValueError()
        source = path.read_bytes()
        with Image.open(BytesIO(source)) as image:
            if image.format != 'JPEG' or image.width * image.height > 25_000_000:
                raise ValueError()
            image.verify()
        return source
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError) as error:
        raise ValidationError({'image': 'Falta incorporar el JPG original de esta noticia al catálogo. No se publicará una recreación.'}) from error


def save_for_news(design, instance, upload=None):
    """Cada publicación conserva su copia privada, byte por byte e independiente del catálogo."""
    from .design import unpack
    from core.files import private_file, save_image
    if not is_fixed(design):
        return save_image(upload) if upload else None
    if upload:
        raise ValidationError({'image': 'Esta noticia usa su imagen fija, no admite otra imagen adjunta.'})
    previous = unpack(instance.contenido)[1] if instance else None
    if (is_fixed(previous) and previous['data']['occasion'] == design['data']['occasion'] and
            instance.imagen and private_file(instance.imagen).is_file()):
        return None
    source = original(design['data']['occasion'])
    file = BytesIO(source)
    file.size = len(source)
    return save_image(file, formats={'JPEG'})
