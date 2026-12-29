"""PDF vectorial: esquema completo en una lámina horizontal, sin capturas de pantalla."""
from functools import lru_cache
from io import BytesIO
from math import hypot
from pathlib import Path
from threading import Lock
from xml.sax.saxutils import escape
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

RED=colors.HexColor('#d71920')
INK=colors.HexColor('#272125')
LINE=colors.HexColor('#a69a9d')
PAPER=colors.HexColor('#fff8f6')
CONNECTOR=colors.HexColor('#70686d')
_FONT_LOCK = Lock()


@lru_cache(maxsize=1)
def diagram_font():
    """La misma Inter local del portal, embebida y sin recursos de Internet."""
    name = 'TalcaInter'
    with _FONT_LOCK:
        if name not in pdfmetrics.getRegisteredFontNames():
            root = Path(__file__).resolve().parents[2]
            path = root / 'frontend' / 'public' / 'fonts' / 'inter-latin-variable.ttf'
            pdfmetrics.registerFont(TTFont(name, str(path)))
    return name


def diagram_lines(text, font, size, width):
    """Ajuste por ancho real; también corta palabras largas como overflow-wrap:anywhere."""
    lines = []
    current = ''
    for word in text.split():
        candidate = (current + ' ' + word).strip()
        if pdfmetrics.stringWidth(candidate, font, size) <= width:
            current = candidate
            continue
        if current:
            lines.append(current)
            current = ''
        for char in word:
            if current and pdfmetrics.stringWidth(current + char, font, size) > width:
                lines.append(current)
                current = ''
            current += char
    if current:
        lines.append(current)
    return lines or ['']


def diagram_text(node, font):
    """Padding, bloques, centrado y altura de línea de org-scheme-stage-source."""
    size = 14
    width = max(1, node['width'] - 23)
    while True:
        blocks = [(diagram_lines(node['title'], font, size, width), True)] if node['title'] else []
        blocks += [(diagram_lines(name, font, size, width), False) for name in node['members']]
        height = sum(len(lines) * size * 1.25 for lines, _ in blocks)
        height += max(0, len(blocks) - 1) * 2 + (2 if node['title'] else 0)
        if height <= node['height'] - 24 or size <= 2:
            return size, height, blocks
        size -= .5


def connector(canvas, points, dashed=False, arrow=True):
    """Orthogonal source geometry with a small classic arrow, as in Draw.io."""
    if len(points) < 2:
        return
    canvas.saveState()
    canvas.setStrokeColor(RED if dashed else CONNECTOR)
    canvas.setFillColor(RED if dashed else CONNECTOR)
    canvas.setLineWidth(1.5)
    canvas.setLineJoin(1)
    canvas.setDash(3, 6) if dashed else canvas.setDash()
    path = canvas.beginPath()
    path.moveTo(*points[0])
    for point in points[1:]:
        path.lineTo(*point)
    canvas.drawPath(path)
    if arrow:
        x, y = points[-1]
        previous = next((p for p in reversed(points[:-1]) if p != points[-1]), None)
        if previous is not None:
            dx, dy = x - previous[0], y - previous[1]
            length = hypot(dx, dy)
            ux, uy = dx / length, dy / length
            head = canvas.beginPath()
            head.moveTo(x - ux * 9 - uy * 3.5, y - uy * 9 + ux * 3.5)
            head.lineTo(x, y)
            head.lineTo(x - ux * 9 + uy * 3.5, y - uy * 9 - ux * 3.5)
            head.lineTo(x - ux * 7, y - uy * 7)
            head.close()
            canvas.drawPath(head, fill=1, stroke=0)
    canvas.restoreState()


