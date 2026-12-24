import { useState } from 'react';
import type { NewsInput, NewsRecipient } from '../../api/rrhh';
import { matchesOptionSearch } from '../../lib/option-search';
import { Button } from '../ui/button';

export function NewsAudience({form,onChange,people,loading,error}:{form:NewsInput;onChange:(form:NewsInput)=>void;people:NewsRecipient[];loading:boolean;error?:string|undefined}) {
  const [search,setSearch]=useState('');
  const all=form.audienceMode==='todos';
  const included=form.includedEmployeeIds??[],excluded=form.excludedEmployeeIds??[];
  const allowed=(id:number)=>all?!excluded.includes(id):included.includes(id);
  const filtered=people.filter(p=>matchesOptionSearch([p.name,p.employee_number,p.company,p.plaza].filter(Boolean).join(' '),search));
  const select=(ids:number[],checked:boolean)=>{
    const values=new Set(all?excluded:included);
    for(const id of ids){if(checked!==all)values.add(id);else values.delete(id);}
    onChange({...form,...(all?{excludedEmployeeIds:[...values]}:{includedEmployeeIds:[...values]})});
  };
  return <fieldset className="min-w-0 space-y-4 rounded-xl border border-neutral-200 p-4">
    <legend className="px-2 font-bold">¿Quiénes pueden ver la noticia?</legend>
    <div className="flex flex-wrap gap-4 text-sm">
      <label className="flex items-center gap-2"><input type="radio" name="news-audience" checked={all} onChange={()=>{onChange({...form,audienceMode:'todos',visibleToAll:true,includedEmployeeIds:[],excludedEmployeeIds:[]});}}/>Todos los empleados</label>
      <label className="flex items-center gap-2"><input type="radio" name="news-audience" checked={!all} onChange={()=>{onChange({...form,audienceMode:'seleccion',visibleToAll:false,includedEmployeeIds:[],excludedEmployeeIds:[]});}}/>Solo empleados seleccionados</label>
    </div>
    <p className="text-sm text-neutral-500">{all?'La pueden ver todos. Desmarcá las personas que quieras excluir.':'Marcá únicamente las personas que podrán verla. El resto no tendrá acceso.'} Los gestores autorizados pueden administrarla aunque no sean destinatarios.</p>
    <label className="block text-sm font-semibold">Buscar destinatarios<input type="search" value={search} onChange={event=>{setSearch(event.target.value);}} placeholder="Nombre, legajo, empresa o plaza…" className="mt-2 h-11 w-full rounded-xl border border-neutral-300 px-3"/></label>
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span role="status">{all?`${String(excluded.length)} excluidos`:`${String(included.length)} seleccionados`}</span>
      <Button type="button" variant="ghost" onClick={()=>{select(filtered.map(p=>p.id),true);}}>Permitir a los resultados</Button>
      <Button type="button" variant="ghost" onClick={()=>{select(filtered.map(p=>p.id),false);}}>Excluir a los resultados</Button>
      <Button type="button" variant="ghost" onClick={()=>{onChange({...form,includedEmployeeIds:[],excludedEmployeeIds:[]});}}>Limpiar selección</Button>
    </div>
    {loading&&<p role="status">Cargando empleados…</p>}{error&&<p role="alert">{error}</p>}
    <div className="max-h-60 overflow-y-auto rounded-xl border border-neutral-200" role="group" aria-label="Lista de destinatarios">
      {filtered.map(person=><label key={person.id} className="flex cursor-pointer items-start gap-3 border-b border-neutral-200 p-3 text-sm last:border-b-0">
        <input className="mt-1 shrink-0" type="checkbox" aria-label={`Permitir a ${person.name}`} checked={allowed(person.id)} onChange={event=>{select([person.id],event.target.checked);}}/>
        <span className="min-w-0 break-words"><span className="block font-bold">{person.name}</span><span className="text-xs text-neutral-500">{[person.employee_number&&`Legajo ${person.employee_number}`,person.company,person.plaza,!person.has_access&&'Sin cuenta de acceso todavía'].filter(Boolean).join(' · ')}</span></span>
      </label>)}
      {!loading&&!error&&filtered.length===0&&<p className="p-3 text-sm">No hay empleados que coincidan con la búsqueda.</p>}
    </div>
    {!all&&included.length===0&&<p className="text-sm text-neutral-500">Seleccioná al menos un destinatario para guardar.</p>}
  </fieldset>;
}
