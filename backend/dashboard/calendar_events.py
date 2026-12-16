"""Eventos del calendario: solo comunicaciones y personal autorizados."""
from calendar import monthrange
from datetime import date, datetime, time, timedelta

from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from core.access import require
from core.company_scope import operational
from licencias.models import SolicitudLicencia
from noticias.views import _visible
from usuarios.roles import has_role
from vacaciones.services import is_vacation


def can_read(user, module):
    try:
        require(user, module)
        return True
    except PermissionDenied:
        return False


def month_bounds(year, month):
    return date(year, month, 1), date(year, month, monthrange(year, month)[1])


def publication_day(value):
    return timezone.localtime(value).date() if timezone.is_aware(value) else value.date()


def news_events(request, year, month):
    if not can_read(request.user, 'noticias'):
        return []
    first, last = month_bounds(year, month)
    start = timezone.make_aware(datetime.combine(first, time.min))
    stop = timezone.make_aware(datetime.combine(last + timedelta(days=1), time.min))
    matching = (Q(fecha_publicacion__gte=start, fecha_publicacion__lt=stop)
                | Q(fecha_publicacion__isnull=True, creado_en__gte=start, creado_en__lt=stop)
                | Q(es_fecha_importante=True, fecha_importante__range=(first, last)))
    events = []
    # La audiencia se revalida igual que en Noticias. No publicar contenido privado
    # ni considerar borradores. La fecha local evita mover publicaciones de día.
    for item in _visible(request.user).filter(matching).only('id', 'titulo', 'fecha_publicacion', 'creado_en', 'es_fecha_importante', 'fecha_importante'):
        published = item.fecha_publicacion or item.creado_en
        days = {publication_day(published)} if published else set()
        if item.es_fecha_importante and item.fecha_importante:
            days.add(item.fecha_importante)
        for day in sorted(days):
            if first <= day <= last:
                events.append({'date': day, 'title': item.titulo, 'kind': 'news',
                               'url': f'/noticias?referencia={item.pk}'})
    return events


def personnel_events(request, year, month):
    # Toda persona conserva su calendario propio, incluso RRHH/Gerencia.
    # Gerencia o supervisión por sí solas no habilitan calendarios ajenos.
    management = has_role(request.user, 'recursos_humanos', 'administrador')
    allowed = {module for module in ['vacaciones', 'licencias'] if can_read(request.user, module)}
    if not allowed:
        return []
    first, last = month_bounds(year, month)
    rows = SolicitudLicencia.objects.select_related('empleado', 'tipo_licencia').filter(
        fecha_desde__lte=last, fecha_hasta__gte=first, estado__in=['Pendiente', 'Aprobada'])
    own = Q(empleado_id=request.user.empleado_id) if request.user.empleado_id else Q(pk__in=[])
    rows = rows.filter(own | Q(pk__in=operational(rows, request).values('pk'))) if management else rows.filter(own)
    events = []
    for item in rows.order_by('fecha_desde', 'pk'):
        vacation = is_vacation(item.tipo_licencia.nombre)
        if ('vacaciones' if vacation else 'licencias') not in allowed:
            continue
        kind = 'vacation' if vacation else 'leave'
        label = 'Vacaciones' if vacation else 'Licencia'
        # Sin motivos, diagnósticos, archivos ni datos médicos en el calendario.
        title = f'{item.empleado.nombre_apellido} · {label} · {item.estado} · {item.fecha_desde:%d/%m/%Y} al {item.fecha_hasta:%d/%m/%Y}'
        personal = item.empleado_id == request.user.empleado_id
        view = 'personal' if personal else 'gestion'
        url = f'/vacaciones?vista={view}&referencia={item.pk}&year={year}&month={month}' if vacation else f'/licencias?referencia={item.pk}&vista={view}'
        day, stop = max(first, item.fecha_desde), min(last, item.fecha_hasta)
        while day <= stop:
            events.append({'date': day, 'title': title, 'kind': kind, 'url': url})
            day += timedelta(days=1)
    return events
