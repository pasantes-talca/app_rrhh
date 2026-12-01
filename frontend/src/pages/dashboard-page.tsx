import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ArrowUpRight, CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock3, FileText, Gift, Inbox, Megaphone, Plus, ReceiptText, Send, Trash2, Upload, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { createChecklistTask, deleteChecklistTask, getActiveSanctions, getChecklist, getDashboard, getFeaturedNews, toggleChecklistTask, type DashboardOverview } from "../api/rrhh";

const months = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const dateLabel = (value: string) => new Date(value + "T12:00:00").toLocaleDateString("es-AR");
type ActivityItem = { id: number; name: string; detail: string; status: string | null };

export function DashboardPage() {
  const theme = useOutletContext<{darkMode: boolean} | undefined>();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const client = useQueryClient();
  const overview = useQuery({ queryKey: ["dashboard", year, month], queryFn: () => getDashboard(year, month) });
  const news = useQuery({ queryKey: ["featured-news"], queryFn: getFeaturedNews });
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
  const featured = news.data?.[0];
  const error = add.error ?? toggle.error ?? remove.error;
  return <div className="original-dashboard" data-theme={theme?.darkMode ? "dark" : "light"}>
    <header className="dashboard-welcome">
      <div><span className="eyebrow">{management ? "ADMINISTRACIÓN" : "MI ESPACIO"}</span><h1>Buen día, {data.name}</h1><p>{now.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · {management ? "Este es el resumen de hoy." : "Todo lo importante, en un solo lugar."}</p></div>
      {management ? <div className="d-flex gap-2"><Link className="btn btn-outline-primary" to="/empleados"><Users size={16}/> Empleados</Link><Link className="btn btn-primary" to="/documentos"><Upload size={16}/> Subir documento</Link></div> : <Link className="btn btn-primary" to="/documentos?enviar=1"><Send size={16}/> Enviar a RR. HH.</Link>}
    </header>
    {data.birthday_today && <section className="birthday-greeting"><span className="birthday-greeting-icon"><Gift/></span><div><span className="eyebrow">UN DÍA ESPECIAL</span><h2>¡Feliz cumpleaños, {data.name}!</h2><p>Todo el equipo de Talca te desea un hermoso día, lleno de alegría y buenos momentos.</p></div></section>}
    {data.counts.pending_receipts > 0 && <Link to="/recibos" className={`receipt-dashboard-alert ${management ? "" : "employee"}`}><span><ReceiptText size={22}/></span><div><strong>{management ? `${String(data.counts.pending_receipts)} recibos pendientes de confirmación` : "Tenés un recibo pendiente de confirmación"}</strong><small>{management ? "Consultá quiénes todavía deben revisar su recibo." : "Firmalo verificando tu identidad para poder visualizarlo."}</small></div><ArrowRight size={18}/></Link>}
    <section className="dashboard-news-featured" aria-labelledby="dashboard-news-heading">
      <div className="section-label d-flex justify-content-between align-items-end"><div><span className="eyebrow">{management ? "COMUNICACIONES INTERNAS" : "LO MÁS IMPORTANTE"}</span><h2 id="dashboard-news-heading">Novedades</h2><p>{management ? "Las mismas noticias publicadas para el personal" : "Últimas comunicaciones de la empresa"}</p></div><Link to="/noticias">{management ? "Ver muro" : "Ver todas las noticias"} <ArrowRight size={12}/></Link></div>
      {featured ? <><Link to="/noticias" className="text-decoration-none"><article className="dashboard-news-hero"><div className={`dashboard-news-hero-image ${featured.has_image ? "" : "no-image"}`}>{featured.has_image ? <img src={`/api/v1/news/${String(featured.id)}/image`} alt={featured.title} style={{width: "100%", height: "100%", objectFit: "contain"}}/> : <Megaphone size={52}/>}</div><div className="dashboard-news-hero-content"><span className="dashboard-news-meta">COMUNICADO DE RR. HH. · {featured.published_at ? new Date(featured.published_at).toLocaleDateString("es-AR") : "HOY"}</span><h3>{featured.title}</h3><p>{featured.content.slice(0,280)}</p><span className="dashboard-news-cta">Leer noticia completa <ArrowRight size={12}/></span></div></article></Link>{news.data && news.data.length > 1 && <div className="dashboard-news-secondary-list">{news.data.slice(1).map(item => <Link key={item.id} to="/noticias"><span><small>{item.published_at ? new Date(item.published_at).toLocaleDateString("es-AR") : ""}</small><strong>{item.title}</strong></span><span>Leer también <ArrowRight size={12}/></span></Link>)}</div>}</> : <div className="dashboard-news-empty"><Megaphone/><div><strong>Sin anuncios recientes</strong><span>Las noticias anteriores siguen disponibles desde “Ver todas las noticias”.</span></div></div>}
    </section>
    <div className="row g-3 dashboard-stats">
      {management && <Stat icon={<Users/>} label="Empleados activos" value={data.counts.active_employees ?? 0} to="/empleados" color="blue"/>}
      {!management && <Stat icon={<FileText/>} label="Documentos disponibles" value={data.counts.received_documents} to="/documentos" color="blue"/>}
      <Stat icon={<CalendarCheck/>} label="Licencias pendientes" value={data.counts.pending_licenses} to="/licencias" color="green"/>
      {management && <><Stat icon={<Clock3/>} label="Horas extra por revisar" value={data.counts.pending_overtime} to="/horas-extra" color="amber"/><Stat icon={<Inbox/>} label="Documentos recibidos" value={data.counts.received_documents} to="/documentos" color="violet"/></>}
    </div>
    {management ? <>
      <div className="dashboard-tools-grid mt-4">
        <section id="mi-checklist" className="card no-hover rrhh-checklist"><div className="card-header"><div><h2>Mi checklist</h2><p>Tu lista personal de tareas</p></div><span className="panel-count">{checklist.data?.filter(item => !item.completed).length ?? 0}</span></div>
          <form className="checklist-add" onSubmit={event => { event.preventDefault(); if (task.trim()) add.mutate(); }}><label htmlFor="nueva-tarea" className="visually-hidden">Nueva tarea</label><input id="nueva-tarea" className="form-control" maxLength={250} placeholder="Escribí una tarea pendiente" required value={task} onChange={event => { setTask(event.target.value); }}/><button className="btn btn-primary" disabled={add.isPending}><Plus size={16}/> Agregar</button></form>
          {error && <p role="alert" className="p-3 text-danger">{error.message}</p>}
          <div className="checklist-list">{checklist.data?.map(item => <div key={item.id} className={`checklist-item ${item.completed ? "completed" : ""}`}><button className="checklist-toggle" aria-label="Alternar tarea" onClick={() => { toggle.mutate(item.id); }}>{item.completed ? <CheckCircle2 size={21}/> : <Circle size={21}/>}</button><span><strong>{item.description}</strong><small>{item.completed ? "Completada" : `Creada el ${new Date(item.created_at).toLocaleDateString("es-AR")}`}</small></span><button className="checklist-delete" aria-label="Eliminar tarea" onClick={() => { if (window.confirm("¿Eliminar esta tarea?")) remove.mutate(item.id); }}><Trash2 size={16}/></button></div>)}
          {!checklist.data?.length && <div className="checklist-empty"><CheckCircle2 size={25}/><div><strong>Sin tareas pendientes</strong><span>Agregá recordatorios para organizar tu jornada.</span></div></div>}</div>
        </section>
        <CalendarPanel year={year} month={month} events={data.calendar_events} onChange={changeMonth}/>
      </div>
      <div className="row g-3 mt-1">
        <div className="col-xl-4"><ActivityPanel title="Licencias pendientes" subtitle="Solicitudes que necesitan revisión" to="/licencias" rows={data.recent_licenses} empty="No hay licencias pendientes." icon={<CalendarCheck/>}/></div>
        <div className="col-xl-4"><ActivityPanel title="Horas extra pendientes" subtitle="Registros que necesitan revisión" to="/horas-extra" rows={data.recent_overtime} empty="No hay horas extra pendientes." icon={<Clock3/>}/></div>
        <div className="col-xl-4"><ActivityPanel title="Documentos recibidos" subtitle="Enviados por empleados a RR. HH." to="/documentos" rows={data.recent_documents} empty="Los envíos de empleados aparecerán aquí." icon={<Inbox/>}/></div>
      </div>
    </> : <div className="row g-3 mt-4"><div className="col-xl-6"><ActivityPanel title="Mis licencias" subtitle="Últimas solicitudes y su estado" to="/licencias" rows={data.recent_licenses} empty="Todavía no registraste licencias." icon={<CalendarCheck/>}/></div><div className="col-xl-6"><ActivityPanel title="Documentos recientes" subtitle="Archivos compartidos por RR. HH." to="/documentos" rows={data.recent_documents} empty="Los archivos compartidos aparecerán aquí." icon={<FileText/>}/></div></div>}
    <div className="row g-3 mt-1">
      <div className={management ? "col-12" : "col-xl-6"}><section className="card no-hover dashboard-panel h-100"><div className="card-header d-flex justify-content-between align-items-center"><div><h2>Próximos cumpleaños</h2><p>Personas que cumplen años en los próximos 30 días</p></div><span className="panel-count">{data.birthdays.length}</span></div>{management && data.missing_birth_dates > 0 && <Link className="data-warning" to="/empleados">{data.missing_birth_dates} empleados no tienen fecha de nacimiento cargada.</Link>}<div className="activity-list">{data.birthdays.map(item => <div key={item.employee_name + item.date} className="activity-row"><span className="activity-avatar birthday-avatar"><Gift/></span><span className="activity-main"><strong>{item.employee_name}</strong><small>{dateLabel(item.date)} · Cumple {item.age} años</small></span><span className="days-away">{item.days === 0 ? "Hoy" : item.days === 1 ? "Mañana" : `En ${String(item.days)} días`}</span></div>)}{data.birthdays.length === 0 && <Empty icon={<Gift/>} title="Sin cumpleaños próximos" detail="No hay fechas registradas dentro de los próximos 30 días."/>}</div></section></div>
      <div className={management ? "col-12" : "col-xl-6"}><section className="card no-hover dashboard-panel h-100"><div className="card-header d-flex justify-content-between align-items-center"><div><h2>Próximas fechas importantes</h2><p>Feriados y noticias vinculadas a una fecha</p></div><Link to="/fechas-importantes">Ver calendario</Link></div><div className="activity-list">{data.upcoming_events.map(item => <div key={item.kind + item.date + item.title} className="activity-row"><span className="activity-file"><CalendarCheck size={18}/></span><span className="activity-main"><strong>{item.title}</strong><small>{dateLabel(item.date)} · {item.kind === "holiday" ? "Fecha oficial" : "Noticia importante"}</small></span></div>)}{!data.upcoming_events.length && <Empty icon={<CalendarCheck/>} title="Sin fechas próximas" detail="Las fechas importantes aparecerán aquí."/>}</div></section></div>
    </div>
    {sanctions.data && sanctions.data.length > 0 && <section className="employee-sanctions mt-4"><div className="employee-sanctions-heading"><div><span className="eyebrow">COMUNICACIÓN DE RR. HH.</span><h2>Sanciones vigentes</h2></div></div><div className="employee-sanctions-list">{sanctions.data.map(item => <article key={item.id} className="employee-sanction-item"><div className="employee-sanction-main"><strong>{item.employee_name} · {item.kind}</strong><p>{item.reason}</p></div></article>)}</div></section>}
    {management && <section className="mt-4"><div className="section-label"><h2>Accesos rápidos</h2></div><div className="quick-actions"><Link to="/empleados"><Users/>Empleados</Link><Link to="/licencias"><CalendarCheck/>Licencias</Link><Link to="/horas-extra"><Clock3/>Horas extra</Link><Link to="/documentos"><FileText/>Legajos</Link><Link to="/noticias"><Megaphone/>Noticias</Link></div></section>}
    {!management && <div className="mt-4"><CalendarPanel year={year} month={month} events={data.calendar_events} onChange={changeMonth}/></div>}
  </div>;
}

function Stat({icon, label, value, to, color}: {icon: ReactNode; label: string; value: number; to: string; color: string}) {
  return <div className="col-6 col-xl-3"><Link to={to} className="stat-link"><article className="card dashboard-stat no-hover"><div className="card-body"><span className={`stat-icon ${color}`}>{icon}</span><div><small>{label}</small><strong>{value}</strong></div><ArrowUpRight className="stat-arrow" size={14}/></div></article></Link></div>;
}
function Empty({icon, title, detail}: {icon: ReactNode; title: string; detail: string}) {
  return <div className="empty-dashboard">{icon}<strong>{title}</strong><span>{detail}</span></div>;
}
function ActivityPanel({title, subtitle, to, rows, empty, icon}: {title: string; subtitle: string; to: string; rows: ActivityItem[]; empty: string; icon: ReactNode}) {
  return <section className="card no-hover dashboard-panel h-100"><div className="card-header d-flex justify-content-between align-items-center"><div><h2>{title}</h2><p>{subtitle}</p></div><Link to={to}>Ver todas</Link></div><div className="activity-list">{rows.map(item => <Link key={item.id} className="activity-row" to={to}><span className="activity-file">{icon}</span><span className="activity-main"><strong>{item.name}</strong><small>{item.detail}</small></span>{item.status === "Pendiente" && <span className="badge bg-warning-subtle text-warning-emphasis">Pendiente</span>}<ChevronRight size={12}/></Link>)}{rows.length === 0 && <Empty icon={icon} title="Todo al día" detail={empty}/>}</div></section>;
}
function CalendarPanel({year, month, events, onChange}: {year: number; month: number; events: DashboardOverview["calendar_events"]; onChange: (step: number) => void}) {
  const offset = (new Date(year,month-1,1).getDay()+6)%7;
  const days = new Date(year,month,0).getDate();
  const cells = Array.from({length: Math.ceil((offset+days)/7)*7}, (_,index) => index < offset || index >= offset+days ? null : index-offset+1);
  const today = new Date().toLocaleDateString("sv-SE");
  return <section className="card no-hover dashboard-calendar" aria-labelledby="calendar-title"><div className="card-header calendar-heading"><div><h2 id="calendar-title">Calendario</h2><p>Fechas importantes del mes</p></div><div className="calendar-navigation"><button className="btn btn-sm" aria-label="Mes anterior" onClick={() => { onChange(-1); }}><ChevronLeft size={14}/></button><strong>{months[month-1]} {year}</strong><button className="btn btn-sm" aria-label="Mes siguiente" onClick={() => { onChange(1); }}><ChevronRight size={14}/></button></div></div><div className="calendar-wrap"><div className="calendar-grid calendar-weekdays">{["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(day => <span key={day}>{day}</span>)}</div><div className="calendar-grid calendar-days">{cells.map((day,index) => {
    const date = day ? `${String(year)}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}` : "";
    const items = events.filter(item => item.date === date);
    return <div key={index} className={`calendar-day ${!day ? "empty" : ""} ${date === today ? "today" : ""} ${items.some(item=>item.kind==="holiday") ? "holiday" : ""}`} tabIndex={items.length ? 0 : undefined}><span>{day}</span><div className="calendar-markers">{["birthday","holiday","news"].filter(kind=>items.some(item=>item.kind===kind)).map(kind=><i key={kind} className={kind==="birthday" ? "birthday-dot" : kind==="holiday" ? "holiday-dot" : "news-dot"}/>)}</div>{items.length > 0 && <div className="calendar-tooltip">{items.map((item,i)=><span key={i}>{item.title}</span>)}</div>}</div>;
  })}</div><div className="calendar-legend"><span><i className="birthday-dot"/>Cumpleaños</span><span><i className="holiday-dot"/>Feriado</span><span><i className="news-dot"/>Noticia importante</span><span><i className="today-dot"/>Hoy</span></div></div></section>;
}

