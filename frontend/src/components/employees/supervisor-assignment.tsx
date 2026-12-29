import {SearchableSelect} from '../ui/searchable-select';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {useState} from 'react';
import {UserRoundCheck} from 'lucide-react';
import {getCurrentUser} from '../../api/rrhh';
import {getEmployeeEditor,setEmployeeSupervisor} from '../../api/employees';
import {hasRole} from '../../lib/roles';
import {Button} from '../ui/button';

export function SupervisorAssignment({employeeId,company,embedded=false,onDirtyChange,onBusyChange}:{employeeId:number;company?:string|undefined;embedded?:boolean;onDirtyChange?:(dirty:boolean)=>void;onBusyChange?:(busy:boolean)=>void}){
  const client=useQueryClient();
  const session=useQuery({queryKey:['session'],queryFn:getCurrentUser});
  const allowed=hasRole(session.data,'administrador','recursos_humanos');
  const [opened,setOpened]=useState(embedded),[selected,setSelected]=useState<string>();
  const result=useQuery({queryKey:['employee-editor',employeeId,company],queryFn:()=>getEmployeeEditor(employeeId,company),enabled:allowed});
  const current=result.data;
  const shared=current?.supervisor_id?[]:current?.shared_supervisors??[];
  const initial=shared.length?'shared':current?.supervisor_id?String(current.supervisor_id):'';
  const next=selected??initial;
  const save=useMutation({mutationFn:()=>{
    if(next==='shared')throw new Error('La supervisión compartida ya está guardada.');
    return setEmployeeSupervisor(employeeId,next?Number(next):null,company);
  },onMutate:()=>{onBusyChange?.(true);},onSettled:()=>{onBusyChange?.(false);},onSuccess:data=>{
    onDirtyChange?.(false);
    setSelected(undefined);client.setQueryData(['employee-editor',employeeId,company],data);
    void client.invalidateQueries({predicate:query=>query.queryKey[0]!=='employee-editor'});
  }});
  if(!allowed)return null;
  return <article id="supervisor-solicitudes" className="space-y-4 rounded-2xl border bg-white p-5 shadow-sm" aria-labelledby="supervisor-heading">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="supervisor-heading" className="flex items-center gap-2 text-lg font-black"><UserRoundCheck size={20}/>Supervisor para solicitudes</h2><p className="mt-2 text-sm">Supervisor actual: <strong>{shared.length?'Equipo de supervisores':current?.supervisor_name??(current?.supervisor_id?'Asignado (ficha '+String(current.supervisor_id)+')':'Sin asignar')}</strong></p></div>{!embedded&&<Button variant="outline" disabled={!current?.can_edit} aria-expanded={opened} onClick={()=>{setOpened(!opened);}}>{current?.supervisor_id||shared.length?'Cambiar supervisor':'Asignar supervisor'}</Button>}</div>
    <p className="text-sm text-neutral-500">Elegí a la persona que revisará primero las licencias, vacaciones y horas extra de este empleado. RRHH realiza la aprobación final. Esta asignación no modifica el dibujo del organigrama.</p>
    {shared.length>0&&<div className="rounded-xl border p-3 text-sm"><p className="font-semibold">Supervisión compartida</p><ul className="my-2 list-inside list-disc">{shared.map(person=><li key={person.id}>{person.name}</li>)}</ul><p>Cualquiera de estos supervisores puede realizar la primera revisión. Después sigue la aprobación final de RRHH. Elegir una sola persona reemplazará la supervisión compartida para esta ficha.</p></div>}
    {current&&!current.supervisor_id&&!shared.length&&<p className="rounded-xl border p-3 text-sm">{embedded?'Este empleado aún no tiene supervisor. Buscá a la persona que revisará sus solicitudes y guardá la asignación.':'Este empleado aún no tiene supervisor asignado. Usá «Asignar supervisor» para seleccionarlo por nombre.'}</p>}
    {current?.supervisor_id&&!current.supervisor_has_account&&<p className="rounded-xl border p-3 text-sm">El supervisor asignado no está disponible: su ficha está inactiva o no tiene una cuenta habilitada. RRHH debe revisar la asignación y elegir un supervisor activo para que pueda recibir y resolver solicitudes.</p>}
    {result.isPending&&<p role="status">Consultando supervisor…</p>}
    {opened&&current&&<div className="space-y-3"><label className="block text-sm font-semibold">Asignar supervisor<SearchableSelect aria-label="Asignar supervisor" value={next} onChange={event=>{setSelected(event.target.value);save.reset();onDirtyChange?.(event.target.value!==initial);}} disabled={save.isPending||!current.can_edit} className="mt-2 block w-full rounded-xl border p-3">{shared.length?<option value="shared">Conservar supervisión compartida</option>:<option value="">Sin asignar</option>}{current.supervisor_id&&!current.catalogs.supervisors.some(item=>item.id===current.supervisor_id)&&<option value={current.supervisor_id}>{current.supervisor_name??'Supervisor actual'}</option>}{current.catalogs.supervisors.filter(item=>item.id!==employeeId).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</SearchableSelect></label>
      <Button disabled={!current.can_edit||save.isPending||next===initial} onClick={()=>{
        if(window.confirm(next?(shared.length?'¿Reemplazar la supervisión compartida por el único supervisor seleccionado?':'¿Confirmar el supervisor para las solicitudes de este empleado?'):'¿Dejar al empleado sin supervisor? Sus solicitudes no tendrán un supervisor asignado para revisión.'))save.mutate();
      }}>{save.isPending?'Guardando…':'Guardar supervisor'}</Button></div>}
    {save.isSuccess&&<p role="status" className="text-sm text-emerald-700">Supervisor guardado. Las solicitudes utilizarán esta asignación.</p>}
    {[result,save].filter(item=>item.isError).map((item,index)=><p key={index} role="alert" className="text-talca-600">{item.error.message}</p>)}
  </article>;
}
