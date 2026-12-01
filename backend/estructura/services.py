"""Reglas y PDF independientes de Flask; misma estructura y validaciones originales."""
from io import BytesIO
from xml.sax.saxutils import escape

ORGANIGRAMA = {
    'direccion': {'cargo': 'Gerente General', 'nombre': 'Sol Alonso'},
    'operaciones': {'cargo': 'Gerente de Operaciones', 'nombre': 'Ignacio Diaz'},
    'areas': [
        {'nombre': 'Finanzas', 'icono': 'bi-cash-coin', 'color': 'gold', 'responsable': ('Gerente de Finanzas', 'Marcos Ciaramitaro'), 'equipos': [
            ('Analista de Tesorería', ['Adrian Pamelin']), ('Administración general', ['Arancibia Emanuel']), ('Auditor interno', ['Armando Viani'])]},
        {'nombre': 'Contabilidad y BI', 'icono': 'bi-bar-chart-line', 'color': 'violet', 'responsable': ('Gerente de Contabilidad', 'Patricia Nicastro'), 'equipos': [
            ('Líder de Costo y BI', ['Diana Subia']), ('Equipo contable', ['Jorgelina Tonelli', 'Doris Barañao'])]},
        {'nombre': 'Supply Chain', 'icono': 'bi-box-seam', 'color': 'orange', 'responsable': ('Gerente Supply Chain', 'Damian Díaz'), 'equipos': [
            ('Responsable de Almacén', ['Jose Agricolo', 'Mauro Ticona']), ('Mantenimiento vehicular', ['Adrian Tello']), ('Operación de almacén', ['Miguel Monte']), ('Compras', ['Gabriel Dominguez'])]},
        {'nombre': 'Comercial', 'icono': 'bi-graph-up-arrow', 'color': 'blue', 'responsable': ('Gerente Comercial Nacional', 'Juan Ignacio Distefano'), 'equipos': [
            ('Canal Supermercados · Jorge Guillen', ['Carina Marzola', 'Guillermo Bean', 'Veronica Llaneza', 'Maximiliano Gagliano']),
            ('Canal Distribuidores · Manuel Castillo', ['Emiliano Calle', 'Fabián Cordoba', 'Martin Artigas', 'Eduardo Juarez', 'Pablo Castro', 'Gerardo Morales']),
            ('Canal Minorista · Miguel Barbero', ['Julio Peralta', 'Martin Pereira', 'Angel Corales', 'Ruben Reynoso']), ('Facturación', ['Roberto Albornoz'])]},
        {'nombre': 'Producción', 'icono': 'bi-gear-wide-connected', 'color': 'red', 'responsable': ('Gerente de Producción', 'Daniel Diaz'), 'equipos': [
            ('Líder de Producción · Matias Barroso', []), ('Supervisores de Producción', ['Marcelo Paez', 'Jorge Sotelo', 'Juan Sevilla', 'Darío Azzolina']), ('Supervisor de Soplado', ['Fabian Barraquero']),
            ('Operarios de Producción', ['Leandro Salinas', 'Carlos Garcia', 'Aldo Antonucci', 'Gaston Montiel', 'Danilo Lopez', 'Eduardo Albornoz', 'Santiago Borquez', 'Andres Sosa', 'Alejo Gauna', 'Alexander Gutierrez', 'Juan Escobar', 'Ernesto Gonzalez', 'Franco Lopez', 'Martin Sanchez', 'Felix Campillay']),
            ('Operarios de Soplado', ['Marcelo Rosales', 'Juan Soria', 'Marcelo Carbone', 'Miguel Avila', 'Cristian Calderon', 'Jose Quiroga', 'Walter Aguilera'])]},
        {'nombre': 'Mantenimiento', 'icono': 'bi-tools', 'color': 'slate', 'responsable': ('Líder de Mantenimiento', 'Juan Pablo Longhin'), 'equipos': [
            ('Operarios de Mantenimiento', ['Ricardo Zamora', 'Gustavo Muñoz', 'Hector Funes', 'Sebastian Pinti', 'Eduardo Mendoza', 'Gaspar Coria', 'Cristian Bertinatto', 'Roberto Videla', 'Zanabria Lucas'])]},
        {'nombre': 'Recursos Humanos', 'icono': 'bi-people', 'color': 'pink', 'responsable': ('Gerente de RR. HH.', 'Luciana Liguori'), 'equipos': [
            ('Analista Junior', ['Romina Subia']), ('Administración de RR. HH.', ['Andrea Alonso'])]},
        {'nombre': 'Logística y Expedición', 'icono': 'bi-truck', 'color': 'green', 'responsable': ('Líder de Logística y Expedición', 'Ariel Garro'), 'equipos': [
            ('Responsable de Expedición', ['Carlos Bagnardi']), ('Choferes de larga distancia', ['Alberto Olguin', 'Franco Mahona', 'Carlos Motta', 'Carlos Lescano']), ('Operarios de Expedición', ['Nestor Marin', 'Mauricio Montenegro', 'Nicolas Di Batista', 'Emiliano Flores', 'Facundo Gini'])]},
        {'nombre': 'Calidad, Seguridad y Tecnología', 'icono': 'bi-shield-check', 'color': 'cyan', 'responsable': ('Líder de Calidad y Jarabe', 'Agustin Rodriguez'), 'equipos': [
            ('Higiene y Seguridad · Celeste Rosales', []), ('Calidad y Jarabe', ['Dario Alonso', 'Luis Moya', 'Renna Juan', 'Juan Amaya', 'Gustavo Funes', 'Carlos Videla', 'Carlos Abrego', 'Mauro Diaz']),
            ('Sistemas · Daniel Rinaldi', ['Giuliana Bonora', 'Adriano Rovelli']), ('Legales', [])]},
    ],
}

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

