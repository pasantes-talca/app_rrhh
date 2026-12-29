"""Asignación puntual y revisable de sectores; no sincroniza ni cambia jerarquías."""
from collections import Counter, defaultdict
import hashlib
import json
import re
import unicodedata


def normalize(value):
    value = unicodedata.normalize('NFKD', value or '')
    return ' '.join(re.findall(r'[a-z0-9]+', ''.join(c for c in value if not unicodedata.combining(c)).lower()))


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()


PLACEHOLDERS = {'a definir', 'no informado', 'vacante', 'sin asignar'}


def specific_sector(area, role, inherited):
    """Subsectores explícitos del organigrama, nunca un sector por cada cargo.

    Reglas acotadas al área: «Administrativo de Facturación» dentro de Sistemas
    no traslada al auxiliar de Sistemas a Facturación. Una subrama no reconocida
    conserva el sector de su rama, no vuelve al departamento general.
    """
    scope, title = normalize(area), normalize(role)
    rules = {
        'produccion': [('soplado', 'Soplado')],
        'supply chain': [('almacen', 'Almacén'), ('mantenimiento vehicular', 'Mantenimiento'), ('compras', 'Compras')],
        'abastecimiento y logistica': [('almacen', 'Almacén'), ('expedicion', 'Expedición')],
        'logistica y expedicion': [('expedicion', 'Expedición'), ('choferes de larga distancia', 'Logística')],
        'comercial': [('facturacion', 'Facturación')],
        'contabilidad y bi': [('equipo contable', 'Contabilidad')],
        'finanzas': [('administracion general', 'Administración')],
        'contabilidad': [('administracion general', 'Administración')],
    }
    matches = {sector for phrase, sector in rules.get(scope, []) if re.search(r'\b' + re.escape(phrase) + r'\b', title)}
    return next(iter(matches)) if len(matches) == 1 else inherited


def chart_people(charts, sector_level='area'):
    """Incluye responsables, líderes en títulos históricos y ramas anidadas."""
    for site, chart in charts.items():
        def emit(name, area, role, sector):
            if normalize(name) and normalize(name) not in PLACEHOLDERS:
                return [{'site': site, 'name': name.strip(), 'area': area, 'role': role, 'sector': sector}]
            return []

        def teams(rows, area, inherited):
            for row in rows:
                role = row[0]
                sector = specific_sector(area, role.split(' · ', 1)[0], inherited) if sector_level == 'specific' else area
                # Algunos líderes están en el título histórico «Canal · Nombre».
                parts = role.split(' · ', 1)
                if len(parts) == 2:
                    yield from emit(parts[1], area, parts[0], sector)
                for name in row[1]:
                    yield from emit(name, area, role, sector)
                yield from teams(row[2] if len(row) > 2 else [], area, sector)

        for area in chart['areas']:
            yield from emit(area['responsable'][1], area['nombre'], area['responsable'][0], area['nombre'])
            yield from teams(area['equipos'], area['nombre'], area['nombre'])


def name_candidates(name, employees):
    """Sólo tokens completos, sin aproximación ortográfica ni primer apellido solo."""
    # Variante documental verificada; nunca hacer matching ortográfico general.
    aliases = {'cristian palavecino': 'christian palavecino'}
    tokens = Counter(aliases.get(normalize(name), normalize(name)).split())
    if sum(tokens.values()) < 2:
        return []
    matches = [row for row in employees if not tokens - Counter(normalize(row['nombre_apellido']).split())]
    if len(matches) > 1:
        active = [row for row in matches if normalize(row.get('estado')) == 'activo']
        if len(active) == 1 and all(normalize(row.get('estado')) in {'activo', 'inactivo', 'baja', 'dado de baja'} for row in matches):
            return active
    return matches


