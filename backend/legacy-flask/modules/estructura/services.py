import copy
from io import BytesIO
from xml.sax.saxutils import escape

from sqlalchemy import inspect

from extensions import db
from .models import OrganigramaVersion


COLORS = ('gold', 'violet', 'orange', 'blue', 'red', 'slate', 'pink', 'green', 'cyan')
ICONS = ('bi-people', 'bi-cash-coin', 'bi-bar-chart-line', 'bi-box-seam', 'bi-graph-up-arrow',
         'bi-gear-wide-connected', 'bi-tools', 'bi-truck', 'bi-shield-check')


def _text(value, label, limit=150):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise ValueError(f'{label}: completá un texto de entre 1 y {limit} caracteres.')
    if any(ord(char) < 32 and char not in '\n\r\t' for char in value):
        raise ValueError(f'{label}: contiene caracteres no válidos.')
    return value.strip()


def validate_chart(value):
    if not isinstance(value, dict):
        raise ValueError('El organigrama tiene un formato inválido.')
    chart = {}
    for key in ('direccion', 'operaciones'):
        leader = value.get(key)
        if not isinstance(leader, dict):
            raise ValueError('Completá los datos de dirección y operaciones.')
        chart[key] = {field: _text(leader.get(field), field) for field in ('cargo', 'nombre')}
    areas = value.get('areas')
    if not isinstance(areas, list) or not 1 <= len(areas) <= 40:
        raise ValueError('El organigrama debe tener entre 1 y 40 áreas.')
    chart['areas'] = []
    total_people = 0
    for area in areas:
        if not isinstance(area, dict):
            raise ValueError('Hay un área inválida.')
        responsible = area.get('responsable')
        if not isinstance(responsible, (list, tuple)) or len(responsible) != 2:
            raise ValueError('Completá el cargo y el nombre del responsable de cada área.')
        teams = area.get('equipos')
        if not isinstance(teams, list) or len(teams) > 40:
            raise ValueError('Cada área admite hasta 40 equipos.')
        clean_teams = []
        for team in teams:
            if not isinstance(team, (list, tuple)) or len(team) != 2 or not isinstance(team[1], list) or len(team[1]) > 300:
                raise ValueError('Revisá los integrantes del equipo (máximo 300).')
            members = [_text(person, 'Integrante') for person in team[1]]
            total_people += len(members)
            if total_people > 2000:
                raise ValueError('El organigrama admite hasta 2000 integrantes.')
            clean_teams.append([_text(team[0], 'Equipo'), members])
        chart['areas'].append({
            'nombre': _text(area.get('nombre'), 'Área'),
            'responsable': [_text(responsible[0], 'Cargo'), _text(responsible[1], 'Responsable')],
            'color': area.get('color') if area.get('color') in COLORS else 'red',
            'icono': area.get('icono') if area.get('icono') in ICONS else 'bi-people', 'equipos': clean_teams,
        })
    return chart


def load_chart(default):
    ready = inspect(db.engine).has_table('organigrama_versiones', schema='rrhh')
    if not ready:
        return copy.deepcopy(default), 'initial', None, False
    # La unicidad de "anterior" impide publicaciones simultáneas sobre una misma versión.
    latest = OrganigramaVersion.query.order_by(OrganigramaVersion.publicado_en.desc(), OrganigramaVersion.id.desc()).first()
    if latest:
        return copy.deepcopy(latest.contenido), latest.id, latest.publicado_en, True
    return copy.deepcopy(default), 'initial', None, True


def chart_pdf(chart, updated_at=None):
    from reportlab.lib import colors
    from reportlab.lib.enums import TA_CENTER
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buffer = BytesIO()
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle('TalcaTitle', parent=styles['Title'], textColor=colors.HexColor('#d71920'), fontSize=21))
    styles.add(ParagraphStyle('TalcaLeader', parent=styles['Normal'], alignment=TA_CENTER, spaceAfter=8, leading=15))
    styles.add(ParagraphStyle('TalcaBody', parent=styles['BodyText'], fontSize=10, leading=14))
    content = [Paragraph('TALCA · Estructura organizacional', styles['TalcaTitle']), Spacer(1, 12)]
    if updated_at:
        content.append(Paragraph('Versión publicada: ' + updated_at.strftime('%d/%m/%Y %H:%M UTC'), styles['Normal']))
        content.append(Spacer(1, 10))
    for key in ('direccion', 'operaciones'):
        leader = chart[key]
        content.append(Paragraph(f"{escape(leader['cargo'])}<br/><b>{escape(leader['nombre'])}</b>", styles['TalcaLeader']))
    content.append(Spacer(1, 10))
    for area in chart['areas']:
        heading = Paragraph(escape(area['nombre']), styles['Heading2'])
        responsible = Paragraph(f"<b>{escape(area['responsable'][0])}</b><br/>{escape(area['responsable'][1])}", styles['TalcaBody'])
        content.append(KeepTogether([heading, responsible, Spacer(1, 8)]))
        for title, members in area['equipos']:
            content.append(Paragraph(escape(title), styles['Heading3']))
            if members:
                rows = [[Paragraph(escape(name), styles['TalcaBody'])] for name in members]
                table = Table(rows, colWidths=[487], hAlign='LEFT')
                table.setStyle(TableStyle([
                    ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#fcf7f5')),
                    ('LEFTPADDING', (0, 0), (-1, -1), 10),
                    ('TOPPADDING', (0, 0), (-1, -1), 4),
                    ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
                ]))
                content.append(table)
            else:
                content.append(Paragraph('Sin integrantes informados.', styles['TalcaBody']))
            content.append(Spacer(1, 6))
        content.append(Spacer(1, 12))

    def footer(canvas, document):
        canvas.setFont('Helvetica', 8)
        canvas.setFillColor(colors.HexColor('#71696b'))
        canvas.drawString(42, 25, 'TALCA · Uso interno · Organigrama completo')
        canvas.drawRightString(A4[0] - 42, 25, f'Página {document.page}')

    document = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=42, leftMargin=42, topMargin=36, bottomMargin=42)
    document.build(content, onFirstPage=footer, onLaterPages=footer)
    buffer.seek(0)
    return buffer
