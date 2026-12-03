"""Cumpleaños personales y antigüedad son eventos independientes.

Sólo reglas de publicación: no se corrigen ni intercambian fechas de la BD.
El valor 01/01/1900 se deriva a revisión, no se presenta como una fecha confirmada.
"""
from calendar import monthrange
from datetime import date


def annual_date(value, year):
    # Conserva la convención previa: 29/02 se recuerda el 28/02 si no es bisiesto.
    return date(year, value.month, min(value.day, monthrange(year, value.month)[1]))


def next_occurrence(value, today):
    candidate = annual_date(value, today.year)
    return candidate if candidate >= today else annual_date(value, today.year + 1)


def birth_needs_review(born, started, today):
    return bool(born and (born > today or born == date(1900, 1, 1) or started and born >= started))


def people_dates(people, today, year, month):
    birthdays, anniversaries, calendar_events = [], [], []
    missing_birth_dates = missing_start_dates = review_birth_dates = 0
    for employee_id, name, born, started in people:
        missing_birth_dates += born is None
        missing_start_dates += started is None
        review = birth_needs_review(born, started, today)
        review_birth_dates += review
        if born and not review:
            upcoming = next_occurrence(born, today)
            days = (upcoming - today).days
            if days <= 30:
                birthdays.append({"employee_id": employee_id, "employee_name": name,
                                  "date": upcoming, "days": days, "age": upcoming.year - born.year})
            if born.month == month and annual_date(born, year) >= born:
                calendar_events.append({"date": annual_date(born, year), "title": f"Cumpleaños personal: {name}", "kind": "birthday"})
        if started and started <= today:
            upcoming = next_occurrence(started, today)
            years = upcoming.year - started.year
            days = (upcoming - today).days
            if years >= 1 and days <= 30:
                anniversaries.append({"employee_id": employee_id, "employee_name": name,
                                      "date": upcoming, "days": days, "years": years})
            if started.month == month and year > started.year:
                years_in_month = year - started.year
                calendar_events.append({"date": annual_date(started, year),
                    "title": f"Aniversario laboral: {name} · {years_in_month} {'año' if years_in_month == 1 else 'años'} en la empresa",
                    "kind": "work_anniversary"})
    for events in (birthdays, anniversaries):
        events.sort(key=lambda item: (item["days"], item["employee_name"].casefold(), item["employee_id"]))
    return {"birthdays": birthdays, "work_anniversaries": anniversaries, "calendar_events": calendar_events,
            "missing_birth_dates": missing_birth_dates, "review_birth_dates": review_birth_dates,
            "missing_start_dates": missing_start_dates}
