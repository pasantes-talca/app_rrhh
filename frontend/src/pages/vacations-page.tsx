import { SearchableSelect } from '../components/ui/searchable-select';
import { useSearchParams } from "react-router-dom";
import { useNotificationFocus } from "../components/common/notification-focus";
import { downloadVacationCertificate } from "../api/workflows";
import { CompanyFilter } from "../components/common/company-filter";
import { hasRole } from "../lib/roles";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, Download, Palmtree, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "../components/ui/button";
import { downloadVacationsExcel, getCurrentUser, getVacationCalendar, getVacationSummary, getVacationPeople, getVacationRequests, requestVacation, resolveVacation, resolveLeave, type Leave } from "../api/rrhh";
import {ManualVacation} from '../components/vacations/manual-vacation';
import {VacationPeriodInfo} from '../components/vacations/vacation-period';
import {useVacationPlan} from '../hooks/use-vacation-plan';

const months = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
function monthDays(year: number, month: number): Array<Date | null> {
  const first = new Date(year, month - 1, 1);
  return [...Array<Date | null>((first.getDay() + 6) % 7).fill(null), ...Array.from({ length: new Date(year, month, 0).getDate() }, (_, i) => new Date(year, month - 1, i + 1))];
}
const dateLabel = (value: string) => new Date(value.slice(0, 10) + "T12:00:00").toLocaleDateString("es-AR",{day:'2-digit',month:'2-digit',year:'numeric'});

