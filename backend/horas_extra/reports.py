"""Reporte Voetime y liquidación: conserva jornada, redondeo y plantilla originales."""
from collections import defaultdict
from copy import copy
from datetime import datetime, timedelta
from decimal import Decimal
from io import BytesIO
from pathlib import Path
import math
import re
import unicodedata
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


def normalized_name(value):
    return " ".join(sorted(re.findall(r"[a-z0-9]+", unicodedata.normalize("NFKD", str(value)).encode("ascii", "ignore").decode().lower())))


def html_dataframe(content):
    # Veotime exports HTML with an .xls suffix and mixed NUL-padded text.
    if content.startswith((b"\xff\xfe", b"\xfe\xff")):
        html = content.decode("utf-16")
    else:
        try:
            html = content.decode("utf-8")
        except UnicodeDecodeError:
            html = content.decode("latin1")
    soup = BeautifulSoup(html.replace("\x00", ""), "html.parser")
    frames = []
    identity = {}
    for table in soup.find_all("table"):
        rows = [[cell.get_text(" ", strip=True) for cell in row.find_all(["th", "td"], recursive=False)]
                for row in table.find_all("tr") if row.find_parent("table") is table]
        if table.get("id") == "encabezado_print":
            # Reset each block: never inherit another employee's identity.
            identity = {"cuit": "", "nombre": "", "legajo": ""}
            for cells in rows:
                for cell in cells:
                    label, sep, value = cell.partition(":")
                    key = {"cuil": "cuit", "apellido y nombre": "nombre", "legajo": "legajo"}.get(label.strip().lower())
                    if sep and key:
                        identity[key] = value.strip()
            continue
        for index, cells in enumerate(rows):
            columns = [cell.strip().lower() for cell in cells]
            if not {"fecha", "entradas", "salidas", "total hs"}.issubset(columns):
                continue
            if len(set(columns)) != len(columns):
                raise ValueError("El reporte contiene columnas repetidas.")
            values = []
            for row in rows[index + 1:]:
                if not row or all(not cell for cell in row):
                    continue
                if len(row) != len(columns):
                    raise ValueError("El reporte contiene filas incompletas.")
                values.append(row)
            frame = pd.DataFrame(values, columns=columns)
            for key, value in identity.items():
                frame[key] = value
            frames.append(frame)
            break
    if not frames:
        raise ValueError("No se encontró la tabla de asistencia.")
    return pd.concat(frames, ignore_index=True)


