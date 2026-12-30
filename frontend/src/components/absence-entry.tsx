import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { createAbsence, getAbsenceEmployees, getAbsenceTypes } from '../api/rrhh';
import { Button } from './ui/button';
import { SearchableSelect } from './ui/searchable-select';

// getRandomValues también está disponible en la web HTTP de la red interna.
function submissionReference() {
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=((bytes[6]??0)&15)|64;
  bytes[8]=((bytes[8]??0)&63)|128;
  const hex=Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function AbsenceEntry({onClose,onSaved}:{onClose:()=>void;onSaved:(date:string)=>void}) {
  const people=useQuery({queryKey:['absence-employees'],queryFn:getAbsenceEmployees});
  const types=useQuery({queryKey:['absence-types'],queryFn:getAbsenceTypes});
  const [employee,setEmployee]=useState('');
  const [kind,setKind]=useState('');
  const [start,setStart]=useState('');
  const [days,setDays]=useState('1');
  const [reference,setReference]=useState(submissionReference);
  const count=Number(days);
  const end=start&&Number.isInteger(count)&&count>=1&&count<=366?new Date(`${start}T12:00:00`):null;
  if(end)end.setDate(end.getDate()+count-1);
  const endLabel=end&&!Number.isNaN(end.getTime())?end.toLocaleDateString('es-AR'):'';
  const changed=()=>{setReference(submissionReference());save.reset();};
  const save=useMutation({mutationFn:()=>createAbsence({employee_id:Number(employee),type_code:Number(kind),date_from:start,days:count,reference}),onSuccess:row=>{onSaved(row.date_from);}});
  const busy=save.isPending;
  const error=people.error??types.error;
  return <form aria-label="Cargar ausentismo" className="rounded-2xl border bg-white p-6 shadow-sm" onSubmit={event=>{event.preventDefault();if(!busy)save.mutate();}}>
    <div className="mb-5 flex items-center justify-between gap-4"><h2 className="font-black">Cargar ausentismo</h2><Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button></div>
    <p className="mb-5 text-sm text-neutral-500">Registro directo de RR. HH., sin aprobación del supervisor. Los días se cuentan de forma corrida, como en la planilla de ausentismo.</p>
    {error&&<div role="alert" className="mb-4 text-sm text-talca-600">{error.message}<Button type="button" variant="outline" onClick={()=>{void people.refetch();void types.refetch();}}>Reintentar</Button></div>}
    <fieldset disabled={busy||people.isPending||types.isPending||Boolean(error)} className="grid gap-4 md:grid-cols-2">
      <label className="text-sm font-semibold">Empleado<SearchableSelect required aria-label="Empleado del ausentismo" className="mt-2 h-11 w-full rounded-xl border px-3" value={employee} onChange={event=>{setEmployee(event.target.value);changed();}}><option value="">Buscar y seleccionar empleado</option>{people.data?.map(person=><option key={person.id} value={person.id}>{person.display_name} · Legajo {person.employee_number??'sin asignar'}{person.state==='Inactivo'||person.state==='Baja'?' · Inactivo':''}</option>)}</SearchableSelect></label>
      <label className="text-sm font-semibold">Tipo de ausentismo<SearchableSelect required aria-label="Tipo de ausentismo" className="mt-2 h-11 w-full rounded-xl border px-3" value={kind} onChange={event=>{setKind(event.target.value);changed();}}><option value="">Seleccionar tipo</option>{types.data?.map(type=><option key={type.code} value={type.code}>{type.description} · {type.category}</option>)}</SearchableSelect></label>
      <label className="text-sm font-semibold">Fecha de inicio<input required type="date" min="2000-01-01" max="2200-12-31" className="mt-2 h-11 w-full rounded-xl border px-3" value={start} onChange={event=>{setStart(event.target.value);changed();}}/></label>
      <label className="text-sm font-semibold">Cantidad de días<input required type="number" min={1} max={366} step={1} className="mt-2 h-11 w-full rounded-xl border px-3" value={days} onChange={event=>{setDays(event.target.value);changed();}}/></label>
    </fieldset>
    {(people.isPending||types.isPending)&&<p role="status" className="mt-4 text-sm">Cargando empleados y tipos…</p>}
    {endLabel&&<p className="mt-4 text-sm">Fecha de fin: <strong>{endLabel}</strong> (incluida).</p>}
    {save.isError&&<p role="alert" className="mt-4 text-sm text-talca-600">{save.error.message}</p>}
    <Button className="mt-5" disabled={busy||people.isPending||types.isPending||Boolean(error)}>{busy?'Guardando…':'Guardar ausentismo'}</Button>
  </form>;
}
