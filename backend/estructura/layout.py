"""Geometría versionada: editar texto no vuelve a distribuir el organigrama."""
from copy import deepcopy
from heapq import heappop, heappush
import re
from math import isfinite


def entries(chart):
    yield 'direction', chart['direccion']['cargo'], [chart['direccion']['nombre']], None
    yield 'operations', chart['operaciones']['cargo'], [chart['operaciones']['nombre']], 'direction'
    def teams(items, prefix, parent):
        for index, team in enumerate(items):
            path=f'{prefix}-team-{index}'
            yield path, team[0], team[1], parent
            yield from teams(team[2] if len(team)>2 else [],path,path)
    for index, area in enumerate(chart['areas']):
        path=f'area-{index}'
        yield path, area['nombre']+' · '+area['responsable'][0], [area['responsable'][1]], 'direction' if area.get('reporta_a')=='direccion' else 'operations'
        yield from teams(area['equipos'],path,path)


def layout_ids(chart, supplied=None):
    paths=[item[0] for item in entries(chart)]
    existing=chart.get('layout_ids', {}) if supplied is None else supplied
    if not isinstance(existing,dict) or set(existing)-set(paths):
        raise ValueError('Identificadores de distribución inválidos.')
    result={path:existing.get(path,path) for path in paths}
    if any(not isinstance(key,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}',key) for key in result.values()) or len(set(result.values()))!=len(result):
        raise ValueError('Cada cuadro debe conservar un identificador único de distribución.')
    if result['direction']!='direction' or result['operations']!='operations':
        raise ValueError('No se pueden intercambiar los identificadores de dirección y operaciones.')
    return result


def source_bindings(chart):
    """Correspondencia explícita con los cuadros del Draw.io, no por nombres de personas."""
    from .services import ORGANIGRAMA
    if len(chart['areas'])!=len(ORGANIGRAMA['areas']) or sum(
        left['nombre']==right['nombre'] for left,right in zip(chart['areas'],ORGANIGRAMA['areas']))<8:
        return None
    b='b4K4k2bPxyqR2nurqcy7-';q='q83e9-orNUxtLjw2ndh3-';x='XembWuKgoIRv3rIyMO5g-'
    mapping={'direction':[b+'1'],'operations':[b+'2']}
    managers=[4,5,6,7,8,11,3,10,40,41,9,12]
    teams=[[[q+'8'],[q+'51'],[b+'18']],[[q+'2'],[q+'5',q+'6']],
           [[b+'19'],[b+'20'],[x+'23'],[x+'3']],
           [[b+'29',q+'13'],[q+'11',q+'12'],[q+'10',x+'1'],[q+'9']],
           [[b+'31'],[b+'32'],[b+'35'],[x+'13'],[x+'9']],[[x+'15']],
           [[q+'14'],[q+'24']],[[b+'43'],[x+'18'],[x+'21']],
           [['_968NHMjYxLz8yGFXFTT-1']],[],[[x+'5',x+'6']],[]]
    for index, manager in enumerate(managers):
        mapping[f'area-{index}']=[b+str(manager)]
        for ti,cards in enumerate(teams[index]):
            mapping[f'area-{index}-team-{ti}']=cards
    return mapping


def _edge(source, target, identifier, nodes):
    """Route only a new/changed dependency around the existing rectangles."""
    start = (source['x']+source['width']/2, source['y']+source['height'])
    end = (target['x']+target['width']/2, target['y'])
    first, last = (start[0], start[1]+8), (end[0], end[1]-8)
    obstacles = [(n['x']-8, n['y']-8, n['x']+n['width']+8, n['y']+n['height']+8) for n in nodes]
    xs = sorted({first[0], last[0], *(x for r in obstacles for x in (r[0], r[2]))})
    ys = sorted({first[1], last[1], *(y for r in obstacles for y in (r[1], r[3]))})
    origin, goal = (xs.index(first[0]), ys.index(first[1])), (xs.index(last[0]), ys.index(last[1]))

    def clear(a, b):
        x1, y1, x2, y2 = xs[a[0]], ys[a[1]], xs[b[0]], ys[b[1]]
        for left, top, right, bottom in obstacles:
            if x1 == x2:
                if left < x1 < right and max(y1, y2) > top and min(y1, y2) < bottom:
                    return False
            elif top < y1 < bottom and max(x1, x2) > left and min(x1, x2) < right:
                return False
        return True

    queue, distances, parents = [(0, 0, origin)], {origin: 0}, {}
    while queue:
        _, distance, point = heappop(queue)
        if distance != distances[point]:
            continue
        if point == goal:
            break
        x, y = point
        for neighbor in ((x-1, y), (x+1, y), (x, y-1), (x, y+1)):
            nx, ny = neighbor
            if not (0 <= nx < len(xs) and 0 <= ny < len(ys)) or not clear(point, neighbor):
                continue
            cost = distance+abs(xs[x]-xs[nx])+abs(ys[y]-ys[ny])
            if cost < distances.get(neighbor, float('inf')):
                distances[neighbor], parents[neighbor] = cost, point
                heappush(queue, (cost+abs(xs[nx]-last[0])+abs(ys[ny]-last[1]), cost, neighbor))
    if goal not in distances:
        raise ValueError('No hay espacio libre para conectar esa rama sin cruzar cuadros.')
    path, point = [], goal
    while True:
        path.append([xs[point[0]], ys[point[1]]])
        if point == origin:
            break
        point = parents[point]
    compact = []
    for point in [list(start), *reversed(path), list(end)]:
        if compact and point == compact[-1]:
            continue
        while len(compact) >= 2 and (compact[-2][0] == compact[-1][0] == point[0] or compact[-2][1] == compact[-1][1] == point[1]):
            compact.pop()
        compact.append(point)
    return {'id':identifier, 'source':source['id'], 'target':target['id'], 'dashed':False, 'arrow':True, 'points':compact}


def _seed(chart,site):
    from .references import mendoza_diagram
    ids=layout_ids(chart)
    mapping=source_bindings(chart) if site=='mendoza' else None
    if mapping:
        return {'diagram':deepcopy(mendoza_diagram()),'bindings':{ids[path]:cards for path,cards in mapping.items() if path in ids}}
    # Lay out a non-Draw.io tree once, with siblings and their own subtrees.
    # Later revisions reuse these rectangles instead of measuring changed text.
    nodes=[];edges=[];bindings={};trees={}
    def lines(text):
        used,count=0,1
        for word in text.split():
            width=sum(15 if c in 'MWmw@%' else 5 if c in "ilI.,:;!'|" else 11 if c.isupper() or c.isdigit() else 9 for c in word)
            if used and used+5+width>228:count,used=count+1,0
            total=used+(5 if used else 0)+width
            count+=max(0,(total+227)//228-1)
            used=((total-1)%228)+1 if total else 0
        return count
    for path,title,members,parent in entries(chart):
        node={'id':ids[path],'title':title,'members':list(members),'x':0,'y':0,'width':260,
              'height':max(96,36+lines(title)*20+sum(lines(n)*20+4 for n in members))}
        nodes.append(node);bindings[ids[path]]=[node['id']]
        trees[path]={'node':node,'children':[],'width':260}
        if '-team-' in path:trees[parent]['children'].append(trees[path])
    def measure(tree):
        for child in tree['children']:measure(child)
        tree['width']=max(260,sum(t['width'] for t in tree['children'])+max(0,len(tree['children'])-1)*44)
    areas=[trees[f'area-{i}'] for i in range(len(chart['areas']))]
    for tree in areas:measure(tree)
    content=sum(a['width'] for a in areas)+max(0,len(areas)-1)*88
    boundaries=[sum(a['width'] for a in areas[:i])+min(i,max(0,len(areas)-1))*88 for i in range(len(areas)+1)]
    split=min(range(len(boundaries)),key=lambda i:abs(boundaries[i]-content/2))
    width=max(900,128+content+324)
    direction,operations=trees['direction']['node'],trees['operations']['node']
    direction['x']=operations['x']=64+boundaries[split]+32 if areas else (width-260)/2
    direction['y'],operations['y']=32,32+direction['height']+80
    top,left=operations['y']+operations['height']+112,64
    def connect(source,target,dashed=False,bus=None):
        start=[source['x']+130,source['y']+source['height']];end=[target['x']+130,target['y']]
        level=bus if bus is not None else (start[1]+end[1])/2
        edges.append({'id':source['id']+':'+target['id'],'source':source['id'],'target':target['id'],
                      'points':[start,[start[0],level],[end[0],level],end],'dashed':dashed,'arrow':not dashed})
    connect(direction,operations)
    for index,tree in enumerate(areas):
        if index==split:left+=324
        heights=[]
        def heights_at(current,depth):
            if len(heights)<=depth:heights.append(0)
            heights[depth]=max(heights[depth],current['node']['height'])
            for child in current['children']:heights_at(child,depth+1)
        heights_at(tree,0)
        rows=[top]
        for height in heights:rows.append(rows[-1]+height+80)
        def place(current,x,depth):
            node=current['node'];node['x'],node['y']=x+(current['width']-260)/2,rows[depth]
            total=sum(c['width'] for c in current['children'])+max(0,len(current['children'])-1)*44
            child_x=x+(current['width']-total)/2
            for child in current['children']:
                place(child,child_x,depth+1);connect(node,child['node'],bus=child['node']['y']-40)
                child_x+=child['width']+44
        place(tree,left,0)
        area=chart['areas'][index];source=direction if area.get('reporta_a')=='direccion' else operations
        dashed=area.get('tipo_relacion')=='funcional'
        connect(source,tree['node'],dashed,source['y']+source['height']+(28 if dashed else 52))
        link=area.get('vinculo_operaciones')
        if link:
            target=trees[f'area-{index}'+''.join(f'-team-{i}' for i in link)]['node']
            start,end,rail=[operations['x']+130,operations['y']+operations['height']],[target['x']+130,target['y']],left-28
            edges.append({'id':'operations:'+target['id']+':additional','source':operations['id'],'target':target['id'],
                          'points':[start,[start[0],top-88],[rail,top-88],[rail,end[1]-20],[end[0],end[1]-20],end],'dashed':False,'arrow':True})
        left+=tree['width']+88
    return {'diagram':{'source':'Versión actual del organigrama','sha256':'','focus_id':ids['direction'],
            'width':width,'height':max(650,max(n['y']+n['height']+50 for n in nodes)),
            'nodes':nodes,'edges':edges},'bindings':bindings}


def saved_layout(chart,site):
    if isinstance(chart.get('saved_layout'),dict):
        return deepcopy(chart['saved_layout'])
    # Seed the actual source first; historical extra branches are then appended,
    # rather than accidentally binding a new team to an unrelated source card.
    if site=='mendoza' and source_bindings(chart):
        from .services import ORGANIGRAMA
        return update_layout(ORGANIGRAMA,chart,site,previous_layout=_seed(ORGANIGRAMA,site))
    return _seed(chart,site)


def update_layout(previous,current,site,previous_layout=None):
    layout=deepcopy(previous_layout) if previous_layout is not None else saved_layout(previous,site)
    diagram=layout['diagram'];bindings=layout['bindings']
    previous_ids=layout_ids(previous);current_ids=layout_ids(current)
    old={previous_ids[path]:(title,members,previous_ids.get(parent)) for path,title,members,parent in entries(previous)}
    new={current_ids[path]:(title,members,current_ids.get(parent)) for path,title,members,parent in entries(current)}
    by_id={node['id']:node for node in diagram['nodes']}
    # Removed cards only; the remaining cards never change coordinates.
    removed={card for key,cards in bindings.items() if key not in new for card in cards}
    diagram['nodes']=[node for node in diagram['nodes'] if node['id'] not in removed]
    diagram['edges']=[edge for edge in diagram['edges'] if edge['source'] not in removed and edge['target'] not in removed]
    bindings={key:cards for key,cards in bindings.items() if key in new}
    changed=[]
    for key,(title,members,parent) in new.items():
        cards=[by_id[card] for card in bindings.get(key,[]) if card in by_id]
        before=old.get(key)
        if cards:
            if before and parent!=before[2]:changed.append((key,parent))
            if before and (title,members)==before[:2]:
                continue
            # Some source teams have a leader card plus members, or one card per
            # member. Preserve those source slots, not a flattened replacement.
            split_manager=len(cards)>1 and ' · ' in title
            if split_manager:
                if before is None or title!=before[0]:
                    role,name=title.split(' · ',1)
                    cards[0]['title']=role;cards[0]['members']=[name]
                if before is None or members!=before[1]:cards[1]['members']=list(members)
            elif len(cards)>1:
                for index,card in enumerate(cards):
                    if before is None or title!=before[0]:card['title']=title
                    card['members']=list(members[index:index+1] if index<len(cards)-1 else members[index:])
            else:
                if before is None or title!=before[0]:
                    if ' · ' in title and not members:
                        cards[0]['title'],name=title.split(' · ',1);cards[0]['members']=[name]
                    else:
                        cards[0]['title']=title
                if before is None or members!=before[1]:cards[0]['members']=list(members)
            continue
        # New content is placed beyond the occupied diagram, not inserted into
        # the middle of an existing branch. Existing geometry stays untouched.
        parent_cards=bindings.get(parent,[])
        source=by_id.get(parent_cards[0]) if parent_cards else None
        right=max((node['x']+node['width'] for node in diagram['nodes']),default=0)+80
        top=(source['y']+source['height']+100) if source else 400
        node={'id':'layout-node-'+key,'title':title,'members':list(members),'x':right,'y':top,'width':260,
              'height':max(110,80+len(members)*30)}
        diagram['nodes'].append(node);by_id[node['id']]=node;bindings[key]=[node['id']]
        changed.append((key,parent))
    # Explicit changes to a dependency affect its incoming connector only.
    for key,parent in changed:
        if not parent or parent not in bindings:continue
        target,source=by_id[bindings[key][0]],by_id[bindings[parent][0]]
        diagram['edges']=[edge for edge in diagram['edges'] if edge['target']!=target['id']]
        diagram['edges'].append(_edge(source,target,'layout-link-'+key,diagram['nodes']))
    old_areas={previous_ids[f'area-{i}']:area for i,area in enumerate(previous['areas'])}
    for index,area in enumerate(current['areas']):
        key=current_ids[f'area-{index}'];before=old_areas.get(key)
        if before is None or area.get('tipo_relacion','jerarquica')!=before.get('tipo_relacion','jerarquica'):
            for edge in diagram['edges']:
                if edge['target']==bindings[key][0]:
                    edge['dashed']=area.get('tipo_relacion')=='funcional';edge['arrow']=not edge['dashed']
    def extra_links(chart,ids):
        return {ids[f'area-{i}']:ids[f'area-{i}'+''.join(f'-team-{part}' for part in area['vinculo_operaciones'])]
                for i,area in enumerate(chart['areas']) if area.get('vinculo_operaciones')}
    old_links,new_links=extra_links(previous,previous_ids),extra_links(current,current_ids)
    operations=by_id[bindings['operations'][0]]
    old_bindings=layout['bindings']
    for area in old_links.keys()|new_links.keys():
        old_target,new_target=old_links.get(area),new_links.get(area)
        if old_target==new_target:continue
        # An explicit extra-link change does not redraw the primary tree.
        old_cards=old_bindings.get(old_target,[])
        diagram['edges']=[edge for edge in diagram['edges'] if not (
            edge['source']==operations['id'] and edge['target'] in old_cards)]
        if new_target in bindings:
            target=by_id[bindings[new_target][0]]
            diagram['edges'].append(_edge(operations,target,'layout-additional-'+area+'-'+new_target,diagram['nodes']))
    diagram['width']=max(diagram['width'],max(node['x']+node['width']+45 for node in diagram['nodes']))
    diagram['height']=max(diagram['height'],max(node['y']+node['height']+45 for node in diagram['nodes']))
    return {'diagram':diagram,'bindings':bindings}


def apply_rectangles(layout, overrides):
    """Sólo posiciones/tamaños de cuadros conocidos; nunca líneas o identidades libres."""
    if not isinstance(overrides, dict) or len(overrides) > 600:
        raise ValueError('La distribución de cuadros no es válida.')
    result = deepcopy(layout)
    diagram = result['diagram']
    nodes = {node['id']: node for node in diagram['nodes']}
    moved = set()
    for key, rectangle in overrides.items():
        if key not in nodes or not isinstance(rectangle, dict) or set(rectangle) != {'x', 'y', 'width', 'height'}:
            raise ValueError('Sólo se pueden mover o redimensionar cuadros del organigrama actual.')
        for field, value in rectangle.items():
            low, high = (0, 100000) if field in ('x', 'y') else (40, 10000) if field == 'width' else (32, 20000)
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value) or not low <= value <= high:
                raise ValueError('La posición o el tamaño del cuadro está fuera del rango permitido.')
        if any(nodes[key][field] != value for field, value in rectangle.items()):
            nodes[key].update(rectangle)
            moved.add(key)
    for index, edge in enumerate(diagram['edges']):
        if edge['source'] not in moved and edge['target'] not in moved:
            continue
        if edge['source'] in nodes and edge['target'] in nodes:
            routed = _edge(nodes[edge['source']], nodes[edge['target']], edge['id'], diagram['nodes'])
            routed.update(dashed=edge['dashed'], arrow=edge['arrow'])
            diagram['edges'][index] = routed
    diagram['width'] = max(diagram['width'], *(node['x']+node['width']+45 for node in diagram['nodes']))
    diagram['height'] = max(diagram['height'], *(node['y']+node['height']+45 for node in diagram['nodes']))
    return result
