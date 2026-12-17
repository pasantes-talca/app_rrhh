import { Maximize2, Minimize2, Move, RotateCcw, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Organization } from '../api/rrhh';
import { normalizeDiagramText, organizationDiagram, type DiagramNode } from '../lib/organization-diagram';
import { Button } from './ui/button';

export function OrganizationDiagram({data}: {data: Organization}) {
  const diagram = useMemo(() => organizationDiagram(data), [data]);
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
    element.scrollLeft = node.x + node.width / 2 - element.clientWidth / 2;
    let previousWidth = element.clientWidth;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const width = element.clientWidth;
      if (width !== previousWidth) element.scrollLeft += (previousWidth - width) / 2;
      previousWidth = width;
    });
    observer.observe(element);
    return () => { observer.disconnect(); };
  }, [diagram]);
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
      <div><h2>Organigrama de {data.site_label}</h2><p>Cuadros y conexiones · Arrastrá el esquema o usá las barras para recorrerlo.</p></div>
      <div className="org-scheme-actions">
        <Button type="button" variant="outline" aria-label="Alejar organigrama" disabled={zoom <= .025} onClick={() => { changeZoom(zoom - .25); }}><ZoomOut size={17}/></Button>
        <output aria-label="Nivel de zoom">{Math.round(zoom * 100)}%</output>
        <Button type="button" variant="outline" aria-label="Acercar organigrama" disabled={zoom >= 2} onClick={() => { changeZoom(zoom + .25); }}><ZoomIn size={17}/></Button>
        <Button type="button" variant="outline" onClick={() => { if (viewport.current) changeZoom((viewport.current.clientWidth - 32) / diagram.width); }}>Ver completo</Button>
        <Button type="button" variant="outline" onClick={() => { setZoom(1); requestAnimationFrame(() => { focus(diagram.nodes.find(node => node.id === diagram.focus_id), 1); }); }}><RotateCcw size={15}/>Inicio del esquema</Button>
        <Button type="button" variant="outline" aria-pressed={expanded} onClick={() => { setExpanded(!expanded); }}>{expanded ? <Minimize2 size={16}/> : <Maximize2 size={16}/>} {expanded ? 'Reducir ventana' : 'Ampliar ventana'}</Button>
      </div>
    </header>
    <div className="org-scheme-search"><Search size={17}/><label className="sr-only" htmlFor={`${marker}-search`}>Buscar en el esquema</label><input id={`${marker}-search`} type="search" value={query} placeholder="Buscar persona o cargo sin ocultar su jerarquía" onChange={event => { const value = event.target.value; setQuery(value); if(value.trim()) focus(diagram.nodes.find(node => normalizeDiagramText([node.title,...node.members].join(' ')).includes(normalizeDiagramText(value.trim())))); }}/>{query.trim() && <span role="status" aria-label="Resultados de búsqueda">{matches.length} {matches.length===1?'coincidencia':'coincidencias'}</span>}</div>
    <div ref={viewport} className="org-scheme-viewport" role="region" aria-label="Esquema con desplazamiento horizontal y vertical" tabIndex={0}
      onPointerDown={event => { if (event.pointerType !== 'mouse' || event.button !== 0) return; const element = event.currentTarget; drag.current = {id:event.pointerId,x:event.clientX,y:event.clientY,left:element.scrollLeft,top:element.scrollTop};element.setPointerCapture(event.pointerId);element.classList.add('is-dragging'); }}
      onPointerMove={event => { const start=drag.current;if(!start || start.id!==event.pointerId)return;event.currentTarget.scrollLeft=start.left-(event.clientX-start.x);event.currentTarget.scrollTop=start.top-(event.clientY-start.y); }}
      onPointerUp={event => { drag.current=null;event.currentTarget.classList.remove('is-dragging');if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId); }}
      onPointerCancel={event => {drag.current=null;event.currentTarget.classList.remove('is-dragging');}}
      onLostPointerCapture={event => {drag.current=null;event.currentTarget.classList.remove('is-dragging');}}>
      <div className="org-scheme-space" style={{width:diagram.width*zoom,height:diagram.height*zoom}}>
        <div className="org-scheme-stage" style={{width:diagram.width,height:diagram.height,transform:`scale(${String(zoom)})`}}>
          <svg className="org-scheme-lines" width={diagram.width} height={diagram.height} aria-hidden="true"><defs><marker id={marker} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M 0 0 L 8 4 L 0 8 z" fill="currentColor"/></marker></defs>{diagram.edges.map(edge => <polyline key={edge.id} data-source={edge.source??undefined} data-target={edge.target??undefined} points={edge.points.map(pair=>pair.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray={edge.dashed?'6 5':undefined} markerEnd={edge.arrow?`url(#${marker})`:undefined}/>)}</svg>
          {diagram.nodes.map(node => <article key={node.id} data-diagram-node={node.id} className={`org-scheme-node${node.id===diagram.focus_id?' org-scheme-root':''}${matches.includes(node)?' org-scheme-match':''}`} style={{left:node.x,top:node.y,width:node.width,minHeight:node.height}}><strong>{node.title}</strong>{node.members.map((name,index)=><span key={index}>{name}</span>)}</article>)}
        </div>
      </div>
    </div>
    <footer><span><Move size={14}/>Mouse: arrastrar · Celular: deslizar · Teclado: flechas al enfocar el esquema.</span><span>Línea continua: dependencia · Línea punteada: vínculo funcional.</span></footer>
    <p className="org-scheme-source">{data.diagram ? `Distribución y conexiones del archivo ${diagram.source}.` : 'Esquema de la versión actual: conserva las ramas, dependencias y vínculos adicionales publicados por RRHH.'}</p>
  </section>;
}
