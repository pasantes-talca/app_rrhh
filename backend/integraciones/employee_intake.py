"""Altas nuevas de Trilay en la ficha operativa, sin sobrescribir a RRHH.

Se invoca solo para IDs de origen que no existian antes de la instantanea.
Las fichas historicas excluidas del Excel no se vuelven a importar.
"""
import re
from datetime import date

from django.db import IntegrityError, transaction
from licencias.models import EmpleadoLegacy


def document(value):
    value = str(value or '').strip()
    if not value or not re.fullmatch(r'[0-9.\s-]+', value):
        return None
    return re.sub(r'\D', '', value) or None


def identity_value(value, *, numeric=False):
    value = ' '.join(str(value or '').split()).casefold()
    return (document(value) or value) if numeric else value


def intake_new_employees(records):
    """Retorna cantidades y vinculos comprobados para las cuentas del alta."""
    result = {'fichas_creadas': 0, 'fichas_ya_existentes': 0, 'fichas_para_revision': 0}
    links = {}
    existing = list(EmpleadoLegacy.objects.only('id', 'dni', 'cuil', 'legajo'))
    documents = {}
    for employee in existing:
        key = document(employee.dni)
        if key:
            documents.setdefault(key, []).append(employee)
    for row in records:
        key = document(row.get('numero_documento'))
        name = ' '.join(str(row.get(field) or '').strip() for field in ('apellido', 'nombre')).strip()
        legajo = str(row.get('numero_legajo') or '').strip() or None
        cuil = str(row.get('cuil') or '').strip() or None
        if not key or not name or name.isnumeric() or len(name) > 150 or len(key) > 20 or (legajo and len(legajo) > 50) or (cuil and len(cuil) > 30):
            result['fichas_para_revision'] += 1
            continue
        matches = documents.get(key, [])
        if matches:
            # El DNI único permite reutilizar la ficha sin sobrescribir los datos
            # de RRHH. Un legajo/CUIL perteneciente a otra persona exige revisión.
            conflicts = [employee for employee in existing if employee not in matches and (
                (legajo and identity_value(employee.legajo) == identity_value(legajo)) or
                (cuil and identity_value(employee.cuil, numeric=True) == identity_value(cuil, numeric=True)))]
            if len(matches) != 1 or conflicts:
                result['fichas_para_revision'] += 1
                continue
            result['fichas_ya_existentes'] += 1
            links[row['id_usuario']] = matches[0].pk
            continue
        if any((legajo and identity_value(employee.legajo) == identity_value(legajo)) or
               (cuil and identity_value(employee.cuil, numeric=True) == identity_value(cuil, numeric=True)) for employee in existing):
            result['fichas_para_revision'] += 1
            continue
        def source(field, maximum):
            value = str(row.get(field) or '').strip() or None
            if value and len(value) > maximum:
                raise ValueError('Campo de origen demasiado largo')
            return value
        try:
            address = ' '.join(str(row.get(field) or '').strip() for field in ('calle', 'numero_casa')).strip() or None
            if address and len(address) > 200:
                raise ValueError('Domicilio demasiado largo')
            ended = row.get('fecha_egreso')
            state = {'baja':'Baja','dado de baja':'Baja','inactivo':'Inactivo'}.get(identity_value(row.get('estado')),'Activo')
            payload = dict(nombre_apellido=name, dni=key, legajo=legajo, cuil=cuil,
                           nombre=source('nombre', 150), apellido=source('apellido', 150),
                           usuario_trilay=source('cod_usuario', 100), fecha_egreso=ended,
                           fecha_nacimiento=row.get('fecha_nacimiento'), fecha_ingreso=row.get('fecha_ingreso'),
                           domicilio=address, telefono=source('telefono', 50), correo=source('correo', 150),
                           provincia=source('provincia', 100),
                           genero={'M': 'Masculino', 'F': 'Femenino'}.get(str(row.get('sexo') or '').upper()),
                           estado='Baja' if ended and ended <= date.today() else state)
            # Savepoint: una carrera con un alta manual no rompe la instantanea.
            with transaction.atomic():
                employee = EmpleadoLegacy.objects.create(**payload)
        except (IntegrityError, ValueError):
            result['fichas_para_revision'] += 1
            continue
        documents[key] = [employee]
        existing.append(employee)
        links[row['id_usuario']] = employee.pk
        result['fichas_creadas'] += 1
    return result, links
