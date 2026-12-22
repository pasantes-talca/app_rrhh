import { SearchableSelect } from '../ui/searchable-select';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { getCurrentUser } from '../../api/rrhh';
import { assignSupervisor, getWorkflowCatalogs } from '../../api/workflows';
import { hasRole } from '../../lib/roles';
import { Button } from '../ui/button';

export function SupervisorAssignment({employeeId}:{employeeId:number}) {
  const client=useQueryClient();
  const session=useQuery({queryKey:['session'],queryFn:getCurrentUser});
  const allowed=hasRole(session.data,'administrador','recursos_humanos');
  const [opened,setOpened]=useState(false);
  const [selected,setSelected]=useState('');
  const catalogs=useQuery({queryKey:['workflow-catalogs'],queryFn:getWorkflowCatalogs,enabled:allowed&&opened});
  const save=useMutation({mutationFn:()=>assignSupervisor(employeeId,Number(selected)),onSuccess:()=>{void client.invalidateQueries({queryKey:['workflow-catalogs']});void client.invalidateQueries({queryKey:['employee',employeeId]});void client.invalidateQueries({queryKey:['profile-catalogs']});}});
  if(!allowed)return null;
  const assigned=catalogs.data?.people.find(p=>p.id===employeeId)?.supervisor_id;
  return <article className="space-y-3 rounded-2xl border bg-white p-5"><div className="flex flex-wrap justify-between gap-3"><h2 className="font-bold">Supervisor para solicitudes</h2><Button variant="outline" onClick={()=>{setOpened(!opened);}}>Gestionar supervisor</Button></div>{opened&&<><p className="text-sm">Actual: {catalogs.data?.people.find(p=>p.id===assigned)?.nombre_apellido??'Sin asignación verificada'}. Esta acción cambia la relación laboral usada por las solicitudes, no el diseño del organigrama.</p><label className="block">Asignar supervisor<SearchableSelect value={selected} onChange={e=>{setSelected(e.target.value);}} className="mt-2 w-full rounded-xl border p-3"><option value="">Seleccionar</option>{catalogs.data?.people.filter(p=>p.id!==employeeId).map(p=><option key={p.id} value={p.id}>{p.nombre_apellido}</option>)}</SearchableSelect></label><Button disabled={!selected||save.isPending} onClick={()=>{if(window.confirm('¿Confirmar la asignación del supervisor?'))save.mutate();}}>Guardar supervisor</Button>{save.isSuccess&&<p role="status">Supervisor guardado. Las solicitudes pendientes pueden continuar con su revisión.</p>}{[catalogs,save].filter(q=>q.isError).map((q,i)=><p key={i} role="alert">{q.error.message}</p>)}</>}</article>;
}
