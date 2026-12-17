"""Organigramas versionados: formato legado compatible y ramas jerárquicas."""

LEGACY_ORGANIGRAMA = {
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
    limits = {'people':0,'teams':0}

    def clean_team(team,depth=1):
        if depth>8:
            raise ValueError('Se admiten hasta 8 niveles de ramificación por área.')
        if not isinstance(team,(list,tuple)) or len(team) not in (2,3) or not isinstance(team[1],list) or len(team[1])>300:
            raise ValueError('Revisá los integrantes del equipo (máximo 300).')
        limits['teams']+=1
        members=[_text(person,'Integrante') for person in team[1]]
        limits['people']+=len(members)
        if limits['people']>2000 or limits['teams']>400:
            raise ValueError('El organigrama admite hasta 2000 integrantes y 400 ramas.')
        result=[_text(team[0],'Equipo'),members]
        if len(team)==3:
            if not isinstance(team[2],list) or len(team[2])>40:
                raise ValueError('Cada rama admite hasta 40 subramas.')
            if team[2]:
                result.append([clean_team(child,depth+1) for child in team[2]])
        return result
    for area in areas:
        if not isinstance(area, dict):
            raise ValueError('Hay un área inválida.')
        responsible = area.get('responsable')
        if not isinstance(responsible, (list, tuple)) or len(responsible) != 2:
            raise ValueError('Completá el cargo y el nombre del responsable de cada área.')
        teams = area.get('equipos')
        if not isinstance(teams, list) or len(teams) > 40:
            raise ValueError('Cada área admite hasta 40 equipos.')
        clean_teams = [clean_team(team) for team in teams]
        cleaned = {
            'nombre': _text(area.get('nombre'), 'Área'),
            'responsable': [_text(responsible[0], 'Cargo'), _text(responsible[1], 'Responsable')],
            'color': area.get('color') if area.get('color') in COLORS else 'red',
            'icono': area.get('icono') if area.get('icono') in ICONS else 'bi-people', 'equipos': clean_teams,
        }
        if 'reporta_a' in area:
            if area['reporta_a'] not in ('direccion', 'operaciones'):
                raise ValueError('La dependencia debe ser Dirección u Operaciones.')
            cleaned['reporta_a'] = area['reporta_a']
        if 'tipo_relacion' in area:
            if area['tipo_relacion'] not in ('jerarquica', 'funcional'):
                raise ValueError('Revisá el tipo de dependencia del área.')
            cleaned['tipo_relacion'] = area['tipo_relacion']
        if 'vinculo_operaciones' in area:
            path = area['vinculo_operaciones']
            if not isinstance(path, list) or not 1 <= len(path) <= 8:
                raise ValueError('Revisá la rama vinculada con Operaciones.')
            siblings = clean_teams
            for index in path:
                if type(index) is not int or not 0 <= index < len(siblings):
                    raise ValueError('El vínculo con Operaciones debe apuntar a una rama existente.')
                node = siblings[index]
                siblings = node[2] if len(node) > 2 else []
            cleaned['vinculo_operaciones'] = path[:]
        chart['areas'].append(cleaned)
    return chart

def chart_pdf(chart, updated_at=None, site_label=None):
    from .diagram import chart_diagram_pdf
    return chart_diagram_pdf(chart,updated_at,site_label)


def separate_mendoza_areas(chart):
    """Corrige sólo la agrupación histórica conocida, sin pisar ediciones de RRHH."""
    from copy import deepcopy
    result=deepcopy(chart)
    if len(result['areas'])>37:
        return result
    original=validate_chart(LEGACY_ORGANIGRAMA)['areas'][-1]
    for index,area in enumerate(result['areas']):
        candidate=validate_chart({**result,'areas':[area]})['areas'][0]
        if candidate.get('reporta_a')=='operaciones':
            candidate.pop('reporta_a')
        if candidate.get('tipo_relacion')=='jerarquica':
            candidate.pop('tipo_relacion')
        # Las dependencias personalizadas siempre se conservan.
        if candidate != original:
            continue
        quality=deepcopy(area)
        quality['nombre']='Calidad y Jarabe'
        quality['equipos']=[['Operarios de Calidad y Jarabe',deepcopy(original['equipos'][1][1])]]
        replacements=[quality,
            {'nombre':'Higiene y Seguridad','icono':'bi-shield-check','color':'orange',
             'responsable':['Líder de H&S','Celeste Rosales'],'equipos':[],
             'reporta_a':'operaciones','tipo_relacion':'funcional'},
            {'nombre':'Sistemas','icono':'bi-tools','color':'violet',
             'responsable':['Líder de Sistemas','Daniel Rinaldi'],
             'equipos':[['Pasantes de Sistemas',deepcopy(original['equipos'][2][1])]]},
            {'nombre':'Legales','icono':'bi-people','color':'slate',
             'responsable':['Legales','No informado'],'equipos':[],
             'reporta_a':'direccion','tipo_relacion':'funcional'}]
        result['areas'][index:index+1]=replacements
        break
    return result


ORGANIGRAMA = separate_mendoza_areas(LEGACY_ORGANIGRAMA)
