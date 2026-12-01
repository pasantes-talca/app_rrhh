"""Reporte Voetime y liquidación: conserva jornada, redondeo y plantilla originales."""
from collections import defaultdict
from datetime import datetime
from decimal import Decimal
from io import BytesIO
from pathlib import Path
import math
import re
import zipfile

import pandas as pd
from bs4 import BeautifulSoup
from django.conf import settings
from django.utils import timezone
from openpyxl import load_workbook
from rest_framework.exceptions import ValidationError
from licencias.models import EmpleadoLegacy
from perfil.models import Empresa, Sector
from noticias.models import Feriado
from .models import HoraExtra


def dataframe(content, filename):
    if filename.lower().endswith(".csv"):
        return pd.read_csv(BytesIO(content), dtype=str)
    if content.lstrip().startswith((b"<", b"\xff\xfe<")) or b"<table" in content[:4096].lower():
        soup = BeautifulSoup(content.decode("latin1").replace("\x00", ""), "html.parser")
        table = soup.find("table")
        if table is None:
            raise ValueError("No se encontró una tabla en el archivo.")
        rows = [[cell.get_text(strip=True) for cell in row.find_all(["th", "td"])] for row in table.find_all("tr")]
        if len(rows) < 2:
            raise ValueError("La tabla está vacía.")
        return pd.DataFrame(rows[1:], columns=rows[0])
    if zipfile.is_zipfile(BytesIO(content)):
        with zipfile.ZipFile(BytesIO(content)) as archive:
            if sum(item.file_size for item in archive.infolist()) > 100 * 1024 * 1024:
                raise ValueError("El archivo expandido supera el límite.")
    return pd.read_excel(BytesIO(content), dtype=str)


def round_hours(value):
    if value <= 0:
        return 0
    return int(value) + (value - int(value) >= .75)


def parse_hours(value):
    try:
        hours, minutes = str(value).split(":")
        result = float(hours) + float(minutes) / 60
        return result if math.isfinite(result) else 0
    except (ValueError, TypeError):
        return 0


def import_report(content, filename, user):
    try:
        frame = dataframe(content, filename).fillna("")
    except Exception as error:
        # No devolver mensajes del parser (pueden incluir contenido del archivo).
        raise ValueError("No se pudo interpretar el reporte.") from error
    frame.columns = [str(column).strip().lower() for column in frame.columns]
    if len(frame) > 10000 or frame.columns.duplicated().any():
        raise ValueError("El reporte excede 10.000 filas o contiene columnas repetidas.")
    if not {"cuit", "fecha"}.issubset(frame.columns):
        raise ValueError("El archivo debe contener CUIT y Fecha.")
    created = skipped = 0
    errors = []
    for number, (_, row) in enumerate(frame.iterrows(), 2):
        cuil = str(row["cuit"]).strip()
        if not cuil or "Totales" in cuil:
            skipped += 1
            continue
        candidates = EmpleadoLegacy.objects.filter(cuil=cuil)
        if not candidates.exists():
            match = re.fullmatch(r"\d{2}-(\d{7,8})-\d", cuil)
            candidates = EmpleadoLegacy.objects.filter(dni=match[1]) if match else EmpleadoLegacy.objects.none()
        if not candidates.exists() and str(row.get("nombre", "")).strip():
            candidates = EmpleadoLegacy.objects.filter(nombre_apellido__icontains=str(row["nombre"]).strip())
        matches = list(candidates.order_by("pk")[:2])
        if len(matches) != 1:
            errors.append(f"Fila {number}: empleado no encontrado o identidad ambigua.")
            skipped += 1
            continue
        employee = EmpleadoLegacy.objects.select_for_update().get(pk=matches[0].pk)
        try:
            date = None
            for fmt in ("%d/%m/%y", "%d/%m/%Y", "%Y-%m-%d", "%Y-%m-%d %H:%M:%S"):
                try:
                    date = datetime.strptime(str(row["fecha"]), fmt).date()
                    break
                except ValueError:
                    continue
            entry = str(row.get("entradas", "")).replace("ds", "").strip()
            end = str(row.get("salidas", "")).replace("ds", "").strip()
            if not date or entry in {"", "Pendiente"}:
                raise ValueError()
            start = datetime.strptime(entry, "%H:%M").time()
            finish = datetime.strptime(end, "%H:%M").time() if end else None
        except ValueError:
            errors.append(f"Fila {number}: fecha u horario inválido.")
            skipped += 1
            continue
        if HoraExtra.objects.filter(empleado=employee, fecha=date, hora_desde=start, hora_hasta=finish).exists():
            skipped += 1
            continue
        hours = round_hours(parse_hours(row.get("total hs", "")) - float(employee.jornada_horas or 9))
        HoraExtra.objects.create(empleado=employee, fecha=date, hora_desde=start, hora_hasta=finish,
            cantidad_horas=hours, estado="Pendiente", cargador=user, creado_en=timezone.now())
        created += 1
    return {"created": created, "skipped": skipped, "errors": errors[:50]}


def export_workbook(records):
    template = Path(settings.OVERTIME_TEMPLATE)
    if not template.is_file():
        raise ValidationError("Falta la plantilla original de liquidación; no se generó un reemplazo.")
    workbook = load_workbook(template)
    sheet = workbook.active
    holidays = set(Feriado.objects.values_list("fecha", flat=True))
    grouped = defaultdict(list)
    columns = {0: 6, 1: 7, 2: 8, 3: 9, 4: 10, 5: 11, 6: 5}
    for record in records:
        grouped[record.empleado_id].append(record)
    for date in sorted({r.fecha for r in records}):
        sheet.cell(4, columns[date.weekday()], date.strftime("%d/%m/%y"))
    index = 7
    for rows in grouped.values():
        employee = rows[0].empleado
        company = Empresa.objects.filter(pk=employee.empresa_id).first()
        sector = Sector.objects.filter(pk=employee.sector_id).first()
        totals = {"lav": Decimal(0), "sab": Decimal(0), "dom_fer": Decimal(0)}
        values = defaultdict(Decimal)
        for row in rows:
            hours = row.cantidad_horas or Decimal(0)
            if hours <= 0:
                continue
            kind = "dom_fer" if row.fecha in holidays or row.fecha.weekday() == 6 else "sab" if row.fecha.weekday() == 5 else "lav"
            totals[kind] += hours
            column = (5 if row.fecha.weekday() == 6 else 12) if kind == "dom_fer" else columns[row.fecha.weekday()]
            values[column] += hours
        if not sum(totals.values()):
            continue
        for column, value in enumerate([company.nombre if company else "", sector.nombre if sector else "", employee.cuil or employee.dni or "", employee.nombre_apellido], 1):
            cell = sheet.cell(index, column, value)
            cell.data_type = "s"  # No ejecutar nombres/DNI que comiencen con '=' como fórmulas.
        for column, hours in values.items():
            sheet.cell(index, column, hours)
        subtotals = [totals[key] * (getattr(company, "tarifa_" + key) or 0) if company else 0 for key in totals]
        for column, subtotal in enumerate(subtotals, 13):
            if subtotal > 0:
                sheet.cell(index, column, subtotal)
        if sum(subtotals) > 0:
            sheet.cell(index, 16, sum(subtotals))
            sheet.cell(index, 18, sum(subtotals))
        index += 1
    output = BytesIO()
    workbook.save(output)
    output.seek(0)
    return output
