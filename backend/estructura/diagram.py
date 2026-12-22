"""PDF vectorial: panorama y ramas por área, con cuadros y conectores reales."""
from io import BytesIO
from math import hypot
from xml.sax.saxutils import escape
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph

RED=colors.HexColor('#d71920')
INK=colors.HexColor('#272125')
LINE=colors.HexColor('#a69a9d')
PAPER=colors.HexColor('#fff8f6')
CONNECTOR=colors.HexColor('#70686d')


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
    """Una lámina vectorial con la geometría y textos de la vista publicada."""
    output=BytesIO()
    height=diagram['height']
    canvas=Canvas(output,pagesize=(diagram['width'],height),pageCompression=1)
    canvas.setTitle('Organigrama TALCA '+site+' · '+diagram['source'])
    for edge in diagram['edges']:
        connector(canvas, [(x, height-y) for x,y in edge['points']],
                  dashed=edge['dashed'], arrow=edge['arrow'])
    for node in diagram['nodes']:
        x,y,w,h=node['x'],height-node['y']-node['height'],node['width'],node['height']
        canvas.setStrokeColor(RED if node['id']==diagram['focus_id'] else LINE)
        canvas.setFillColor(PAPER)
        canvas.roundRect(x,y,w,h,12,fill=1,stroke=1)
        size=14
        while True:
            title,title_h=paragraph(node['title'],w-28,True,size)
            body,body_h=paragraph('\n'.join(node['members']),w-28,size=size) if node['members'] else (None,0)
            if title_h+body_h+8<=h-16 or size<=2:
                break
            size-=.5
        top=y+(h+title_h+body_h+8)/2
        title.drawOn(canvas,x+14,top-title_h)
        if body:
            body.drawOn(canvas,x+14,top-title_h-8-body_h)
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
