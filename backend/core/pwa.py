"""Iconos públicos de instalación: sólo el logo corporativo, nunca fotos personales."""
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from django.conf import settings
from django.http import Http404, HttpResponse
from django.views.decorators.http import require_safe
from PIL import Image, ImageOps


@lru_cache(maxsize=12)
def _icon(path, modified, size):
    with Image.open(path) as source:
        # El arte tiene márgenes laterales transparentes: el encuadre cuadrado
        # central conserva completa la placa y mejora su lectura como ícono.
        logo = ImageOps.fit(source.convert('RGBA'), (size, size), Image.Resampling.LANCZOS)
        canvas = Image.new('RGB', (size, size), '#ffffff')
        canvas.paste(logo, (0, 0), logo)
        output = BytesIO()
        canvas.save(output, format='PNG')
        return output.getvalue()


@require_safe
def app_icon(request, size):
    if size not in {32, 48, 180, 192, 512}:
        raise Http404()
    path = Path(settings.FRONTEND_DIST) / 'logo-talca-capital-humano-ondas.png'
    try:
        content = _icon(str(path), path.stat().st_mtime_ns, size)
    except (OSError, ValueError):
        raise Http404() from None
    response = HttpResponse(content, content_type='image/png')
    response['Cache-Control'] = 'public, max-age=3600'
    response['X-Content-Type-Options'] = 'nosniff'
    return response
