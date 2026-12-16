import { SectionCompanyFilter } from "../components/common/section-company-filter";
import { useNotificationFocus } from "../components/common/notification-focus";
import { hasRole } from "../lib/roles";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck2, Check, Download, Plus, X } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "../components/ui/button";
import { EmptyState } from "../components/common/empty-state";
import { SectionHeading } from "../components/common/section-heading";
import { createLeave, getCurrentUser, getLeaves, getLeaveTypes, resolveLeave } from "../api/rrhh";

type Decision = {id:number;stage:"supervisor"|"hr";decision:"Aprobada"|"Rechazada";observation:string};
const dateLabel = (value: string) => new Date(value.slice(0,10)+"T12:00:00").toLocaleDateString("es-AR");

export function LicensesPage() {
  const client = useQueryClient();
  const session = useQuery({queryKey:["session"],queryFn:getCurrentUser,retry:false});
  const [params,setParams] = useSearchParams();
  const canManage = hasRole(session.data, "administrador", "recursos_humanos");
  const canReview = canManage || Boolean(session.data?.can_supervise) || hasRole(session.data, "supervisor");
  const view = params.get("vista")==="gestion"?"team":"mine";
  const setView = (next:"mine"|"team") => {const value=new URLSearchParams(params);value.set("vista",next==="team"?"gestion":"personal");value.delete("referencia");setParams(value);};
  const scope = canReview ? view : "mine";
  const result = useQuery({queryKey:["licenses",scope],queryFn:()=>getLeaves(scope),enabled:Boolean(session.data)});
  const focus=useNotificationFocus(result.data);
  const [open,setOpen] = useState(false);
  const [typeId,setTypeId] = useState(0);
  const [from,setFrom] = useState("");
  const [to,setTo] = useState("");
  const [days,setDays] = useState("1");
  const [reason,setReason] = useState("");
  const [attachment,setAttachment] = useState<File>();
  const balanceYear = from ? Number(from.slice(0,4)) : new Date().getFullYear();
  const types = useQuery({queryKey:["license-types",session.data?.id,balanceYear,from,to],queryFn:()=>getLeaveTypes(balanceYear,from,to),enabled:Boolean(session.data),placeholderData:previous=>previous});
  const availableTypes = types.data?.filter(item=>!item.name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes("vacacion")) ?? [];
  const selected = types.data?.find(item => item.id === typeId);
  const requestedDays = from&&to&&selected?.requested_days!=null ? String(selected.requested_days) : days;
  const exceedsRequest = selected?.max_days_per_request!=null && Number(requestedDays)>selected.max_days_per_request;
  const exceedsBalance = selected?.balance?.available_days!=null && from.slice(0,4)===to.slice(0,4) && Number(requestedDays)>selected.balance.available_days;
  const refresh = () => Promise.all(['license-types','licenses','dashboard','approval-inbox','workflows','vacation-requests','vacation-calendar','vacation-summary'].map(key=>client.invalidateQueries({queryKey:[key]})));
  const create = useMutation({mutationFn:()=>createLeave({typeId,dateFrom:from,dateTo:to,days:Number(requestedDays),reason,...(attachment?{attachment}:{})}),onSuccess:()=>{void refresh();setView("mine");setOpen(false);setReason("");setAttachment(undefined);}});
  const resolve = useMutation({mutationFn:(input:Decision)=>resolveLeave(input.id,input.stage,input.decision,input.observation),onSuccess:()=>{void refresh();}});
  const decide = (input: Omit<Decision,"observation">) => {const observation=window.prompt("Observación (opcional)");if(observation!==null)resolve.mutate({...input,observation});};
  const updateDates = (start:string,end:string) => {if(start&&end){const amount=Math.floor((new Date(end+"T12:00:00").getTime()-new Date(start+"T12:00:00").getTime())/86400000)+1;if(amount>0)setDays(String(amount));}};
  return <section className="mx-auto max-w-7xl space-y-6">
    <SectionHeading eyebrow="SOLICITUDES Y SEGUIMIENTO" title={scope==="team"?"Gestión de licencias":"Mis licencias"} description="Primero revisa tu supervisor y, si aprueba, pasa a RRHH. La resolución final se notifica a ambos." actions={session.data?.employee_id ? <Button onClick={()=>{setView("mine");setOpen(true);}}><Plus className="size-4"/>Solicitar licencia</Button> : undefined}/>
    {canReview && <nav aria-label="Vistas de licencias" className="flex flex-wrap gap-2 rounded-2xl border bg-white p-2">
      <Button variant={scope==="mine"?"default":"outline"} aria-pressed={scope==="mine"} onClick={()=>{setView("mine");setOpen(false);}}>Mis licencias</Button>
      <Button variant={scope==="team"?"default":"outline"} aria-pressed={scope==="team"} onClick={()=>{setView("team");setOpen(false);}}>Gestión del personal</Button>
    </nav>}
    {scope==="team" && <SectionCompanyFilter/>}{focus.notice}
    {scope==="mine" && session.data && !session.data.employee_id && <p role="status" className="rounded-xl border p-4">RRHH debe vincular tu cuenta con tu ficha de empleado para solicitar licencias.</p>}
    {open && <article className="rounded-2xl border bg-white p-6 shadow-sm"><header className="mb-5 flex justify-between"><h2>Nueva solicitud</h2><Button variant="ghost" aria-label="Cerrar solicitud" onClick={()=>{setOpen(false);}}><X className="size-4"/></Button></header>
      <form className="grid gap-4 md:grid-cols-2" onSubmit={event=>{event.preventDefault();create.mutate();}}>
        <label>Tipo<select required disabled={types.isPending||!availableTypes.length} value={typeId} onChange={event=>{setTypeId(Number(event.target.value));}} className="mt-2 w-full"><option value={0}>{types.isPending?"Cargando licencias…":"Seleccionar"}</option>{availableTypes.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Cantidad de días<input required type="number" min="1" max={selected?.max_days_per_request??365} step="0.5" value={requestedDays} readOnly={Boolean(from&&to&&selected?.requested_days!=null)} onChange={event=>{setDays(event.target.value);}} className="mt-2 w-full"/></label>
        {types.isError && <p role="alert" className="md:col-span-2">{types.error.message} <Button type="button" variant="outline" onClick={()=>{void types.refetch();}}>Reintentar</Button></p>}
        {!types.isPending&&!types.isError&&!availableTypes.length&&<p role="status" className="rounded-xl border p-4 md:col-span-2">No hay tipos de licencia activos cargados. RRHH debe completar el catálogo de tipos de licencia.</p>}
        {selected&&<section aria-label="Cupo y saldo de la licencia" className="rounded-xl border bg-neutral-50 p-4 text-sm md:col-span-2">
          {selected.description&&<p className="mb-3 whitespace-pre-line">{selected.description}</p>}
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><dt>Máximo por solicitud</dt><dd className="font-bold">{selected.max_days_per_request==null?"Sin cupo configurado":`${String(selected.max_days_per_request)} días`}</dd></div>
            <div><dt>Cupo anual · {balanceYear}</dt><dd className="font-bold">{selected.annual_allowance==null?"Sin cupo configurado":`${String(selected.annual_allowance)} días`}</dd></div>
            <div><dt>Utilizados / pendientes</dt><dd className="font-bold">{selected.balance?`${String(selected.balance.used_days)} / ${String(selected.balance.pending_days)} días`:"Sin información"}</dd></div>
            <div><dt>Disponibles · {balanceYear}</dt><dd className="font-bold">{selected.balance?.available_days==null?"Sin saldo anual configurado":`${String(selected.balance.available_days)} días`}</dd></div>
          </dl>
          {selected.day_type&&<p className="mt-3">Cómputo: {selected.day_type}.</p>}
          {selected.day_type?.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes("habil")&&<p className="mt-2">Días hábiles: lunes a viernes, excluyendo los feriados cargados en el sistema.</p>}
          <p className="mt-2">El disponible descuenta las licencias aprobadas y las solicitudes pendientes de este año.</p>
          {selected.exceptional_annual_allowance!=null&&<p className="mt-2">Cupo anual excepcional: {selected.exceptional_annual_allowance} días. Su aplicación requiere validación de RRHH; no se suma automáticamente al saldo.</p>}
          {from&&to&&from.slice(0,4)!==to.slice(0,4)&&<p className="mt-2">La solicitud abarca dos años. Al enviarla se valida por separado el saldo de cada año.</p>}
        </section>}
        <label>Desde<input required type="date" value={from} onChange={event=>{setFrom(event.target.value);updateDates(event.target.value,to);}} className="mt-2 w-full"/></label>
        <label>Hasta<input required type="date" min={from} value={to} onChange={event=>{setTo(event.target.value);updateDates(from,event.target.value);}} className="mt-2 w-full"/></label>
        <label className="md:col-span-2">Motivo<textarea rows={3} value={reason} onChange={event=>{setReason(event.target.value);}} className="mt-2 w-full"/></label>
        <label className="md:col-span-2">Adjunto {selected?.attachment_required&&"(obligatorio)"}<input type="file" required={selected?.attachment_required} accept="application/pdf,.doc,.docx,image/jpeg,image/png" onChange={event=>{setAttachment(event.target.files?.[0]);}} className="mt-2 block w-full rounded-xl border p-3"/></label>
        {create.isError && <p role="alert">{create.error.message}</p>}
        {(exceedsRequest||exceedsBalance)&&<p role="alert" className="md:col-span-2">La cantidad supera {exceedsRequest?"el máximo permitido por solicitud":"tu saldo disponible"}.</p>}
        <Button disabled={create.isPending || !typeId || types.isFetching || types.isError || exceedsRequest || exceedsBalance || Number(requestedDays)<1} className="md:col-span-2">{create.isPending?"Enviando…":"Enviar solicitud"}</Button>
      </form>
    </article>}
    {result.isError && <p role="alert">{result.error.message}</p>}{resolve.isError && <p role="alert">{resolve.error.message}</p>}
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <h2 className="border-b p-5 font-black">{scope==="mine"?"Mis solicitudes":"Solicitudes del personal"}</h2>
      {result.isPending ? <p role="status" className="p-8">Cargando solicitudes…</p> : result.data?.length===0 ? <EmptyState icon={<CalendarCheck2/>} title="No hay solicitudes registradas" description="Las solicitudes de licencia y su seguimiento aparecerán aquí."/> : <div className="max-h-96 overflow-auto"><table className="text-left"><thead><tr><th>Fecha solicitud</th>{scope==="team"&&<th>Empleado</th>}<th>Tipo</th><th>Desde</th><th>Hasta</th><th>Días</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{focus.rows?.map(item=>{
        const own=item.employee_id===session.data?.employee_id;
        const supervisorAction=scope==="team"&&!own&&(item.can_supervisor_resolve ?? (!canManage&&item.status==="Pendiente"&&item.supervisor_status==="Pendiente"));
        const hrAction=scope==="team"&&!own&&(item.can_hr_resolve ?? (canManage&&item.status==="Pendiente"&&item.supervisor_status==="Aprobada"));
        const state=item.status==="Pendiente"&&item.supervisor_status==="Pendiente"?"Supervisor pendiente":item.status==="Pendiente"&&item.supervisor_status==="Aprobada"?"Pendiente RR. HH.":item.supervisor_status==="Sin asignar"?"Sin supervisor":item.status;
        return <tr key={item.id} data-notification-record={item.id}><td className="whitespace-nowrap">{dateLabel(item.created_at)}</td>{scope==="team"&&<td className="font-semibold">{item.employee_name}</td>}<td><strong>{item.type_name}</strong></td><td className="whitespace-nowrap">{dateLabel(item.date_from)}</td><td className="whitespace-nowrap">{dateLabel(item.date_to)}</td><td>{item.days??0}</td><td><span className={`module-status ${item.status==="Aprobada"?"approved":item.status==="Rechazada"?"rejected":"pending"}`}>{state}</span></td><td><div className="flex flex-wrap gap-2">{item.has_attachment&&<Button variant="outline" asChild><a href={`/api/v1/licenses/${String(item.id)}/attachment`}><Download className="size-4"/>Adjunto</a></Button>}{(supervisorAction||hrAction)&&<><Button disabled={resolve.isPending} onClick={()=>{decide({id:item.id,stage:hrAction?"hr":"supervisor",decision:"Aprobada"});}}><Check className="size-4"/>Aprobar</Button><Button variant="outline" disabled={resolve.isPending} onClick={()=>{decide({id:item.id,stage:hrAction?"hr":"supervisor",decision:"Rechazada"});}}><X className="size-4"/>Rechazar</Button></>}</div></td></tr>;
      })}</tbody></table></div>}
    </article>
  </section>;
}

