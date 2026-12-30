from usuarios.roles import has_role
from datetime import timedelta
from django.conf import settings

from django.utils import timezone
from licencias.models import EmpleadoLegacy, SolicitudLicencia
from horas_extra.models import HoraExtra
from documentos.models import Documento, Recibo
from noticias.models import Feriado
from rest_framework.decorators import api_view
from rest_framework.response import Response
from core.validation import query_int
from core.company_scope import operational, assigned_employees
from .people_dates import birth_needs_review, next_occurrence, people_dates
from .greeting import greeting_name
from .calendar_events import news_events, personnel_events, month_bounds
from perfil.models import Empresa
from core.company_scope import names_query
from vacaciones.services import vacation_requests


MANAGEMENT_ROLES = {"administrador", "recursos_humanos", "gerencia"}


@api_view(["GET"])
def resumen(request):
    today = timezone.localdate()
    year = query_int(request, "year", today.year, 2000, 2200)
    month = query_int(request, "month", today.month, 1, 12)
    management = has_role(request.user, *MANAGEMENT_ROLES)
    employee_id = request.user.empleado_id
    name = greeting_name(request.user)

    vacations = vacation_requests()
    licenses = SolicitudLicencia.objects.filter(estado="Pendiente").exclude(pk__in=vacations.values('pk'))
    vacations = vacations.filter(estado="Pendiente")
    overtime = HoraExtra.objects.filter(estado__in=['Pendiente','Pendiente RRHH'])
    documents = Documento.objects.filter(estado="Activo")
    receipts = Recibo.objects.filter(estado="Pendiente") if settings.PAYROLL_RECEIPTS_ENABLED else Recibo.objects.none()
    core_companies = Empresa.objects.filter(names_query("nombre", ("oeste", "oelsa"))).values("pk")
    if not management:
        if employee_id:
            licenses = licenses.filter(empleado_id=employee_id)
            vacations = vacations.filter(empleado_id=employee_id)
            overtime = overtime.filter(empleado_id=employee_id)
            documents = documents.filter(empleado_id=employee_id, visible_empleado=True)
            receipts = receipts.filter(empleado_id=employee_id)
        else:
            licenses, overtime, documents, receipts = licenses.none(), overtime.none(), documents.none(), receipts.none()
            vacations = vacations.none()
    # Misma bandeja del inicio original: solo envíos de empleados a RR. HH.
    if management:
        licenses = licenses.filter(empleado__empresa_id__in=core_companies)
        overtime = overtime.filter(empleado__empresa_id__in=core_companies)
        documents = documents.filter(empleado__empresa_id__in=core_companies)
        receipts = receipts.filter(empleado__empresa_id__in=core_companies)
        documents = documents.filter(cargador__rol__nombre="empleado")
        licenses = operational(licenses, request)
        vacations = operational(vacations, request)
        overtime = operational(overtime, request)
        documents = operational(documents, request)
        receipts = operational(receipts, request)
    core_people = EmpleadoLegacy.objects.filter(estado="Activo", empresa_id__in=core_companies)
    counts = {"active_employees": assigned_employees(request).filter(estado="Activo").count() if management else None,
        "pending_vacations": vacations.count(), "pending_licenses": licenses.count(), "pending_overtime": overtime.count(),
        "received_documents": documents.count(), "pending_receipts": receipts.count()}
    people = operational(core_people, request, "pk").values_list("pk", "nombre_apellido", "fecha_nacimiento", "fecha_ingreso")
    important_dates = Feriado.objects.filter(fecha__range=(today, today + timedelta(days=120))).order_by("fecha").values_list("fecha", "descripcion")

    dates = people_dates(people, today, year, month)
    calendar_events = dates["calendar_events"]
    calendar_events.extend(news_events(request, year, month))
    calendar_events.extend(personnel_events(request, year, month))

    upcoming_events = []
    for event_date, title in important_dates:
        event = {"date": event_date, "title": title or "Fecha importante", "kind": "holiday"}
        upcoming_events.append(event)
    # El mes consultado puede ser pasado: no limitarlo a la lista de próximos feriados.
    first, last = month_bounds(year, month)
    calendar_events.extend({'date': day, 'title': title or 'Fecha importante', 'kind': 'holiday'}
        for day, title in Feriado.objects.filter(fecha__range=(first, last)).values_list('fecha', 'descripcion'))

    birthday_today = False
    if employee_id:
        personal_dates = EmpleadoLegacy.objects.filter(pk=employee_id).values_list("fecha_nacimiento", "fecha_ingreso").first()
        if personal_dates:
            born, started = personal_dates
            birthday_today = bool(born and not birth_needs_review(born, started, today) and next_occurrence(born, today) == today)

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
        "birthdays": dates["birthdays"],
        "work_anniversaries": dates["work_anniversaries"],
        "upcoming_events": upcoming_events[:5],
        "calendar_events": sorted(calendar_events, key=lambda item: item["date"]),
        "year": year,
        "month": month,
        "recent_licenses": recent_licenses,
        "recent_overtime": recent_overtime,
        "recent_documents": recent_documents,
        "missing_birth_dates": dates["missing_birth_dates"] if management else 0,
        "review_birth_dates": dates["review_birth_dates"] if management else 0,
        "missing_start_dates": dates["missing_start_dates"] if management else 0,
    })
