from calendar import monthrange
from datetime import date, timedelta

from django.utils import timezone
from licencias.models import EmpleadoLegacy, SolicitudLicencia
from horas_extra.models import HoraExtra
from documentos.models import Documento, Recibo
from noticias.models import Feriado
from rest_framework.decorators import api_view
from rest_framework.response import Response
from core.validation import query_int


MANAGEMENT_ROLES = {"administrador", "recursos_humanos"}


def _next_birthday(born, today):
    try:
        candidate = born.replace(year=today.year)
    except ValueError:
        candidate = date(today.year, 2, 28)
    if candidate < today:
        try:
            candidate = born.replace(year=today.year + 1)
        except ValueError:
            candidate = date(today.year + 1, 2, 28)
    return candidate


@api_view(["GET"])
def resumen(request):
    today = timezone.localdate()
    year = query_int(request, "year", today.year, 2000, 2200)
    month = query_int(request, "month", today.month, 1, 12)
    management = request.user.rol.nombre in MANAGEMENT_ROLES
    employee_id = request.user.empleado_id
    name = (request.user.nombre_mostrar or request.user.usuario or "Usuario").split()[0].title()

    licenses = SolicitudLicencia.objects.filter(estado="Pendiente")
    overtime = HoraExtra.objects.filter(estado="Pendiente")
    documents = Documento.objects.filter(estado="Activo")
    receipts = Recibo.objects.filter(estado="Pendiente")
    if not management:
        if employee_id:
            licenses = licenses.filter(empleado_id=employee_id)
            overtime = overtime.filter(empleado_id=employee_id)
            documents = documents.filter(empleado_id=employee_id, visible_empleado=True)
            receipts = receipts.filter(empleado_id=employee_id)
        else:
            licenses, overtime, documents, receipts = licenses.none(), overtime.none(), documents.none(), receipts.none()
    # Misma bandeja del inicio original: solo envíos de empleados a RR. HH.
    if management:
        documents = documents.filter(cargador__rol__nombre="empleado")
    counts = {"active_employees": EmpleadoLegacy.objects.filter(estado="Activo").count() if management else None,
        "pending_licenses": licenses.count(), "pending_overtime": overtime.count(),
        "received_documents": documents.count(), "pending_receipts": receipts.count()}
    people = EmpleadoLegacy.objects.filter(estado="Activo", fecha_nacimiento__isnull=False).values_list("nombre_apellido", "fecha_nacimiento")
    important_dates = Feriado.objects.filter(fecha__range=(today, today + timedelta(days=120))).order_by("fecha").values_list("fecha", "descripcion")

    birthdays = []
    calendar_events = []
    for employee_name, born in people:
        upcoming = _next_birthday(born, today)
        days = (upcoming - today).days
        if days <= 30:
            birthdays.append({"employee_name": employee_name, "date": upcoming, "days": days, "age": upcoming.year - born.year})
        if born.month == month:
            day = min(born.day, monthrange(year, month)[1])
            calendar_events.append({"date": date(year, month, day), "title": employee_name, "kind": "birthday"})
    birthdays.sort(key=lambda item: (item["days"], item["employee_name"].casefold()))

    upcoming_events = []
    for event_date, title in important_dates:
        event = {"date": event_date, "title": title or "Fecha importante", "kind": "holiday"}
        upcoming_events.append(event)
        if event_date.year == year and event_date.month == month:
            calendar_events.append(event)

    birthday_today = False
    if employee_id:
        born = EmpleadoLegacy.objects.filter(pk=employee_id).values_list("fecha_nacimiento", flat=True).first()
        birthday_today = bool(born and (born.month, born.day) == (today.month, today.day))

    recent_licenses = [{"id": item.pk, "name": item.empleado.nombre_apellido,
        "detail": f"{item.tipo_licencia.nombre} · {item.fecha_desde:%d/%m/%Y}", "status": item.estado}
        for item in licenses.select_related("empleado", "tipo_licencia").order_by("-creado_en")[:5]]
    recent_overtime = [{"id": item.pk, "name": item.empleado.nombre_apellido,
        "detail": f"{item.fecha:%d/%m/%Y} · {item.cantidad_horas or 0} h", "status": item.estado}
        for item in overtime.select_related("empleado").order_by("-creado_en")[:5]]
    recent_documents = [{"id": item.pk, "name": item.nombre_documento,
        "detail": f"{item.empleado.nombre_apellido if item.empleado else 'Sin empleado'} · {item.creado_en:%d/%m}",
        "status": item.estado} for item in documents.select_related("empleado").order_by("-creado_en")[:5]]

    return Response({
        "name": name,
        "management": management,
        "birthday_today": birthday_today,
        "counts": counts,
        "birthdays": birthdays,
        "upcoming_events": upcoming_events[:5],
        "calendar_events": sorted(calendar_events, key=lambda item: item["date"]),
        "year": year,
        "month": month,
        "recent_licenses": recent_licenses,
        "recent_overtime": recent_overtime,
        "recent_documents": recent_documents,
        "missing_birth_dates": EmpleadoLegacy.objects.filter(estado="Activo", fecha_nacimiento__isnull=True).count() if management else 0,
    })