def source_diagram_pdf(diagram, site='Mendoza'):
    """Una sola hoja horizontal de tamaño nativo: sin reducirla a A4 ni rasterizar."""
    output=BytesIO()
    height=diagram['height']
    # Si la revisión es vertical, ampliar la hoja en lugar de girar los nombres
    # o comprimir las letras. Los cuadros y sus conexiones no se redistribuyen.
    width = max(diagram['width'], height * 1.414 if diagram['width'] <= height else diagram['width'])
    canvas=Canvas(output,pagesize=(width,height),pageCompression=1)
    canvas.setTitle('Organigrama TALCA '+site+' · '+diagram['source'])
    canvas.setAuthor('Talca Capital Humano')
    canvas.setSubject('Organigrama completo en una hoja horizontal de gran formato; texto vectorial ampliable.')
    canvas.translate((width - diagram['width']) / 2, 0)
    font = diagram_font()
    for edge in diagram['edges']:
        connector(canvas, [(x, height-y) for x,y in edge['points']],
                  dashed=edge['dashed'], arrow=edge['arrow'])
    for node in diagram['nodes']:
        x,y,w,h=node['x'],height-node['y']-node['height'],node['width'],node['height']
        root = node['id']==diagram['focus_id']
        canvas.setLineWidth(2 if root else 1.5)
        canvas.setStrokeColor(colors.HexColor('#e51b23') if root else colors.HexColor('#71696b'))
        canvas.setFillColor(colors.HexColor('#fffdfb'))
        # El borde CSS está dentro del rectángulo, no crece hacia sus conectores.
        inset = 1 if root else .75
        canvas.roundRect(x+inset,y+inset,w-2*inset,h-2*inset,8,fill=1,stroke=1)
        size, text_height, blocks = diagram_text(node, font)
        top = y + (h + text_height) / 2
        canvas.setFont(font, size)
        canvas.setFillColor(colors.HexColor('#252224'))
        canvas.setStrokeColor(colors.HexColor('#252224'))
        for lines, bold in blocks:
            canvas.setLineWidth(size * .025 if bold else 0)
            for line in lines:
                # Inter embebida + énfasis vectorial para el cargo; nombres
                # separados y centrados como los bloques HTML de la pantalla.
                canvas.drawCentredString(x+w/2, top-size, line, mode=2 if bold else 0)
                top -= size * 1.25
            top -= 4 if bold else 2
    canvas.showPage()
    canvas.save()
    output.seek(0)
    return output


def paragraph(text,width,bold=False,size=11):
    style=ParagraphStyle('node',fontName='Helvetica-Bold' if bold else 'Helvetica',fontSize=size,leading=size+4,textColor=INK)
    content=Paragraph(escape(text).replace('\n','<br/>'),style)
    _,height=content.wrap(width,10000)
    return content,height


def box(canvas,x,y,width,title,name='',accent=False):
    first,h1=paragraph(title,width-24,True)
    second,h2=paragraph(name,width-24) if name else (None,0)
    height=max(52,h1+h2+28)
    canvas.setFillColor(PAPER if not accent else colors.HexColor('#ffe4e3'))
    canvas.setStrokeColor(RED if accent else LINE)
    canvas.roundRect(x,y-height,width,height,8,fill=1,stroke=1)
    first.drawOn(canvas,x+12,y-12-h1)
    if second:
        second.drawOn(canvas,x+12,y-16-h1-h2)
    return height


def heading(canvas,width,height,site,subtitle,published,page):
    canvas.setFillColor(RED)
    canvas.setFont('Helvetica-Bold',17)
    canvas.drawString(32,height-32,'TALCA · Estructura organizacional')
    canvas.setFont('Helvetica',11)
    canvas.setFillColor(INK)
    canvas.drawString(32,height-51,(site+' · ' if site else '')+subtitle)
    canvas.setFont('Helvetica',8)
    canvas.setFillColor(colors.HexColor('#73686b'))
    canvas.drawString(32,18,'Uso interno · Esquema jerárquico · '+(published.strftime('%d/%m/%Y %H:%M UTC') if published else 'Versión inicial'))
    canvas.drawRightString(width-32,18,f'Página {page}')


