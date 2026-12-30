import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, CalendarCheck, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, FileText, Gift, House, Inbox, Plus, ReceiptText, Trash2, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PeopleDatesPanels } from "../components/dashboard/people-dates";
import { CompanyFilter } from "../components/common/company-filter";
import { NewsCarousel } from '../components/dashboard/news-carousel';
import { Link, useOutletContext } from "react-router-dom";
import { createChecklistTask, deleteChecklistTask, getActiveSanctions, getChecklist, getDashboard, toggleChecklistTask, type DashboardOverview } from "../api/rrhh";
import '../components/dashboard/welcome-banner.css';

const months = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const dateLabel = (value: string) => new Date(value + "T12:00:00").toLocaleDateString("es-AR");

export function DashboardPage() {
  const theme = useOutletContext<{darkMode: boolean; canFilterCompany: boolean} | undefined>();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const client = useQueryClient();
  const overview = useQuery({ queryKey: ["dashboard", year, month], queryFn: () => getDashboard(year, month), refetchInterval: 60_000 });
  const sanctions = useQuery({ queryKey: ["active-sanctions"], queryFn: getActiveSanctions });
  const checklist = useQuery({ queryKey: ["checklist"], queryFn: getChecklist });
  const [task, setTask] = useState("");
  const refresh = () => client.invalidateQueries({ queryKey: ["checklist"] });
  const add = useMutation({ mutationFn: () => createChecklistTask(task), onSuccess: () => { setTask(""); void refresh(); } });
  const toggle = useMutation({ mutationFn: toggleChecklistTask, onSuccess: () => { void refresh(); } });
  const remove = useMutation({ mutationFn: deleteChecklistTask, onSuccess: () => { void refresh(); } });
  const changeMonth = (step: number) => { const value = new Date(year, month - 1 + step, 1); setYear(value.getFullYear()); setMonth(value.getMonth() + 1); };
  if (overview.isError) return <p role="alert" className="text-talca-600">{overview.error.message}</p>;
  if (!overview.data) return <p role="status">Cargando inicio…</p>;
  const data = overview.data;
  const management = data.management;
  const error = checklist.error ?? add.error ?? toggle.error ?? remove.error;
  return <div className="original-dashboard" data-theme={theme?.darkMode ? "dark" : "light"}>
    <header className="dashboard-welcome dashboard-welcome-talca">
      <div className="dashboard-welcome-content">
        <div className="dashboard-welcome-labels"><span className="dashboard-home-badge"><House size={14} aria-hidden="true"/>INICIO</span><span className="eyebrow">MI ESPACIO</span></div>
        <h1>Buen día, <span>{data.name}</span></h1>
        <p><CalendarDays size={16} aria-hidden="true"/><time dateTime={now.toLocaleDateString('sv-SE', {timeZone:'America/Argentina/Buenos_Aires'})}>{now.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" })}</time></p>
      </div>
      <div className="dashboard-welcome-brand"><img src="/logo-talca-capital-humano-ondas.png" alt="Talca Capital Humano" width={1536} height={1024}/></div>
    </header>
    {data.birthday_today && <section className="birthday-greeting"><span className="birthday-greeting-icon"><Gift/></span><div><span className="eyebrow">UN DÍA ESPECIAL</span><h2>¡Feliz cumpleaños, {data.name}!</h2><p>Todo el equipo de Talca te desea un hermoso día, lleno de alegría y buenos momentos.</p></div></section>}
    {data.counts.pending_receipts > 0 && <Link to="/recibos" className={`receipt-dashboard-alert ${management ? "" : "employee"}`}><span><ReceiptText size={22}/></span><div><strong>{management ? `${String(data.counts.pending_receipts)} recibos pendientes de confirmación` : "Tenés un recibo pendiente de confirmación"}</strong><small>{management ? "Consultá quiénes todavía deben revisar su recibo." : "Firmalo verificando tu identidad para poder visualizarlo."}</small></div><ArrowRight size={18}/></Link>}
    <NewsCarousel management={management}/>
    <div className="dashboard-tools-grid mt-4">
        <section id="mi-checklist" className="card no-hover rrhh-checklist"><div className="card-header"><div><h2>Mi checklist</h2><p>Tu lista personal de tareas</p></div><span className="panel-count">{checklist.data?.filter(item => !item.completed).length ?? 0}</span></div>
          <form className="checklist-add" onSubmit={event => { event.preventDefault(); if (task.trim()) add.mutate(); }}><label htmlFor="nueva-tarea" className="visually-hidden">Nueva tarea</label><input id="nueva-tarea" className="form-control" maxLength={250} placeholder="Escribí una tarea pendiente" required value={task} onChange={event => { setTask(event.target.value); }}/><button className="btn btn-primary" disabled={add.isPending}><Plus size={16}/> Agregar</button></form>
          {error && <p role="alert" className="p-3 text-danger">{error.message}</p>}
          <div className="checklist-list" tabIndex={0} role="region" aria-label="Lista de tareas">{checklist.data?.map(item => <div key={item.id} className={`checklist-item ${item.completed ? "completed" : ""}`}><button className="checklist-toggle" aria-label="Alternar tarea" onClick={() => { toggle.mutate(item.id); }}>{item.completed ? <CheckCircle2 size={21}/> : <Circle size={21}/>}</button><span><strong>{item.description}</strong><small>{item.completed ? "Completada" : `Creada el ${new Date(item.created_at).toLocaleDateString("es-AR")}`}</small></span><button className="checklist-delete" aria-label="Eliminar tarea" onClick={() => { if (window.confirm("¿Eliminar esta tarea?")) remove.mutate(item.id); }}><Trash2 size={16}/></button></div>)}
          {checklist.isPending && <p role="status" className="p-3">Cargando tareas…</p>}
          {!checklist.isPending && !checklist.isError && !checklist.data.length && <div className="checklist-empty"><CheckCircle2 size={25}/><div><strong>Sin tareas pendientes</strong><span>Agregá recordatorios para organizar tu jornada.</span></div></div>}</div>
        </section>
        <CalendarPanel year={year} month={month} events={data.calendar_events} onChange={changeMonth}/>
      </div>
    {theme?.canFilterCompany && <CompanyFilter simplified caption="Empleados"/>}
    <div className="row g-3 mt-1 dashboard-stats">
      {management && <Stat icon={<Users/>} label="Empleados activos" value={data.counts.active_employees ?? 0} to="/empleados" color="blue"/>}
      {!management && <Stat icon={<FileText/>} label="Documentos disponibles" value={data.counts.received_documents} to="/documentos" color="blue"/>}
      {management && <Stat icon={<CalendarCheck/>} label="Vacaciones pendientes de revisar" value={data.counts.pending_vacations} to="/vacaciones?vista=gestion" color="green"/>}
      <Stat icon={<FileText/>} label="Licencias pendientes" value={data.counts.pending_licenses} to={management?"/licencias?vista=gestion":"/licencias"} color="amber"/>
      {!management && <><Stat icon={<CalendarCheck/>} label="Vacaciones pendientes" value={data.counts.pending_vacations} to="/vacaciones" color="green"/><Stat icon={<ReceiptText/>} label="Recibos pendientes" value={data.counts.pending_receipts} to="/recibos" color="violet"/></>}
      {management && <Stat icon={<Inbox/>} label="Documentos recibidos" value={data.counts.received_documents} to="/documentos" color="violet"/>}
    </div>
    <div className="row g-3 mt-1 dashboard-people-dates">
      <PeopleDatesPanels data={data}/>
      <div className="col-12"><section className="card no-hover dashboard-panel h-100"><div className="card-header d-flex justify-content-between align-items-center"><div><h2>Próximas fechas importantes</h2><p>Feriados y noticias vinculadas a una fecha</p></div><a href="#calendario">Ver calendario</a></div><div className="activity-list" tabIndex={0} role="region" aria-label="Lista de fechas importantes">{data.upcoming_events.map(item => <div key={item.kind + item.date + item.title} className="activity-row"><span className="activity-file"><CalendarCheck size={18}/></span><span className="activity-main"><strong>{item.title}</strong><small>{dateLabel(item.date)} · {item.kind === "holiday" ? "Fecha oficial" : "Noticia importante"}</small></span></div>)}{!data.upcoming_events.length && <Empty icon={<CalendarCheck/>} title="Sin fechas próximas" detail="Las fechas importantes aparecerán aquí."/>}</div></section></div>
    </div>
    {sanctions.data && sanctions.data.length > 0 && <section className="employee-sanctions mt-4"><div className="employee-sanctions-heading"><div><span className="eyebrow">COMUNICACIÓN DE RR. HH.</span><h2>Sanciones vigentes</h2></div></div><div className="employee-sanctions-list" tabIndex={0} role="region" aria-label="Lista de sanciones vigentes">{sanctions.data.map(item => <article key={item.id} className="employee-sanction-item"><div className="employee-sanction-main"><strong>{item.employee_name} · {item.kind}</strong><p>{item.reason}</p></div></article>)}</div></section>}
  </div>;
}

function Stat({icon, label, value, to, color}: {icon: ReactNode; label: string; value: number; to: string; color: string}) {
  return <div className="col-6 col-xl-3"><Link to={to} className="stat-link d-block h-100" aria-label={`${label}: ${String(value)}`}><article className="card dashboard-stat no-hover h-100"><div className="card-body"><span className={`stat-icon ${color}`}>{icon}</span><div><small>{label}</small><strong>{value}</strong></div><ArrowUpRight className="stat-arrow" size={14}/></div></article></Link></div>;
}
function Empty({icon, title, detail}: {icon: ReactNode; title: string; detail: string}) {
  return <div className="empty-dashboard">{icon}<strong>{title}</strong><span>{detail}</span></div>;
}
const calendarKinds=[['birthday','birthday-dot','Cumpleaños'],['holiday','holiday-dot','Feriado'],['news','news-dot','Noticias'],['vacation','vacation-dot','Vacaciones'],['leave','leave-dot','Licencias']] as const;
function CalendarPanel({year, month, events: allEvents, onChange}: {year: number; month: number; events: DashboardOverview["calendar_events"]; onChange: (step: number) => void}) {
  const events=allEvents.filter(item=>item.kind!=='work_anniversary');
  const [selectedDate,setSelectedDate]=useState<string>();
  const offset = (new Date(year,month-1,1).getDay()+6)%7;
  const days = new Date(year,month,0).getDate();
  const cells = Array.from({length: Math.ceil((offset+days)/7)*7}, (_,index) => index < offset || index >= offset+days ? null : index-offset+1);
  const today = new Date().toLocaleDateString("sv-SE");
  const selectedEvents=events.filter(item=>item.date===selectedDate);
  return <section id="calendario" className="card no-hover dashboard-calendar" aria-labelledby="calendar-title"><div className="card-header calendar-heading"><div><h2 id="calendar-title">Calendario</h2><p>Fechas importantes del mes</p></div><div className="calendar-navigation"><button className="btn btn-sm" aria-label="Mes anterior" onClick={() => { onChange(-1); }}><ChevronLeft size={14}/></button><strong>{months[month-1]} {year}</strong><button className="btn btn-sm" aria-label="Mes siguiente" onClick={() => { onChange(1); }}><ChevronRight size={14}/></button></div></div><div className="calendar-wrap"><div className="calendar-grid calendar-weekdays">{["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(day => <span key={day}>{day}</span>)}</div><div className="calendar-grid calendar-days">{cells.map((day,index) => {
    const date = day ? `${String(year)}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}` : "";
    const items = events.filter(item => item.date === date);
    return <div key={index} className={`calendar-day ${!day ? "empty" : ""} ${date === today ? "today" : ""} ${items.some(item=>item.kind==="holiday") ? "holiday" : ""}`} tabIndex={items.length ? 0 : undefined} role={items.length?'button':undefined} aria-label={items.length?`${String(day)} de ${months[month-1]??''} de ${String(year)}: ${String(items.length)} eventos`:undefined} aria-pressed={items.length?selectedDate===date:undefined} onClick={()=>{if(items.length)setSelectedDate(date);}} onKeyDown={event=>{if(items.length&&(event.key==='Enter'||event.key===' ')){event.preventDefault();setSelectedDate(date);}}}><span>{day}</span><div className="calendar-markers">{calendarKinds.filter(([kind])=>items.some(item=>item.kind===kind)).map(([kind,style])=><i key={kind} className={style}/>)}</div>{items.length > 0 && <div className="calendar-tooltip">{items.map((item,i)=><span key={i}>{item.title}</span>)}</div>}</div>;
  })}</div><div className="calendar-legend">{calendarKinds.filter(([kind])=>kind!=='vacation'&&kind!=='leave'||events.some(item=>item.kind===kind)).map(([kind,style,label])=><span key={kind}><i className={style}/>{label}</span>)}<span><i className="today-dot"/>Hoy</span></div>
    {selectedEvents.length>0&&selectedDate&&<section className="calendar-event-detail" aria-label="Eventos del día"><div className="calendar-event-detail-heading"><h3>{dateLabel(selectedDate)}</h3><button type="button" className="btn btn-sm" onClick={()=>{setSelectedDate(undefined);}}>Cerrar eventos</button></div><ul>{selectedEvents.map((item,index)=><li key={index}><span className="calendar-event-kind">{calendarKinds.find(([kind])=>kind===item.kind)?.[2]??'Evento'}</span>{item.url&&item.url.startsWith('/')&&!item.url.startsWith('//')?<Link to={item.url}>{item.title}<ArrowRight size={14}/></Link>:<span>{item.title}</span>}</li>)}</ul></section>}
    </div></section>;
}

