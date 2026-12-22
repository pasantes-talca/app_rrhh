import { SearchableSelect } from './ui/searchable-select';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import { useState } from 'react';
import type { Organization } from '../api/rrhh';
import { Button } from './ui/button';

export function OrganizationReference({reference,site}:{reference:NonNullable<Organization['reference']>;site:string}) {
  const [page,setPage]=useState(0);
  const [zoom,setZoom]=useState('fit');
  const [failed,setFailed]=useState(false);
  const current=reference.pages[page];
  if(!current)return null;
  const changePage=(index:number)=>{setPage(index);setFailed(false);};
  return <section className="org-reference card no-hover" aria-label={`Documento original del organigrama de ${site}`}>
    <header className="org-reference-toolbar">
      <div><h2>Organigrama de {site}</h2><p>Vista fiel del PDF recibido · Se conservan todas sus secciones y conexiones.</p></div>
      <div className="org-reference-controls">
        <label>Página / sección<SearchableSelect aria-label="Página o sección del documento" value={page} onChange={event=>{changePage(Number(event.target.value));}}>{reference.pages.map((item,index)=><option key={item.url} value={index}>{index+1}. {item.title}</option>)}</SearchableSelect></label>
        <label>Vista<SearchableSelect aria-label="Ampliación del organigrama" value={zoom} onChange={event=>{setZoom(event.target.value);}}><option value="fit">Ajustar al ancho</option><option value="100">Tamaño original</option><option value="150">Ampliar 150%</option><option value="200">Ampliar 200%</option></SearchableSelect></label>
        <Button type="button" variant="outline" onClick={()=>{setZoom(zoom==='fit'?'100':'fit');}}><Maximize2 size={16}/>{zoom==='fit'?'Ampliar':'Ajustar'}</Button>
      </div>
    </header>
    <div className="org-reference-viewport" tabIndex={0} role="region" aria-label="Organigrama con desplazamiento interno">
      {failed?<p role="alert">No se pudo cargar esta página. Volvé a abrir la sección o consultá la vista de secciones y equipos.</p>:<img key={current.url} src={current.url} alt={`${site} · ${current.title} · Página ${String(page+1)} de ${String(reference.pages.length)}`} width={current.width} height={current.height} onError={()=>{setFailed(true);}} style={zoom==='fit'?{width:'100%'}:{width:current.width*Number(zoom)/100}}/>}
    </div>
    <footer><Button type="button" variant="outline" aria-label="Página anterior del organigrama" disabled={page===0} onClick={()=>{changePage(page-1);}}><ChevronLeft size={16}/></Button><span>Página {page+1} de {reference.pages.length} · {current.title}</span><Button type="button" variant="outline" aria-label="Página siguiente del organigrama" disabled={page===reference.pages.length-1} onClick={()=>{changePage(page+1);}}><ChevronRight size={16}/></Button></footer>
    <p className="org-reference-note">Documento de referencia: {reference.filename}. Las versiones que publique RRHH se consultan en «Secciones y equipos» y se exportan con «Descargar PDF»; no se sobrescribe el original recibido.</p>
  </section>;
}