def dataframe(content, filename):
    if filename.lower().endswith(".csv"):
        return pd.read_csv(BytesIO(content), dtype=str)
    if content.lstrip().startswith((b"<", b"\xff\xfe<\x00", b"\xfe\xff\x00<")) or b"<table" in content[:4096].lower():
        return html_dataframe(content)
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
    record_ids = []
    errors = []
    issues = {}

    def report_error(number, row, reason):
        errors.append(f"Fila {number}: {reason}")
        name = str(row.get("nombre", "")).strip()[:150] or "Sin nombre en el reporte"
        key = (name, reason)
        if key not in issues:
            issues[key] = {"employee_name": name, "reason": reason, "count": 0, "rows": []}
        issue = issues[key]
        issue["count"] += 1
        if len(issue["rows"]) < 10:
            issue["rows"].append(number)

    name_candidates = None
    for number, (_, row) in enumerate(frame.iterrows(), 2):
        cuil = str(row["cuit"]).strip()
        entry = str(row.get("entradas", "")).replace("ds", "").strip()
        end = str(row.get("salidas", "")).replace("ds", "").strip()
        if "totales" in cuil.lower() or (not entry and not end and not str(row.get("total hs", "")).strip()):
            skipped += 1
            continue
        candidates = EmpleadoLegacy.objects.filter(cuil=cuil) if cuil else EmpleadoLegacy.objects.none()
        if not candidates.exists():
            match = re.fullmatch(r"\d{2}-(\d{7,8})-\d", cuil)
            candidates = EmpleadoLegacy.objects.filter(dni=match[1]) if match else EmpleadoLegacy.objects.none()
        if not candidates.exists() and str(row.get("legajo", "")).strip():
            candidates = EmpleadoLegacy.objects.filter(legajo=str(row["legajo"]).strip())
        if not candidates.exists() and str(row.get("nombre", "")).strip():
            # Full-name tokens only, independent of order/accents, never substring guesses.
            if name_candidates is None:
                name_candidates = defaultdict(list)
                for pk, name in EmpleadoLegacy.objects.values_list("pk", "nombre_apellido"):
                    name_candidates[normalized_name(name)].append(pk)
            candidates = EmpleadoLegacy.objects.filter(pk__in=name_candidates[normalized_name(row["nombre"])])
        matches = list(candidates.order_by("pk")[:2])
        if len(matches) != 1:
            report_error(number, row, "empleado no encontrado en la tabla empleados." if not matches else "identidad ambigua: hay más de una ficha coincidente.")
            skipped += 1
            continue
        employee = EmpleadoLegacy.objects.select_for_update().get(pk=matches[0].pk)
        if employee.estado == "Baja":
            report_error(number, row, "empleado dado de baja; no se importó.")
            skipped += 1
            continue
        try:
            date = None
            for fmt in ("%d/%m/%y", "%d/%m/%Y", "%Y-%m-%d", "%Y-%m-%d %H:%M:%S"):
                try:
                    date = datetime.strptime(str(row["fecha"]), fmt).date()
                    break
                except ValueError:
                    continue
            if not date or entry in {"", "Pendiente"}:
                raise ValueError()
            start = datetime.strptime(entry, "%H:%M").time()
            finish = datetime.strptime(end, "%H:%M").time() if end else None
        except ValueError:
            report_error(number, row, "fecha u horario inválido, inconsistente o con múltiples marcaciones; requiere revisión.")
            skipped += 1
            continue
        if HoraExtra.objects.filter(empleado=employee, fecha=date, hora_desde=None).exclude(estado='Rechazado').exists():
            report_error(number, row, 'ya existe una declaración manual para ese empleado y fecha; RRHH debe conciliarla antes de importar para no duplicar horas.')
            skipped += 1
            continue
        existing = HoraExtra.objects.filter(empleado=employee, fecha=date, hora_desde=start, hora_hasta=finish).first()
        if existing:
            if existing.estado != 'Rechazado' and (existing.cantidad_horas or 0) > 0:
                record_ids.append(existing.pk)
            skipped += 1
            continue
        if employee.jornada_horas is None or employee.jornada_horas <= 0:
            report_error(number, row, "falta configurar la jornada del empleado; no se asumieron 9 horas.")
            skipped += 1
            continue
        total = parse_hours(row.get("total hs", ""))
        if total <= 0:
            report_error(number, row, "Total Hs vacío o inválido; requiere revisión.")
            skipped += 1
            continue
        hours = round_hours(total - float(employee.jornada_horas))
        item = HoraExtra.objects.create(empleado=employee, fecha=date, hora_desde=start, hora_hasta=finish,
            cantidad_horas=hours, estado="Importado", cargador=user, creado_en=timezone.now())
        if hours > 0:
            record_ids.append(item.pk)
        created += 1
    return {"created": created, "skipped": skipped, "errors": errors[:50], "issues": list(issues.values())[:100], "record_ids": list(dict.fromkeys(record_ids))}


def export_workbook(records, dates=None):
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
    for date in sorted(dates if dates is not None else {r.fecha for r in records}):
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
        for column, value in enumerate([company.nombre if company else "", sector.nombre if sector else "", employee.legajo or employee.dni or "", employee.nombre_apellido], 1):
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


