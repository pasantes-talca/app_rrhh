import {useMutation,useQuery} from '@tanstack/react-query';
import {ChevronLeft,ChevronRight,Download,LoaderCircle,X} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {downloadRosterExcel,getRosterExportOptions,type RosterExportScope} from '../../api/employees-export';
import {listEmployees} from '../../api/rrhh';
import {useDebouncedValue} from '../../hooks/use-debounced-value';
import {Button} from '../ui/button';
import './roster-export.css';

export function RosterExport({scope,onClose}:{scope:RosterExportScope;onClose:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [mode,setMode]=useState<'filtered'|'selected'>('filtered');
  const [fields,setFields]=useState<string[]|null>(null);
  const [selected,setSelected]=useState<Record<number,string>>({});
  const [query,setQuery]=useState(scope.query),[page,setPage]=useState(1);
  const search=useDebouncedValue(query);
  const options=useQuery({queryKey:['roster-export-options'],queryFn:getRosterExportOptions});
  const people=useQuery({queryKey:['roster-export-people',scope,mode==='filtered'?scope.query:search,page,mode],queryFn:()=>listEmployees(mode==='filtered'?scope.query:search,page,scope.state,scope.filters),placeholderData:previous=>previous});
  const selectedFields=fields??options.data?.defaults??[];
  const ids=Object.keys(selected).map(Number);
  const download=useMutation({mutationFn:()=>downloadRosterExcel(scope,{selection:mode,fields:selectedFields,...(mode==='selected'?{employee_ids:ids}:{})})});
  const pending=people.isFetching||(mode==='selected'&&search!==query);
  const total=people.data?.total??0;
  const count=mode==='selected'?ids.length:total;
  const groups=[...new Set(options.data?.fields.map(field=>field.group)??[])];
  useEffect(()=>{
    const element=dialog.current;
    const previous=document.activeElement;
    const overflow=document.body.style.overflow;
    element?.showModal();document.body.style.overflow='hidden';
    return()=>{element?.close();document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});};
  },[]);
  const togglePerson=(id:number,name:string,checked:boolean)=>{setSelected(previous=>checked?{...previous,[id]:name}:Object.fromEntries(Object.entries(previous).filter(([key])=>Number(key)!==id)));download.reset();};
  const toggleField=(key:string,checked:boolean)=>{setFields(checked?[...selectedFields,key]:selectedFields.filter(value=>value!==key));download.reset();};
  return <dialog ref={dialog} className="roster-export" aria-labelledby="roster-export-title" aria-describedby="roster-export-description" onCancel={event=>{event.preventDefault();if(!download.isPending)onClose();}}>
    <header className="roster-export-header"><div><h2 id="roster-export-title">Descargar nómina en Excel</h2><p id="roster-export-description">Elegí los empleados y los campos que querés incluir.</p></div><button type="button" aria-label="Cerrar descarga de nómina" disabled={download.isPending} onClick={onClose}><X size={20}/></button></header>
    <div className="roster-export-body"><p className="roster-export-notice">Se respetan las empresas, plazas y el estado elegidos en Nómina. La descarga no modifica las fichas.</p>
      <fieldset disabled={download.isPending} className="roster-export-people"><legend>1. Qué empleados descargar</legend>
        <label className="roster-export-choice"><input type="radio" name="export-employees" checked={mode==='filtered'} onChange={()=>{setMode('filtered');setPage(1);download.reset();}}/><span>Todos los empleados filtrados{mode==='filtered'&&!pending&&` (${String(total)})`}<small>Incluye todas las páginas y respeta la búsqueda de Nómina.</small></span></label>
        <label className="roster-export-choice"><input type="radio" name="export-employees" checked={mode==='selected'} onChange={()=>{setMode('selected');setPage(1);download.reset();}}/><span>Elegir empleados<small>Marcá personas puntuales; la selección se conserva al buscar y cambiar de página.</small></span></label>
        {mode==='selected'&&<div className="roster-export-picker"><label>Buscar empleados para descargar<input type="search" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}} placeholder="Nombre, legajo o DNI"/></label>
          <div className="roster-export-tools"><span aria-live="polite">{ids.length} seleccionados</span><button type="button" disabled={pending||!people.data?.items.length} onClick={()=>{setSelected(previous=>({...previous,...Object.fromEntries(people.data?.items.map(person=>[person.id,person.display_name])??[])}));download.reset();}}>Seleccionar esta página</button><button type="button" disabled={!ids.length} onClick={()=>{setSelected({});download.reset();}}>Quitar selección</button></div>
          {pending?<p role="status">Buscando empleados…</p>:<div className="roster-export-checklist" role="group" aria-label="Empleados disponibles">{people.data?.items.map(person=><label key={person.id}><input type="checkbox" checked={Object.hasOwn(selected,person.id)} onChange={event=>{togglePerson(person.id,person.display_name,event.target.checked);}}/><span>{person.display_name}<small>Legajo {person.employee_number??'sin informar'} · {person.company??'Sin empresa'} · {person.plaza??'Sin plaza'}</small></span></label>)}{!total&&!people.isError&&<p>No hay empleados que coincidan.</p>}</div>}
          <div className="roster-export-pagination"><Button variant="outline" aria-label="Página anterior de selección" disabled={page<=1||pending} onClick={()=>{setPage(page-1);}}><ChevronLeft size={16}/></Button><span>Página {people.data?.page??page} de {Math.max(1,Math.ceil(total/(people.data?.page_size??25)))}</span><Button variant="outline" aria-label="Página siguiente de selección" disabled={page>=Math.ceil(total/(people.data?.page_size??25))||pending} onClick={()=>{setPage(page+1);}}><ChevronRight size={16}/></Button></div>
          {ids.length>0&&<details><summary>Ver empleados seleccionados ({ids.length})</summary><ul>{Object.entries(selected).map(([id,name])=><li key={id}>{name}<button type="button" aria-label={`Quitar a ${name}`} onClick={()=>{togglePerson(Number(id),name,false);}}>Quitar</button></li>)}</ul></details>}
        </div>}
      </fieldset>
      {people.isError&&<p role="alert">{people.error.message}</p>}
      <fieldset disabled={download.isPending} className="roster-export-fields"><legend>2. Qué campos incluir</legend><p>Una columna por campo. Los datos personales, de salud y bancarios solo se incluyen si los marcás.</p>
        {options.isPending&&<p role="status">Cargando campos…</p>}
        {options.isError&&<p role="alert">{options.error.message}<Button variant="outline" onClick={()=>{void options.refetch();}}>Reintentar</Button></p>}
        {options.data&&<><div className="roster-export-tools"><span>{selectedFields.length} campos</span><button type="button" onClick={()=>{setFields(options.data.defaults);download.reset();}}>Solo campos básicos</button><button type="button" onClick={()=>{setFields([]);download.reset();}}>Desmarcar todos</button></div>{groups.map(group=><fieldset key={group}><legend>{group}</legend><div className="roster-export-field-grid">{options.data.fields.filter(field=>field.group===group).map(field=><label key={field.key}><input type="checkbox" checked={selectedFields.includes(field.key)} onChange={event=>{toggleField(field.key,event.target.checked);}}/>{field.label}</label>)}</div></fieldset>)}</>}
      </fieldset>
    </div>
    <footer className="roster-export-footer"><div aria-live="polite">{count} empleados · {selectedFields.length} campos{download.isSuccess&&<p role="status">Excel descargado.</p>}{download.isError&&<p role="alert">{download.error.message}</p>}</div><div><Button variant="outline" disabled={download.isPending} onClick={onClose}>Cerrar</Button><Button disabled={download.isPending||options.isError||!selectedFields.length||!count||people.isError||pending} onClick={()=>{download.mutate();}}>{download.isPending?<LoaderCircle size={16} className="roster-spinner"/>:<Download size={16}/>}Descargar Excel</Button></div></footer>
  </dialog>;
}