export function VacationsPage() {
  const client = useQueryClient();
  const certificate=useMutation({mutationFn:downloadVacationCertificate});
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser });
  const canManage = hasRole(session.data, "administrador", "recursos_humanos", "gerencia");
  const canExport = canManage && (session.data?.can_export_vacations ?? true);
  const canRegister=hasRole(session.data,'administrador','recursos_humanos')&&(session.data?.can_register_vacations??true);
  const canReview = canManage || Boolean(session.data?.can_supervise) || hasRole(session.data,"supervisor");
  const canFilterCompany = !session.data?.must_change_password && hasRole(session.data, "gerencia");
  const canApprove = hasRole(session.data, "administrador", "recursos_humanos") || (session.data?.permissions.includes("vacaciones.editar") ?? false);
  const [params,setParams]=useSearchParams();
  const view = params.get("vista")==="gestion"?"all":"mine";
  const setView = (next:"mine"|"all") => {const value=new URLSearchParams(params);value.set("vista",next==="all"?"gestion":"personal");value.delete("referencia");setParams(value);};
  const scope = canReview ? view : "mine";
  const today = new Date();
  const [cursor, setCursor] = useState({ year: Math.min(9999,Math.max(1,Number(params.get("year"))||today.getFullYear())), month: Math.min(12,Math.max(1,Number(params.get("month"))||today.getMonth()+1)) });
  const [employeeId, setEmployeeId] = useState(0);
  const selectedId = scope === "all" && employeeId ? employeeId : undefined;
  const excel = useMutation({mutationFn: () => downloadVacationsExcel(cursor.year, selectedId)});
  const [open, setOpen] = useState(false);
  const [manualOpen,setManualOpen]=useState(false);
  const [manualSuccess,setManualSuccess]=useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [attachment, setAttachment] = useState<File>();
  const plan=useVacationPlan(open?from:'',open?to:'');
  const people = useQuery({ queryKey: ["vacation-people"], queryFn: getVacationPeople, enabled: scope === "all" && canManage });
  const summary = useQuery({
    queryKey: ["vacation-summary", cursor.year, scope, selectedId],
    queryFn: () => getVacationSummary(cursor.year, selectedId),
    enabled: Boolean(session.data && (scope === "all" ? selectedId : session.data.employee_id || session.data.employee2_id)),
  });
  const calendar = useQuery({ queryKey: ["vacation-calendar", cursor.year, cursor.month, scope], queryFn: () => getVacationCalendar(cursor.year, cursor.month, scope), enabled: Boolean(session.data && (scope === "all" || session.data.employee_id || session.data.employee2_id)) });
  const requests = useQuery({ queryKey: ["vacation-requests", scope, selectedId], queryFn: () => getVacationRequests(scope, selectedId), enabled: Boolean(session.data) });
  const focus=useNotificationFocus(requests.data);
  const refresh = () => {
    for (const key of ["vacation-summary", "vacation-calendar", "vacation-requests", "licenses", "dashboard", "approval-inbox", "workflows"]) void client.invalidateQueries({ queryKey: [key] });
  };
  const create = useMutation({
    mutationFn: () => requestVacation(from, to, reason, attachment),
    onSuccess: () => { setOpen(false); setReason(""); setAttachment(undefined); setView("mine"); setCursor({ year: Number(from.slice(0, 4)), month: Number(from.slice(5, 7)) }); refresh(); },
  });
  const resolve = useMutation({ mutationFn: ({ item, decision, observation }: { item: Leave; decision: "Aprobada" | "Rechazada"; observation: string }) => item.can_supervisor_resolve ? resolveLeave(item.id,"supervisor",decision,observation) : resolveVacation(item.id, decision, observation), onSuccess: refresh });
  const decide = (item: Leave, decision: "Aprobada" | "Rechazada") => {
    const observation = window.prompt("Observación (opcional)");
    if (observation !== null) resolve.mutate({ item, decision, observation });
  };
  const days = useMemo(() => monthDays(cursor.year, cursor.month), [cursor]);
  const move = (delta: number) => { const next = new Date(cursor.year, cursor.month - 1 + delta, 1); setCursor({ year: next.getFullYear(), month: next.getMonth() + 1 }); };
  const requestedDays = from && to ? Math.floor((new Date(to + "T12:00:00").getTime() - new Date(from + "T12:00:00").getTime()) / 86400000) + 1 : 0;
  const blockedMonths=session.data?.vacation_blocked_months??[11,12];
  const restrictedDates=Boolean(from&&to&&from<=to&&blockedMonths.some(month=>{
    const effectiveTo=plan.data?.date_to??to;
    const firstYear=Number(from.slice(0,4)),lastYear=Number(effectiveTo.slice(0,4));
    return Array.from({length:lastYear-firstYear+1},(_,i)=>firstYear+i).some(year=>from<=`${String(year)}-${String(month).padStart(2,'0')}-31`&&effectiveTo>=`${String(year)}-${String(month).padStart(2,'0')}-01`);
  }));
  return <section className="mx-auto max-w-6xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><p className="mb-2 text-xs font-black uppercase tracking-[.2em] text-talca-500">Vacaciones</p><h1 className="text-3xl font-black">{scope === "all" ? "Gestión de vacaciones" : "Mis vacaciones"}</h1><p className="mt-2 text-neutral-500">Saldo, solicitudes e historial vacacional.</p></div>
      <div className="flex flex-wrap gap-2">{scope==='all'&&canRegister&&<Button variant="outline" onClick={()=>{setOpen(false);setManualOpen(true);setManualSuccess(false);}}><Plus className="size-4"/>Registrar vacaciones</Button>}{scope === 'all' && canExport && <Button variant="outline" disabled={excel.isPending} onClick={() => { excel.mutate(); }}><Download className="size-4"/>{excel.isPending ? 'Descargando…' : 'Descargar Excel'}</Button>}{session.data && <Button onClick={() => { setView("mine"); setManualOpen(false);setOpen(true); }}><Plus className="size-4"/>Solicitar mis vacaciones</Button>}</div>
    </header>
    {canReview && <nav aria-label="Vistas de vacaciones" className="flex flex-wrap gap-2 rounded-2xl border bg-white p-2">
      <Button variant={scope === "mine" ? "default" : "outline"} aria-pressed={scope === "mine"} onClick={() => { setView("mine"); setOpen(false);setManualOpen(false); }}>Mis vacaciones</Button>
      <Button variant={scope === "all" ? "default" : "outline"} aria-pressed={scope === "all"} onClick={() => { setView("all"); setOpen(false);setManualOpen(false); }}>Gestión del personal</Button>
    </nav>}
    {scope === "all" && canFilterCompany && <CompanyFilter/>}
    {scope === 'all' && canExport && <p className="text-sm text-neutral-500">El Excel incluye los saldos de {cursor.year} y el historial completo de solicitudes del personal seleccionado. Se respetan los filtros de empresa y plaza.</p>}
    {scope === 'all' && excel.isError && <p role="alert" className="text-talca-600">{excel.error.message}</p>}
    {focus.notice}
    {scope==='all'&&canRegister&&manualOpen&&<ManualVacation initialEmployeeId={employeeId} onClose={()=>{setManualOpen(false);}} onSaved={(id,start)=>{setEmployeeId(id);setCursor({year:Number(start.slice(0,4)),month:Number(start.slice(5,7))});setManualOpen(false);setManualSuccess(true);refresh();}}/>}
    {scope==='all'&&manualSuccess&&<p role="status" className="rounded-xl border p-4">Vacaciones registradas y aprobadas por RRHH, sin intervención del supervisor.</p>}
    {scope === "all" && canManage && <article className="rounded-2xl border bg-white p-5 shadow-sm"><label className="block text-sm font-semibold">Consultar saldo de un empleado<SearchableSelect className="mt-2 w-full" value={employeeId} onChange={event => { setEmployeeId(Number(event.target.value)); }}><option value={0}>Todos: seleccionar una persona para ver su saldo</option>{people.data?.map(person => <option key={person.id} value={person.id}>{person.name}{person.employee_number ? " · " + person.employee_number : ""}</option>)}</SearchableSelect></label><p className="mt-2 text-sm text-neutral-500">El calendario muestra el equipo. La selección filtra el saldo y las solicitudes; se respeta el filtro de empresa.</p>{people.isError && <p role="alert">{people.error.message}</p>}</article>}
    {open && <article className="rounded-2xl border bg-white p-6 shadow-sm"><h2 className="mb-4 font-black">Solicitar mis vacaciones</h2><form className="grid gap-4 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); if(!restrictedDates&&!plan.isFetching&&!plan.isError&&plan.data&&requestedDays>0&&!create.isPending)create.mutate(); }}>
      {blockedMonths.length>0&&<p className="text-sm text-neutral-500 sm:col-span-2">Para tu sector no se admiten vacaciones en noviembre ni diciembre. Están exceptuados Administración, Sistemas, Compras, Ventas, Finanzas, Contabilidad y Gerencia.</p>}
      <label>Desde<input required type="date" className="mt-2 w-full" value={from} onChange={event => { setFrom(event.target.value); }}/></label>
      <label>Hasta<input required type="date" min={from} className="mt-2 w-full" value={to} onChange={event => { setTo(event.target.value); }}/></label>
      <div className="sm:col-span-2"><p className="mb-2 text-sm text-neutral-500">Hasta es la fecha ingresada antes de adicionar feriados. Revisá abajo el último día de vacaciones y el regreso calculados.</p><VacationPeriodInfo plan={plan.data} loading={plan.isFetching} error={plan.error}/></div>
      <label className="sm:col-span-2">Motivo u observación<textarea rows={3} maxLength={2000} className="mt-2 w-full" value={reason} onChange={event => { setReason(event.target.value); }}/></label>
      <label className="sm:col-span-2">Adjunto (opcional)<input type="file" accept="application/pdf,.doc,.docx,image/jpeg,image/png" className="mt-2 block w-full rounded-xl border p-3" onChange={event=>{setAttachment(event.target.files?.[0]);}}/><small>Podés enviar la solicitud sin adjuntar documentación. PDF, Word o imagen. Máximo 10 MB.</small></label>
      {create.isError && <p role="alert" className="text-talca-600 sm:col-span-2">{create.error.message}</p>}
      {restrictedDates&&<p role="alert" className="text-talca-600 sm:col-span-2">El período incluye días de noviembre o diciembre, que no están habilitados para tu sector. Elegí otras fechas.</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2"><Button disabled={create.isPending || requestedDays <= 0 || restrictedDates||plan.isFetching||plan.isError||!plan.data}>Enviar solicitud</Button><Button type="button" variant="outline" onClick={() => { setOpen(false); }}>Cancelar</Button></div>
    </form></article>}
    {summary.isError && <p role="alert" className="rounded-xl border p-4 text-talca-600">{summary.error.message}</p>}
    {summary.data && (scope === "mine" || selectedId) && <section aria-label="Saldo de vacaciones" className="space-y-3">
      <h2 className="font-black">Saldo de {summary.data.employee_name} · {cursor.year}</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[{ label: "Días correspondientes", value: summary.data.entitled_days ?? "Sin determinar" }, { label:"Días utilizados",value:summary.data.used_days }, { label: "Saldo actual", value: summary.data.current_balance }, { label: "Días reservados", value: summary.data.reserved_days }, { label: "Disponibles para solicitar", value: summary.data.available_to_request }].map(item => <article key={item.label} className="rounded-2xl border bg-white p-5 shadow-sm"><Palmtree className="mb-3 size-6 text-talca-500"/><p className="text-sm text-neutral-500">{item.label}</p><p className="mt-1 text-3xl font-black">{item.value}</p></article>)}
      </div><p className="text-xs text-neutral-500">Origen del saldo: {summary.data.source}. Las solicitudes pendientes reservan días; las aprobadas se descuentan sin duplicar movimientos históricos.</p>
    </section>}
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <h2 className="border-b p-5 font-black">{scope === "all" ? "Solicitudes del personal" : "Mis solicitudes"}</h2>
      {requests.isError && <p role="alert" className="p-4 text-talca-600">{requests.error.message}</p>}
      {resolve.isError && <p role="alert" className="p-4 text-talca-600">{resolve.error.message}</p>}
      {requests.isPending ? <p className="p-6">Cargando solicitudes…</p> : !requests.data?.length ? <p className="p-6 text-neutral-500">No hay solicitudes de vacaciones registradas.</p> : <div className="max-h-96 overflow-auto"><table className="w-full text-left"><thead><tr>{scope === "all" && <th>Empleado</th>}<th>Desde</th><th>Hasta</th><th>Días</th><th>Estado</th><th>Gestión</th></tr></thead><tbody>{focus.rows?.map(item => <tr key={item.id} data-notification-record={item.id}>
        {scope === "all" && <td className="font-bold">{item.employee_name}</td>}<td className="whitespace-nowrap">{dateLabel(item.date_from)}</td><td className="whitespace-nowrap">{dateLabel(item.date_to)}{item.vacation_details?.calculation&&<small className="block">Regreso: {dateLabel(item.vacation_details.calculation.return_date)} · {item.vacation_details.calculation.holiday_days} feriados adicionados</small>}</td><td>{item.days}</td><td>{item.status}{item.vacation_details?.registration?.mode==='manual'&&<small className="block">Registro manual RRHH</small>}{item.status === "Pendiente" && item.supervisor_status === "Pendiente" && <small className="block">Pendiente de supervisión</small>}</td>
        <td>{(canManage || item.employee_id===session.data?.employee_id) && <Button variant="outline" disabled={certificate.isPending} onClick={()=>{certificate.mutate(item.id);}}>Constancia PDF</Button>}{item.has_attachment && (canManage || item.employee_id===session.data?.employee_id) && <Button variant="outline" asChild><a href={"/api/v1/vacations/requests/"+String(item.id)+"/attachment"}>Adjunto</a></Button>}{scope === "all" && item.status === "Pendiente" && item.employee_id !== session.data?.employee_id && (item.can_supervisor_resolve || (item.can_hr_resolve ?? (canApprove && item.supervisor_status === "Aprobada"))) ? <div className="flex flex-wrap gap-2"><small className="w-full">{item.can_supervisor_resolve?"Revisión del supervisor":"Revisión de RRHH"}</small><Button disabled={resolve.isPending} onClick={() => { decide(item, "Aprobada"); }}>Aprobar</Button><Button variant="outline" disabled={resolve.isPending} onClick={() => { decide(item, "Rechazada"); }}>Rechazar</Button></div> : <span className="text-sm text-neutral-500">{item.status === "Pendiente" ? item.supervisor_status === "Sin asignar" ? "Sin supervisor: RRHH debe asignarlo" : item.supervisor_status === "Aprobada" ? "Pendiente RRHH" : "Pendiente de supervisión" : "Resuelta"}</span>}</td>
      </tr>)}</tbody></table></div>}
    </article>
    {certificate.isError && <p role="alert" className="text-talca-600">{certificate.error.message}</p>}
    {calendar.isError && <p role="alert" className="text-talca-600">{calendar.error.message}</p>}
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b p-5"><div><h2 className="flex items-center gap-2 font-black"><CalendarDays className="size-5 text-talca-500"/>Calendario</h2><p className="mt-1 text-sm text-neutral-500">{scope === "all" ? "Vista general de empleados" : "Tus vacaciones registradas"}</p></div><div className="flex items-center gap-2"><Button variant="outline" aria-label="Mes anterior" onClick={() => { move(-1); }}><ChevronLeft className="size-4"/></Button><span className="min-w-28 text-center text-sm font-bold">{months[cursor.month - 1]} {cursor.year}</span><Button variant="outline" aria-label="Mes siguiente" onClick={() => { move(1); }}><ChevronRight className="size-4"/></Button></div></header>
      <div className="grid grid-cols-7 border-b bg-neutral-50">{weekdays.map(day => <div key={day} className="p-2 text-center text-xs font-bold text-neutral-500">{day}</div>)}</div>
      <div className="grid grid-cols-7">{days.map((day, index) => { const iso = day ? String(day.getFullYear()) + "-" + String(day.getMonth() + 1).padStart(2, "0") + "-" + String(day.getDate()).padStart(2, "0") : ""; const events = day ? calendar.data?.events.filter(event => iso >= event.date_from && iso <= event.date_to) ?? [] : []; return <div key={day?.toISOString() ?? "empty-" + String(index)} className="min-h-24 min-w-0 border-b border-r p-1 sm:p-2"><span className="text-sm text-neutral-500">{day?.getDate()}</span>{events.slice(0, 3).map(event => <div key={event.key} title={event.employee_name + " · " + event.status} className="mt-1 truncate rounded-md bg-sky-100 px-1 py-1 text-xs text-sky-800">{event.employee_name}</div>)}{events.length > 3 && <small className="text-xs">+{events.length - 3} más</small>}</div>; })}</div>
    </article>
  </section>;
}

