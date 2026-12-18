"""Avatares privados de la nómina, vinculados sólo por empleado_id."""
from io import BytesIO
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.decorators import api_view, permission_classes
from core.access import require
from core.company_scope import authorized_employees
from core.storage import resolve
from usuarios.models import Usuario
from usuarios.permissions import GestionPersonas


def photo_accounts():
    # Si hay varias cuentas vinculadas a la ficha, preferir una activa y luego
    # la primera cuenta con foto. Nunca vincular por nombre, DNI o legajo.
    return Usuario.objects.exclude(foto_perfil=None).exclude(foto_perfil='').order_by('-activo', 'pk')


@api_view(['GET'])
@permission_classes([GestionPersonas])
def employee_photo(request, employee_id):
    require(request.user, 'empleados', roles={'recursos_humanos', 'administrador'})
    get_object_or_404(authorized_employees(request.user), pk=employee_id)
    account = photo_accounts().filter(empleado_id=employee_id).first()
    if not account:
        raise Http404()
    path = resolve(account.foto_perfil, ('perfiles',))
    # Miniatura, no descargar la foto original de hasta 10 MB por cada fila.
    try:
        with Image.open(path) as source:
            if source.format not in {'JPEG', 'PNG', 'WEBP', 'GIF'} or source.width * source.height > 25_000_000:
                raise Http404()
            thumbnail = ImageOps.exif_transpose(source)
            thumbnail.thumbnail((96, 96))
            output = BytesIO()
            thumbnail.convert('RGBA').save(output, format='PNG')
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError):
        raise Http404() from None
    output.seek(0)
    response = FileResponse(output, content_type='image/png')
    response['Cache-Control'] = 'private, no-store'
    response['X-Content-Type-Options'] = 'nosniff'
    return response
