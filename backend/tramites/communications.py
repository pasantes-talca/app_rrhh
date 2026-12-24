import hashlib
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response
from core.audit import record
from core.access import require
from core.company_scope import scoped_employees
from core.personnel_policy import external_query
from noticias.views import _visible
from usuarios.models import Usuario
from .access import require_hr
from .models import LecturaComunicacion
from .services import ensure_ready


def current(user, kind, pk):
    if kind == 'noticia':
        row = get_object_or_404(_visible(user), pk=pk)
        from noticias.design import communication_content
        content = communication_content(row)
        return row.titulo, content, hashlib.sha256(content.encode()).hexdigest()
    raise serializers.ValidationError('Comunicación desconocida.')


@api_view(['GET', 'POST'])
def acknowledgement(request, kind, pk):
    ensure_ready()
    if kind == 'noticia':
        require(request.user, 'noticias')
    title, content, digest = current(request.user, kind, pk)
    criteria = {'usuario_id': request.user.pk, 'clase': kind, 'referencia_id': pk, 'version_hash': digest}
    if request.method == 'POST':
        confirmed = serializers.BooleanField().run_validation(request.data.get('confirmed', False))
        if not confirmed or request.data.get('version_hash') != digest:
            raise serializers.ValidationError('La comunicación cambió o falta tu confirmación. Volvé a leer la versión vigente.')
        with transaction.atomic():
            row, created = LecturaComunicacion.objects.get_or_create(**criteria, defaults={'titulo': title[:200], 'contenido': content})
            if created:
                record(request, 'comunicaciones', 'lectura_confirmada', row.pk)
    else:
        row = LecturaComunicacion.objects.filter(**criteria).first()
    return Response({'version_hash': digest, 'confirmed': row is not None, 'confirmed_at': row.creado_en if row else None,
                     'notice': 'Acuse de lectura declarado por el usuario; no equivale a una firma digital certificada.'})


@api_view(['GET'])
def readers(request, kind, pk):
    ensure_ready()
    require_hr(request)
    if kind == 'noticia':
        require(request.user, 'noticias')
    if kind == 'noticia':
        # RRHH puede seguir la lectura aunque no sea destinatario; no confirma
        # en nombre de nadie ni incluye gestores excluidos en los pendientes.
        from noticias.models import Noticia
        row = get_object_or_404(Noticia, pk=pk)
        from noticias.design import communication_content
        digest = hashlib.sha256(communication_content(row).encode()).hexdigest()
    else:
        _, _, digest = current(request.user, kind, pk)
    eligible = scoped_employees(request).filter(estado__iexact='Activo').exclude(external_query())
    users = Usuario.objects.filter(activo=True, empleado_id__in=eligible.values('pk')).select_related('rol')
    confirmed = {row.usuario_id: row.creado_en for row in LecturaComunicacion.objects.filter(clase=kind, referencia_id=pk, version_hash=digest)}
    result = []
    # Revalidar la audiencia de cada cuenta; no basta con tener acceso como RRHH.
    for user in users:
        if kind == 'noticia' and not _visible(user).filter(pk=pk).exists():
            continue
        result.append({'user_id': user.pk, 'name': user.nombre_mostrar or user.usuario,
                       'confirmed': user.pk in confirmed, 'confirmed_at': confirmed.get(user.pk)})
    return Response({'version_hash': digest, 'people': result, 'confirmed': sum(row['confirmed'] for row in result),
                     'pending': sum(not row['confirmed'] for row in result)})
