"""Feriados inamovibles de Argentina.gob.ar y regla interna de extensión del goce.

El sitio oficial usa holidays-{year}-es.json. Si aún no publicó el año o no
responde, se aplican las fechas recurrentes del art. 1 de la Ley 27.399. El
resultado identifica ese respaldo; no se presenta como consulta oficial en vivo.
No se excluyen fines de semana, trasladables, turísticos ni días no laborables.
"""
from datetime import date, timedelta
from html import unescape
import json
import re
from urllib.request import Request, urlopen

from django.conf import settings
from django.core.cache import cache
from rest_framework.exceptions import ValidationError

SOURCE = 'https://www.argentina.gob.ar/feriados'
LAW = 'https://www.argentina.gob.ar/normativa/nacional/ley-27399-281835/texto'
FEED = 'https://www.argentina.gob.ar/sites/default/files/holidays-{year}-es.json'
VERSION = 'inamovibles-extension-v1'
FIXED = [(1, 1, 'Año Nuevo'), (3, 24, 'Día Nacional de la Memoria por la Verdad y la Justicia'),
         (4, 2, 'Día del Veterano y de los Caídos en la Guerra de Malvinas'), (5, 1, 'Día del Trabajo'),
         (5, 25, 'Día de la Revolución de Mayo'), (6, 20, 'Paso a la Inmortalidad del General Don Manuel Belgrano'),
         (7, 9, 'Día de la Independencia'), (12, 8, 'Día de la Inmaculada Concepción de María'), (12, 25, 'Navidad')]


def easter(year):
    # Computus gregoriano (Meeus/Jones/Butcher), sin depender de paquetes externos.
    a, b, c = year % 19, year // 100, year % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    length = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * length) // 451
    value = h + length - 7 * m + 114
    return date(year, value // 31, value % 31 + 1)


def recurring(year):
    result = {date(year, month, day): name for month, day, name in FIXED}
    sunday = easter(year)
    result[sunday - timedelta(days=48)] = 'Carnaval'
    result[sunday - timedelta(days=47)] = 'Carnaval'
    result[sunday - timedelta(days=2)] = 'Viernes Santo'
    return result


def parse_official(payload, year):
    rows = payload['mainEntity']['itemListElement']
    if not isinstance(rows, list) or not 10 <= len(rows) <= 150:
        raise ValueError('Calendario oficial incompleto')
    result = {}
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get('item'), dict):
            raise ValueError('Entrada oficial inválida')
        item = row['item']
        category = item.get('additionalProperty', {})
        if not isinstance(category, dict):
            raise ValueError('Clasificación oficial inválida')
        if category.get('value') != 'inamovible':
            continue
        location = item.get('location')
        if location is not None and (not isinstance(location, dict) or location.get('@type') != 'Country' or location.get('name') != 'Argentina'):
            continue
        if not isinstance(item.get('startDate'), str) or not isinstance(item.get('name'), str):
            raise ValueError('Fecha o nombre oficiales inválidos')
        day = date.fromisoformat(item['startDate'])
        name = unescape(re.sub('<[^>]+>', '', item['name'])).strip()[:300]
        # El feed incluye en ocasiones el próximo 1 de enero para el contador.
        # Cada año se consulta por separado, sin atribuir esa fecha al año actual.
        if day.year != year:
            continue
        if not name:
            raise ValueError('Nombre oficial vacío')
        result[day] = name
    if not set(recurring(year)).issubset(result):
        raise ValueError('Faltan feriados inamovibles recurrentes')
    return result


def load_official(year):
    url = FEED.format(year=year)
    with urlopen(Request(url, headers={'User-Agent': 'TalcaCapitalHumano/1.0', 'Accept': 'application/json'}), timeout=4) as response:
        if not response.geturl().startswith('https://www.argentina.gob.ar/'):
            raise ValueError('Origen no permitido')
        raw = response.read(1_000_001)
        if len(raw) > 1_000_000:
            raise ValueError('Calendario demasiado grande')
    return parse_official(json.loads(raw.decode('utf-8-sig')), year)


def calendar(year):
    if not 2018 <= year <= 2099:
        raise ValidationError('El calendario de feriados admite períodos entre 2018 y 2099.')
    key = f'vacation-holidays-v1-{year}'
    if not getattr(settings, 'OFFLINE_TESTING', False):
        saved = cache.get(key)
        if saved is not None:
            return saved
        try:
            result = (load_official(year), 'official')
            cache.set(key, result, 86400)
            return result
        except (OSError, ValueError, KeyError, TypeError):
            # Año aún no publicado o caída de la fuente; nunca dejar de contar
            # Año Nuevo, Carnaval o Viernes Santo por una falla de conexión.
            result = (recurring(year), 'statutory')
            cache.set(key, result, 3600)
            return result
    return recurring(year), 'statutory'


def vacation_plan(start, requested_end):
    if requested_end < start or (requested_end - start).days >= 365:
        raise ValidationError('Seleccioná un período válido de hasta 365 días; puede cruzar de año.')
    if start.year < 2018 or requested_end.year > 2099:
        raise ValidationError('El calendario de feriados admite períodos entre 2018 y 2099.')
    # El rango ingresado define los días de saldo, no una fecha de regreso fija.
    days = (requested_end - start).days + 1
    current, consumed, excluded, calendars = start, 0, [], {}
    while consumed < days:
        if current.year not in calendars:
            calendars[current.year] = calendar(current.year)
        holidays, _ = calendars[current.year]
        if current in holidays:
            excluded.append({'date': current.isoformat(), 'name': holidays[current]})
        else:
            consumed += 1
        current += timedelta(days=1)
    return {'version': VERSION, 'date_from': start.isoformat(), 'requested_date_to': requested_end.isoformat(),
            'date_to': (current - timedelta(days=1)).isoformat(), 'return_date': current.isoformat(),
            'days': days, 'holiday_days': len(excluded), 'holidays': excluded, 'balance_year': start.year,
            'sources': [{'year': year, 'kind': kind, 'url': FEED.format(year=year) if kind == 'official' else LAW}
                        for year, (_, kind) in calendars.items()], 'source_url': SOURCE}
