import { Maximize2, Minimize2, Move, RotateCcw, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Organization } from '../api/rrhh';
import { normalizeDiagramText, organizationDiagram, type DiagramNode } from '../lib/organization-diagram';
import { Button } from './ui/button';

function DiagramCard({node,fixed,root,match}:{node:DiagramNode;fixed:boolean;root:boolean;match:boolean}) {
  const content=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const element=content.current;
    if(!fixed||!element?.clientWidth)return;
    let size=14;
    element.style.fontSize=`${String(size)}px`;
    // Fit edited captions inside the saved rectangle, not by moving its lines.
    while(size>2&&element.scrollHeight>node.height-24){
      size-=.5;
      element.style.fontSize=`${String(size)}px`;
    }
  },[node,fixed]);
  return <article data-diagram-node={node.id} className={`org-scheme-node${root?' org-scheme-root':''}${match?' org-scheme-match':''}`} style={{left:node.x,top:node.y,width:node.width,minHeight:node.height,height:fixed?node.height:undefined}}><div ref={content} className="org-scheme-node-content">{node.title&&<strong>{node.title}</strong>}{node.members.map((name,index)=><span key={index}>{name}</span>)}</div></article>;
}

export function OrganizationDiagram({data, layout='source', onLayoutChange}: {data: Organization; layout?:'source'|'published'; onLayoutChange?:(layout:'source'|'published')=>void}) {
  const diagram = useMemo(() => data.layout_diagram??(layout==='source'&&data.reference_diagram ? data.reference_diagram : organizationDiagram(data)), [data,layout]);
  const sourceLayout = !data.layout_diagram&&layout==='source'&&Boolean(data.reference_diagram);
  const originalGeometry = sourceLayout||Boolean(data.diagram)||Boolean(data.layout_diagram);
  const overview = sourceLayout||Boolean(data.layout_diagram?.sha256);
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{id: number; x: number; y: number; left: number; top: number} | null>(null);
  const marker = useId().replace(/:/g, '');
  const matches = useMemo(() => query.trim() ? diagram.nodes.filter(node => normalizeDiagramText([node.title, ...node.members].join(' ')).includes(normalizeDiagramText(query.trim()))) : [], [diagram, query]);
  const focus = (node: DiagramNode | undefined, scale = zoom) => {
    const element = viewport.current;
    if (!element || !node) return;
    element.scrollLeft = (node.x + node.width / 2) * scale - element.clientWidth / 2;
    element.scrollTop = Math.max(0, node.y * scale - 80);
  };
  useEffect(() => {
    const element = viewport.current;
    const node = diagram.nodes.find(item => item.id === diagram.focus_id);
    if (!element || !node) return;
    const initialScale = overview ? Math.max(.025,Math.min(1, (element.clientWidth-32)/diagram.width, (element.clientHeight-32)/diagram.height)) : 1;
    const initial = requestAnimationFrame(() => {
      setZoom(initialScale);
      element.scrollLeft = (node.x + node.width / 2)*initialScale - element.clientWidth / 2;
      element.scrollTop = 0;
    });
    let previousWidth = element.clientWidth;
    if (typeof ResizeObserver === 'undefined') return () => {cancelAnimationFrame(initial);};
    const observer = new ResizeObserver(() => {
      const width = element.clientWidth;
      if (width !== previousWidth) element.scrollLeft += (previousWidth - width) / 2;
      previousWidth = width;
    });
    observer.observe(element);
    return () => { cancelAnimationFrame(initial); observer.disconnect(); };
  }, [diagram,overview]);
  useEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setExpanded(false); };
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('keydown', escape); };
  }, [expanded]);
  const changeZoom = (value: number) => {
    const next = Math.min(2, Math.max(.025, value));
    const element = viewport.current;
    const left = element ? (element.scrollLeft + element.clientWidth / 2) / zoom : 0;
    const top = element ? (element.scrollTop + element.clientHeight / 2) / zoom : 0;
    setZoom(next);
    requestAnimationFrame(() => { if (element) { element.scrollLeft = left * next - element.clientWidth / 2; element.scrollTop = top * next - element.clientHeight / 2; } });
  };
  return <section className={`org-scheme card no-hover${expanded ? ' org-scheme-expanded' : ''}`} aria-label={`Esquema jerárquico de ${data.site_label}`}>
    <header className="org-scheme-toolbar">
      <div><h2>Organigrama de {data.site_label}</h2><p>{sourceLayout?'Distribución original del Draw.io · ':''}Arrastrá el esquema o usá las barras para recorrerlo.</p></div>
      <div className="org-scheme-actions">
        <Button type="button" variant="outline" aria-label="Alejar organigrama" disabled={zoom <= .025} onClick={() => { changeZoom(zoom - .25); }}><ZoomOut size={17}/></Button>
        <output aria-label="Nivel de zoom">{Math.round(zoom * 100)}%</output>
        <Button type="button" variant="outline" aria-label="Acercar organigrama" disabled={zoom >= 2} onClick={() => { changeZoom(zoom + .25); }}><ZoomIn size={17}/></Button>
        <Button type="button" variant="outline" onClick={() => { if (viewport.current) changeZoom((viewport.current.clientWidth - 32) / diagram.width); }}>Ver completo</Button>
        <Button type="button" variant="outline" onClick={() => { setZoom(1); requestAnimationFrame(() => { focus(diagram.nodes.find(node => node.id === diagram.focus_id), 1); }); }}><RotateCcw size={15}/>Inicio del esquema</Button>
        <Button type="button" variant="outline" aria-pressed={expanded} onClick={() => { setExpanded(!expanded); }}>{expanded ? <Minimize2 size={16}/> : <Maximize2 size={16}/>} {expanded ? 'Reducir ventana' : 'Ampliar ventana'}</Button>
      </div>
    </header>
    {!data.layout_diagram&&data.reference_diagram&&onLayoutChange&&<div className="org-scheme-layout">
      <div role="group" aria-label="Distribución del organigrama">
        <Button type="button" variant={sourceLayout?'default':'outline'} aria-pressed={sourceLayout} onClick={()=>{onLayoutChange('source');}}>Según el Draw.io</Button>
        <Button type="button" variant={!sourceLayout?'default':'outline'} aria-pressed={!sourceLayout} onClick={()=>{onLayoutChange('published');}}>Versión publicada por RRHH</Button>
      </div>
      <p>{sourceLayout?'Se respetan los cuadros, nombres y conexiones del archivo recibido.':'Se muestran las áreas, personas y dependencias de la versión publicada por RRHH.'}{sourceLayout&&!data.diagram?' Hay cambios publicados por RRHH; podés consultarlos con el botón de al lado.':''}</p>
    </div>}
    <div className="org-scheme-search"><Search size={17}/><label className="sr-only" htmlFor={`${marker}-search`}>Buscar en el esquema</label><input id={`${marker}-search`} type="search" value={query} placeholder="Buscar persona o cargo sin ocultar su jerarquía" onChange={event => { const value = event.target.value; setQuery(value); if(value.trim()) focus(diagram.nodes.find(node => normalizeDiagramText([node.title,...node.members].join(' ')).includes(normalizeDiagramText(value.trim())))); }}/>{query.trim() && <span role="status" aria-label="Resultados de búsqueda">{matches.length} {matches.length===1?'coincidencia':'coincidencias'}</span>}</div>
    <div ref={viewport} className="org-scheme-viewport" role="region" aria-label="Esquema con desplazamiento horizontal y vertical" tabIndex={0}
      onPointerDown={event => { if (event.pointerType !== 'mouse' || event.button !== 0) return; const element = event.currentTarget; drag.current = {id:event.pointerId,x:event.clientX,y:event.clientY,left:element.scrollLeft,top:element.scrollTop};element.setPointerCapture(event.pointerId);element.classList.add('is-dragging'); }}
      onPointerMove={event => { const start=drag.current;if(!start || start.id!==event.pointerId)return;event.currentTarget.scrollLeft=start.left-(event.clientX-start.x);event.currentTarget.scrollTop=start.top-(event.clientY-start.y); }}
      onPointerUp={event => { drag.current=null;event.currentTarget.classList.remove('is-dragging');if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId); }}
      onPointerCancel={event => {drag.current=null;event.currentTarget.classList.remove('is-dragging');}}
      onLostPointerCapture={event => {drag.current=null;event.currentTarget.classList.remove('is-dragging');}}>
      <div className="org-scheme-space" style={{width:diagram.width*zoom,height:diagram.height*zoom}}>
        <div className={`org-scheme-stage${originalGeometry?' org-scheme-stage-source':''}`} style={{width:diagram.width,height:diagram.height,transform:`scale(${String(zoom)})`}}>
          <svg className="org-scheme-lines" width={diagram.width} height={diagram.height} aria-hidden="true">
            <defs><marker id={marker} markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="7" refX="9" refY="3.5" orient="auto" viewBox="0 0 9 7"><path d="M 0 0 L 9 3.5 L 0 7 L 2 3.5 Z" fill="currentColor"/></marker></defs>
            {diagram.edges.map(edge => <polyline key={edge.id} className={`org-scheme-edge${edge.dashed?' org-scheme-edge-functional':''}`} data-source={edge.source??undefined} data-target={edge.target??undefined} points={edge.points.map(pair=>pair.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="butt" strokeDasharray={edge.dashed?'3 6':undefined} markerEnd={edge.arrow?`url(#${marker})`:undefined}/>)}
          </svg>
          {diagram.nodes.map(node => <DiagramCard key={node.id} node={node} fixed={originalGeometry} root={node.id===diagram.focus_id} match={matches.includes(node)}/>)}
        </div>
      </div>
    </div>
    <footer><span><Move size={14}/>Mouse: arrastrar · Celular: deslizar · Teclado: flechas al enfocar el esquema.</span><span>Línea continua con flecha: dependencia · Línea roja discontinua: vínculo funcional.</span></footer>
    <p className="org-scheme-source">{data.layout_diagram?'Versión publicada por RRHH. La ubicación de los cuadros y el recorrido de las líneas se conservan al editar los datos.':originalGeometry ? `Distribución y conexiones del archivo ${diagram.source}.` : 'Esquema de la versión actual: conserva las ramas, dependencias y vínculos adicionales publicados por RRHH.'}</p>
  </section>;
}
