import {useMutation,useQuery} from '@tanstack/react-query';
import {useState} from 'react';
import {getVacationPeople} from '../../api/rrhh';
import {registerVacation} from '../../api/vacations-registration';
import {Button} from '../ui/button';
import {SearchableSelect} from '../ui/searchable-select';
import {VacationPeriodInfo} from './vacation-period';
import {useVacationPlan} from '../../hooks/use-vacation-plan';

export function ManualVacation({initialEmployeeId=0,onClose,onSaved}:{initialEmployeeId?:number;onClose:()=>void;onSaved:(employeeId:number,from:string)=>void}){
  const [employeeId,setEmployeeId]=useState(initialEmployeeId);
  const [from,setFrom]=useState(''),[to,setTo]=useState(''),[reason,setReason]=useState('');
  const people=useQuery({queryKey:['vacation-people'],queryFn:getVacationPeople});
  const plan=useVacationPlan(from,to);
  const create=useMutation({mutationFn:()=>registerVacation(employeeId,from,to,reason),onSuccess:()=>{onSaved(employeeId,from);}});
  const canSave=Boolean(employeeId&&plan.data&&!plan.isFetching&&!plan.isError&&from<=to);
  return <article aria-label="Registro manual de vacaciones" className="rounded-2xl border bg-white p-6 shadow-sm"><h2 className="mb-3 font-black">Registrar vacaciones de un empleado</h2><p className="mb-4 text-sm text-neutral-500">El registro queda aprobado por RRHH y descuenta el saldo, sin enviarse al supervisor. Se controlan saldo, superposiciones y las restricciones de fechas del sector.</p><form className="grid gap-4 sm:grid-cols-2" onSubmit={event=>{event.preventDefault();if(canSave&&!create.isPending)create.mutate();}}>
    <label className="sm:col-span-2">Empleado<SearchableSelect required aria-label="Empleado para registrar vacaciones" className="mt-2 w-full" disabled={create.isPending||people.isPending} value={employeeId} onChange={event=>{setEmployeeId(Number(event.target.value));create.reset();}}><option value={0}>Buscar y seleccionar empleado</option>{people.data?.map(person=><option key={person.id} value={person.id}>{person.name}{person.employee_number?' · '+person.employee_number:''}</option>)}</SearchableSelect></label>
    {people.isError&&<p role="alert" className="sm:col-span-2">{people.error.message}</p>}
    <label>Desde<input required type="date" className="mt-2 w-full" value={from} disabled={create.isPending} onChange={event=>{setFrom(event.target.value);create.reset();}}/></label>
    <label>Hasta (sin adicionar feriados)<input required type="date" min={from} className="mt-2 w-full" value={to} disabled={create.isPending} onChange={event=>{setTo(event.target.value);create.reset();}}/></label>
    <div className="sm:col-span-2"><VacationPeriodInfo plan={plan.data} loading={plan.isFetching} error={plan.error}/></div>
    <label className="sm:col-span-2">Observación (opcional)<textarea className="mt-2 w-full" rows={3} maxLength={2000} value={reason} disabled={create.isPending} onChange={event=>{setReason(event.target.value);}}/></label>
    {create.isError&&<p role="alert" className="text-talca-600 sm:col-span-2">{create.error.message}</p>}
    <div className="flex flex-wrap gap-2 sm:col-span-2"><Button disabled={!canSave||create.isPending}>{create.isPending?'Registrando…':'Guardar vacaciones'}</Button><Button variant="outline" type="button" disabled={create.isPending} onClick={onClose}>Cancelar</Button></div>
  </form></article>;
}