def build_plan(snapshot, resolutions=None, sector_level='specific', deferred=None):
    """No toca la BD. Los conflictos quedan sin asignar hasta una decisión explícita."""
    resolutions = resolutions or {}
    deferred = set(deferred or [])
    if sector_level not in {'area', 'specific'}:
        raise ValueError('El nivel de sector debe ser area o specific.')
    if deferred & {int(key) for key in resolutions}:
        raise ValueError('Una persona no puede quedar pendiente y resolverse en el mismo plan.')
    employees = snapshot['employees']
    sectors = snapshot['sectors']
    assignments = defaultdict(list)
    unresolved = []
    for person in chart_people(snapshot['charts'], sector_level):
        matches = name_candidates(person['name'], employees)
        if len(matches) > 1:
            verified = snapshot.get('verified_operators', {}).get(person['site'], {}).get(person['role'], [])
            confirmed = [row for row in matches if row['id'] in verified]
            if len(confirmed) == 1:
                matches = confirmed
        if len(matches) != 1:
            unresolved.append({**person, 'reason': 'ambiguous_name' if matches else 'not_found',
                               'candidates': [{'id': row['id'], 'name': row['nombre_apellido']} for row in matches]})
            continue
        assignments[matches[0]['id']].append(person)

    if set(resolutions) - {str(pk) for pk in assignments}:
        raise ValueError('Hay una resolución para una persona sin coincidencia en el organigrama.')
    if deferred - set(assignments):
        raise ValueError('Hay una persona pendiente sin coincidencia en el organigrama.')

    updates, unchanged, conflicts = [], [], []
    for employee in employees:
        entries = assignments.get(employee['id'], [])
        if not entries:
            continue
        areas = {normalize(entry['area']): entry['area'] for entry in entries}
        if employee['id'] in deferred:
            conflicts.append({'id': employee['id'], 'name': employee['nombre_apellido'],
                              'plaza': employee['plaza'], 'areas': sorted(areas.values()),
                              'reason': 'deferred_by_user', 'sources': entries})
            continue
        decision = resolutions.get(str(employee['id']))
        if decision is not None:
            if normalize(decision) not in areas:
                raise ValueError('La resolución debe ser una de las áreas donde aparece la persona.')
            entries = [entry for entry in entries if normalize(entry['area']) == normalize(decision)]
        areas = {normalize(entry['sector']): entry['sector'] for entry in entries}
        if len(areas) != 1:
            conflicts.append({'id': employee['id'], 'name': employee['nombre_apellido'],
                              'plaza': employee['plaza'], 'areas': sorted(areas.values()), 'sources': entries})
            continue
        area = next(iter(areas.values()))
        # RRHH es la abreviatura inequívoca del mismo sector, no un sector nuevo.
        aliases = {normalize(area)}
        if normalize(area) == 'recursos humanos':
            aliases.add('rrhh')
        if normalize(area) in {'higiene y seguridad', 'seguridad e higiene'}:
            aliases.update({'higiene y seguridad', 'seguridad e higiene'})
        all_catalog = [sector for sector in sectors if normalize(sector['nombre']) in aliases]
        catalog = [sector for sector in all_catalog if sector['activo']]
        if all_catalog and not catalog:
            conflicts.append({'id': employee['id'], 'name': employee['nombre_apellido'],
                              'areas': [area], 'reason': 'inactive_sector'})
            continue
        if len(catalog) > 1:
            exact = [sector for sector in catalog if normalize(sector['nombre']) == normalize(area)]
            catalog = exact if len(exact) == 1 else catalog
        if len(catalog) > 1:
            conflicts.append({'id': employee['id'], 'name': employee['nombre_apellido'],
                              'areas': [area], 'reason': 'duplicate_sector'})
            continue
        target = catalog[0] if catalog else {'id': None, 'nombre': area}
        item = {'id': employee['id'], 'name': employee['nombre_apellido'], 'plaza': employee['plaza'],
                'old_sector_id': employee['sector_id'], 'old_sector': employee['sector'],
                'sector_id': target['id'], 'sector': target['nombre'], 'sources': entries}
        (unchanged if target['id'] is not None and employee['sector_id'] == target['id'] and employee['sector'] == target['nombre'] else updates).append(item)

    # Dirección y Operaciones no están dentro de un área: no deducir un sector.
    leadership = []
    for site, chart in snapshot['charts'].items():
        for key in ('direccion', 'operaciones'):
            leadership.append({'site': site, **chart[key]})
    return {'snapshot_hash': digest(snapshot), 'versions': snapshot['versions'],
            'sector_level': sector_level, 'deferred': sorted(deferred),
            'updates': updates, 'unchanged': unchanged, 'conflicts': conflicts,
            'unresolved': unresolved, 'leadership_without_area': leadership,
            'create_sectors': sorted({row['sector'] for row in updates if row['sector_id'] is None}),
            'not_in_charts': [row['id'] for row in employees if row['id'] not in assignments]}


def snapshot():
    from pathlib import Path
    from .views import _load
    from licencias.models import EmpleadoLegacy
    from perfil.models import Sector
    charts, versions = {}, {}
    for site in ('mendoza', 'salta'):
        chart, version, _, _ = _load(site)
        charts[site], versions[site] = chart, version
    # Padrón ya verificado con el Draw.io: sólo desambigua identidades de
    # operarios; no se usa para inferir sectores de personas fuera del dibujo.
    operators = json.loads((Path(__file__).parents[1] / 'horas_extra' / 'operator_roster.json').read_text(encoding='utf-8'))
    return {'charts': charts, 'versions': versions,
            'verified_operators': {site: operators[site] for site in charts},
            'employees': list(EmpleadoLegacy.objects.order_by('pk').values(
                'id', 'nombre_apellido', 'plaza', 'sector_id', 'sector', 'estado', 'actualizado_en')),
            'sectors': list(Sector.objects.order_by('pk').values('id', 'nombre', 'activo'))}
