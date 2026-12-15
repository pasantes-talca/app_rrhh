import { SectionCompanyFilter } from "../components/common/section-company-filter";
import { useNotificationFocus } from "../components/common/notification-focus";
import { hasRole } from "../lib/roles";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck2, Check, Download, Plus, X } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { EmptyState } from "../components/common/empty-state";
import { SectionHeading } from "../components/common/section-heading";
import { createLeave, getCurrentUser, getLeaves, getLeaveTypes, resolveLeave } from "../api/rrhh";

type Decision = {id:number;stage:"supervisor"|"hr";decision:"Aprobada"|"Rechazada";observation:string};
const dateLabel = (value: string) => new Date(value.slice(0,10)+"T12:00:00").toLocaleDateString("es-AR");

export function LicensesPage() {
  const client = useQueryClient();
  const session = useQuery({queryKey:["session"],queryFn:getCurrentUser,retry:false});
  const result = useQuery({queryKey:["licenses"],queryFn:getLeaves});
  const focus=useNotificationFocus(result.data);
  const types = useQuery({queryKey:["license-types"],queryFn:getLeaveTypes});
  const canManage = hasRole(session.data, "administrador", "recursos_humanos");
  const [open,setOpen] = useState(false);
  const [typeId,setTypeId] = useState(0);
  const [from,setFrom] = useState("");
  const [to,setTo] = useState("");
  const [days,setDays] = useState("1");
  const [reason,setReason] = useState("");
  const [attachment,setAttachment] = useState<File>();
  const selected = types.data?.find(item => item.id === typeId);
  const refresh = () => client.invalidateQueries({queryKey:["licenses"]});
  const create = useMutation({mutationFn:()=>createLeave({typeId,dateFrom:from,dateTo:to,days:Number(days),reason,...(attachment?{attachment}:{})}),onSuccess:()=>{void refresh();setOpen(false);setReason("");setAttachment(undefined);}});
  const resolve = useMutation({mutationFn:(input:Decision)=>resolveLeave(input.id,input.stage,input.decision,input.observation),onSuccess:()=>{void refresh();}});
  const decide = (input: Omit<Decision,"observation">) => {const observation=window.prompt("Observación (opcional)");if(observation!==null)resolve.mutate({...input,observation});};
  const updateDates = (start:string,end:string) => {if(start&&end){const amount=Math.floor((new Date(end+"T12:00:00").getTime()-new Date(start+"T12:00:00").getTime())/86400000)+1;if(amount>0)setDays(String(amount));}};
  return <section className="mx-auto max-w-7xl space-y-6">
    <SectionHeading eyebrow="SOLICITUDES Y SEGUIMIENTO" title={canManage?"Gestión de licencias":"Mis licencias"} description="Primero revisa tu supervisor y, si aprueba, pasa a RRHH. La resolución final se notifica a ambos." actions={session.data?.employee_id ? <Button onClick={()=>{setOpen(true);}}><Plus className="size-4"/>Solicitar licencia</Button> : undefined}/>
    <SectionCompanyFilter/>{focus.notice}
    {open && <article className="rounded-2xl border bg-white p-6 shadow-sm"><header className="mb-5 flex justify-between"><h2>Nueva solicitud</h2><Button variant="ghost" aria-label="Cerrar solicitud" onClick={()=>{setOpen(false);}}><X className="size-4"/></Button></header>
      <form className="grid gap-4 md:grid-cols-2" onSubmit={event=>{event.preventDefault();create.mutate();}}>
        <label>Tipo<select required value={typeId} onChange={event=>{setTypeId(Number(event.target.value));}} className="mt-2 w-full"><option value={0}>Seleccionar</option>{types.data?.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Cantidad de días<input required type="number" min="0.5" max="365" step="0.5" value={days} onChange={event=>{setDays(event.target.value);}} className="mt-2 w-full"/></label>
        <label>Desde<input required type="date" value={from} onChange={event=>{setFrom(event.target.value);updateDates(event.target.value,to);}} className="mt-2 w-full"/></label>
        <label>Hasta<input required type="date" min={from} value={to} onChange={event=>{setTo(event.target.value);updateDates(from,event.target.value);}} className="mt-2 w-full"/></label>
        <label className="md:col-span-2">Motivo<textarea rows={3} value={reason} onChange={event=>{setReason(event.target.value);}} className="mt-2 w-full"/></label>
        <label className="md:col-span-2">Adjunto {selected?.attachment_required&&"(obligatorio)"}<input type="file" required={selected?.attachment_required} accept="application/pdf,.doc,.docx,image/jpeg,image/png" onChange={event=>{setAttachment(event.target.files?.[0]);}} className="mt-2 block w-full rounded-xl border p-3"/></label>
        {create.isError && <p role="alert">{create.error.message}</p>}
        <Button disabled={create.isPending || !typeId} className="md:col-span-2">{create.isPending?"Enviando…":"Enviar solicitud"}</Button>
      </form>
    </article>}
    {result.isError && <p role="alert">{result.error.message}</p>}{resolve.isError && <p role="alert">{resolve.error.message}</p>}
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      {result.isPending ? <p role="status" className="p-8">Cargando solicitudes…</p> : result.data?.length===0 ? <EmptyState icon={<CalendarCheck2/>} title="No hay solicitudes registradas" description="Las solicitudes de licencia y su seguimiento aparecerán aquí."/> : <div className="overflow-x-auto"><table className="text-left"><thead><tr><th>Fecha solicitud</th>{canManage&&<th>Empleado</th>}<th>Tipo</th><th>Desde</th><th>Hasta</th><th>Días</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{focus.rows?.map(item=>{
        const own=item.employee_id===session.data?.employee_id;
        const supervisorAction=item.can_supervisor_resolve ?? (!own&&!canManage&&item.status==="Pendiente"&&item.supervisor_status==="Pendiente");
        const hrAction=item.can_hr_resolve ?? (!own&&canManage&&item.status==="Pendiente"&&item.supervisor_status==="Aprobada");
        const state=item.status==="Pendiente"&&item.supervisor_status==="Pendiente"?"Supervisor pendiente":item.status==="Pendiente"&&item.supervisor_status==="Aprobada"?"Pendiente RR. HH.":item.supervisor_status==="Sin asignar"?"Sin supervisor":item.status;
        return <tr key={item.id} data-notification-record={item.id}><td className="whitespace-nowrap">{dateLabel(item.created_at)}</td>{canManage&&<td className="font-semibold">{item.employee_name}</td>}<td><strong>{item.type_name}</strong>{!canManage&&!own&&<small className="block text-neutral-500">{item.employee_name}</small>}</td><td className="whitespace-nowrap">{dateLabel(item.date_from)}</td><td className="whitespace-nowrap">{dateLabel(item.date_to)}</td><td>{item.days??0}</td><td><span className={`module-status ${item.status==="Aprobada"?"approved":item.status==="Rechazada"?"rejected":"pending"}`}>{state}</span></td><td><div className="flex flex-wrap gap-2">{item.has_attachment&&<Button variant="outline" asChild><a href={`/api/v1/licenses/${String(item.id)}/attachment`}><Download className="size-4"/>Adjunto</a></Button>}{(supervisorAction||hrAction)&&<><Button disabled={resolve.isPending} onClick={()=>{decide({id:item.id,stage:hrAction?"hr":"supervisor",decision:"Aprobada"});}}><Check className="size-4"/>Aprobar</Button><Button variant="outline" disabled={resolve.isPending} onClick={()=>{decide({id:item.id,stage:hrAction?"hr":"supervisor",decision:"Rechazada"});}}><X className="size-4"/>Rechazar</Button></>}</div></td></tr>;
      })}</tbody></table></div>}
    </article>
  </section>;
}