def chart_diagram_pdf(chart,published=None,site=None):
    output=BytesIO()
    canvas=Canvas(output,pageCompression=1)
    canvas.setTitle('Organigrama TALCA'+(' - '+site if site else ''))
    # Panorama completo en una hoja apaisada, sin reducir el texto a tamaño ilegible.
    width=max(842, len(chart['areas'])*224+64)
    height=570
    canvas.setPageSize((width,height))
    heading(canvas,width,height,site,'Vista general: dirección, operaciones y áreas',published,1)
    center=width/2
    a=chart['direccion']; b=chart['operaciones']
    h=box(canvas,center-150,height-83,300,a['cargo'],a['nombre'],True)
    direction_bus=height-83-h-16
    canvas.setStrokeColor(LINE)
    connector(canvas, [(center,height-83-h), (center,height-190)])
    h=box(canvas,center-150,height-190,300,b['cargo'],b['nombre'],True)
    bus=height-190-h-28
    canvas.line(center,height-190-h,center,bus)
    positions=[32+i*224 for i in range(len(chart['areas']))]
    for leader,level in [('direccion',direction_bus),('operaciones',bus)]:
        targets=[x+104 for area,x in zip(chart['areas'],positions) if area.get('reporta_a','operaciones')==leader]
        if targets:
            canvas.line(min([center,*targets]),level,max([center,*targets]),level)
    for area,x in zip(chart['areas'],positions):
        origin=direction_bus if area.get('reporta_a','operaciones')=='direccion' else bus
        functional=area.get('tipo_relacion')=='funcional'
        connector(canvas, [(x+104,origin), (x+104,bus-30)], dashed=functional, arrow=not functional)
        box(canvas,x,bus-30,208,area['nombre'],area['responsable'][0]+'\n'+area['responsable'][1])
    canvas.showPage()
    page=1
    # Detalles con ramas laterales: cada integrante tiene su propio cuadro.
    # Se pagina por filas y se repite el responsable; nunca se corta un cuadro.
    for area in chart['areas']:
        nodes=[]
        def append(title,name,depth,parent,kind,path=None):
            index=len(nodes)
            nodes.append(dict(title=title,name=name,depth=depth,parent=parent,kind=kind,path=path))
            return index
        root=append(area['responsable'][0],area['responsable'][1],0,None,'manager')
        def team_rows(teams,parent,depth,prefix=()):
            for ti,team in enumerate(teams):
                path=[*prefix,ti]
                index=append(team[0],'',depth,parent,'team',path)
                for member in team[1]:
                    append(member,'',depth+1,index,'member')
                if len(team)>2:
                    team_rows(team[2],index,depth+1,path)
        team_rows(area['equipos'],root,1)
        width=max(842,380+max(n['depth'] for n in nodes)*40,
                  742+len(area.get('vinculo_operaciones',[]))*40)
        height=1191
        y=0
        placed={}
        for index,node in enumerate(nodes):
            _,h1=paragraph(node['title'],296,True)
            _,h2=paragraph(node['name'],296) if node['name'] else (None,0)
            size=max(52,h1+h2+28)
            if y-size<48:
                if y:
                    canvas.showPage()
                page+=1
                canvas.setPageSize((width,height))
                heading(canvas,width,height,site,area['nombre']+(' · continuación' if index else ''),published,page)
                y=height-83
                placed={}
                if not index:
                    leader=chart[area.get('reporta_a','operaciones')]
                    note,note_h=paragraph(('Vínculo funcional con ' if area.get('tipo_relacion')=='funcional' else 'Depende de ')+leader['cargo']+' · '+leader['nombre'],width-64,size=9)
                    note.drawOn(canvas,32,y-note_h)
                    y-=note_h+16
                if index:
                    continuation='Responsable: '+area['responsable'][1]
                    if node['parent'] is not None:
                        continuation+=' · Continúa bajo: '+nodes[node['parent']]['title']
                    note,note_h=paragraph(continuation,width-64,size=9)
                    note.drawOn(canvas,32,y-note_h)
                    y-=note_h+18
            x=40+node['depth']*40
            parent=placed.get(node['parent'])
            canvas.setStrokeColor(LINE)
            canvas.setLineWidth(1)
            if node['parent'] is not None:
                anchor=x-16
                if parent:
                    canvas.line(parent[0]+10,parent[1],anchor,parent[1])
                    canvas.line(anchor,parent[1],anchor,y-size/2)
                else:
                    canvas.setDash(3,3)
                    canvas.line(anchor,y+12,anchor,y-size/2)
                    canvas.setDash()
                connector(canvas, [(anchor,y-size/2), (x,y-size/2)])
            h=box(canvas,x,y,320,node['title'],node['name'],node['kind']=='manager')
            if node['path'] is not None and node['path']==area.get('vinculo_operaciones'):
                # Segunda dependencia del líder logístico en Salta, sin aplanar su rama.
                right=max(450,x+350)
                box(canvas,right,y,320,b['cargo'],b['nombre'])
                connector(canvas, [(right,y-h/2), (x+320,y-h/2)])
            placed[index]=(x,y-h)
            y-=h+18
        canvas.showPage()
    canvas.save()
    output.seek(0)
    return output