def export_print_workbook(records):
    """Plantilla de impresión original: mismos importes y clasificación que el semanal."""
    template = Path(settings.OVERTIME_PRINT_TEMPLATE)
    if not template.is_file():
        raise ValidationError("Falta la plantilla original de impresión de RRHH.")
    book = load_workbook(template)
    sheet = book["impresion"] if "impresion" in book.sheetnames else book.active
    if sheet.cell(1, 1).value != "NUM" or "NOMBRE" not in str(sheet.cell(1, 2).value).upper():
        raise ValidationError("La plantilla de impresión no tiene el formato original esperado.")
    # A NUM, B NOMBRE, C-I días, J feriado, K-M importes, N subtotal,
    # O redondeo manual, P total y Q firma (no se genera ninguna firma).
    holidays = set(Feriado.objects.values_list("fecha", flat=True))
    grouped = defaultdict(list)
    for item in records:
        grouped[item.empleado_id].append(item)
    ordered = sorted(grouped.values(), key=lambda rows: (unicodedata.normalize("NFKD", rows[0].empleado.nombre_apellido).casefold(), rows[0].empleado_id))
    last = max(sheet.max_row, 7 + len(ordered))
    for row in range(7, last + 1):
        for col in range(1, 18):
            cell = sheet.cell(row, col)
            if row > 7:
                cell._style = copy(sheet.cell(7, col)._style)
            cell.value = None
    for col in range(3, 11):
        sheet.cell(4, col).value = None
    for date in sorted({r.fecha for r in records}):
        col = 10 if date in holidays and date.weekday() != 6 else {6: 3, 0: 4, 1: 5, 2: 6, 3: 7, 4: 8, 5: 9}[date.weekday()]
        sheet.cell(4, col, date.strftime("%d/%m/%y"))
    row = 7
    for items in ordered:
        employee = items[0].empleado
        company = Empresa.objects.filter(pk=employee.empresa_id).first()
        totals = dict(lav=Decimal(0), sab=Decimal(0), dom_fer=Decimal(0))
        values = defaultdict(Decimal)
        for item in items:
            hours = item.cantidad_horas or Decimal(0)
            if hours <= 0:
                continue
            kind = "dom_fer" if item.fecha in holidays or item.fecha.weekday() == 6 else "sab" if item.fecha.weekday() == 5 else "lav"
            totals[kind] += hours
            col = 10 if item.fecha in holidays and item.fecha.weekday() != 6 else {6: 3, 0: 4, 1: 5, 2: 6, 3: 7, 4: 8, 5: 9}[item.fecha.weekday()]
            values[col] += hours
        if not sum(totals.values()):
            continue
        sheet.cell(row, 1, row - 6)
        sheet.cell(row, 2, employee.nombre_apellido).data_type = "s"
        for col in range(3, 11):
            sheet.cell(row, col, values[col])
        amounts = [totals[k] * (getattr(company, "tarifa_" + k) or 0) if company else 0 for k in totals]
        for col, amount in enumerate(amounts, 11):
            sheet.cell(row, col, amount)
        sheet.cell(row, 14, sum(amounts))
        sheet.cell(row, 15, 0)
        sheet.cell(row, 16, sum(amounts))
        row += 1
    sheet.print_area = f"A1:Q{max(row - 1, 7)}"
    sheet.page_setup.orientation = "landscape"
    sheet.page_setup.fitToWidth = 1
    sheet.page_setup.fitToHeight = 0
    output = BytesIO()
    book.save(output)
    output.seek(0)
    return output


def export_archive(records):
    """ZIP equivalente al proyecto horas_extra: un semanal por sector + impresión."""
    records = [r for r in records if (r.cantidad_horas or 0) > 0]
    if any((r.empleado.plaza or "").strip().casefold() == "salta" for r in records):
        raise ValidationError("RRHH debe validar la fórmula salarial de Salta antes de exportar importes. Las cantidades siguen disponibles en Indicadores → Horas extra; no se aplicaron tarifas de Mendoza a Salta.")
    if not records:
        raise ValidationError("No hay horas extra positivas para exportar.")
    weeks = defaultdict(list)
    for row in records:
        weeks[row.fecha - timedelta(days=row.fecha.weekday())].append(row)
    if len(weeks) > 1:
        output = BytesIO()
        with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
            for monday, items in sorted(weeks.items()):
                with zipfile.ZipFile(export_archive(items)) as weekly:
                    for filename in weekly.namelist():
                        archive.writestr(f'semana_{monday:%Y-%m-%d}/{filename}', weekly.read(filename))
        output.seek(0)
        return output
    grouped = defaultdict(list)
    for record in records:
        grouped[record.empleado.sector_id].append(record)
    output = BytesIO()
    used = set()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for sector_id, items in sorted(grouped.items(), key=lambda pair: pair[0] or 0):
            sector = Sector.objects.filter(pk=sector_id).first()
            name = sector.nombre if sector else "Sin sector"
            safe = re.sub(r'[^\w -]', '-', name).strip(" .-").replace(" ", "_")[:100] or "sector"
            filename = f"horas_extra_{safe}.xlsx"
            if filename.casefold() in used:
                filename = f"horas_extra_{safe}_{sector_id}.xlsx"
            used.add(filename.casefold())
            items = sorted(items, key=lambda r: (r.empleado.dni, r.empleado_id, r.fecha, r.pk))
            archive.writestr(filename, export_workbook(items, dates={r.fecha for r in records}).getvalue())
        archive.writestr("impresion_rrhh.xlsx", export_print_workbook(records).getvalue())
    output.seek(0)
    return output
