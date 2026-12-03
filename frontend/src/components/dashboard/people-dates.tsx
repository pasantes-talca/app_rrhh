import { BriefcaseBusiness, Gift } from "lucide-react";
import { Link } from "react-router-dom";
import type { DashboardOverview } from "../../api/rrhh";

const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("es-AR", { day: "numeric", month: "long" });
const daysLabel = (days: number) => days === 0 ? "Hoy" : days === 1 ? "Mañana" : `En ${String(days)} días`;

export function PeopleDatesPanels({ data }: { data: DashboardOverview }) {
  const anniversaries = data.work_anniversaries;
  return <>
    <div className="col-xl-6"><section className="card no-hover dashboard-panel people-dates-panel" aria-label="Cumpleaños personales">
      <div className="card-header d-flex justify-content-between align-items-center"><div><h2>Próximos cumpleaños personales</h2><p>Según la fecha de nacimiento · próximos 30 días</p></div><span className="panel-count">{data.birthdays.length}</span></div>
      {data.management && data.missing_birth_dates > 0 && <Link className="data-warning" to="/empleados">{data.missing_birth_dates} empleados no tienen fecha de nacimiento cargada.</Link>}
      {data.management && data.review_birth_dates > 0 && <Link className="data-warning" to="/empleados">{data.review_birth_dates} fechas de nacimiento requieren revisión y no se publican como cumpleaños. Revisá fechas iguales o posteriores al ingreso, futuras o con valor 01/01/1900.</Link>}
      <div className="activity-list" tabIndex={0} role="region" aria-label="Lista de cumpleaños personales">{data.birthdays.map(item => <div key={item.employee_name + item.date} className="activity-row"><span className="activity-avatar birthday-avatar"><Gift/></span><span className="activity-main"><strong>{item.employee_name}</strong><small>{dateLabel(item.date)} · {item.age === null ? "Edad pendiente de verificar" : `Cumple ${String(item.age)} ${item.age === 1 ? "año" : "años"}`}</small></span><span className="days-away">{daysLabel(item.days)}</span></div>)}
        {data.birthdays.length === 0 && <div className="empty-dashboard"><Gift/><strong>Sin cumpleaños próximos</strong><span>No hay fechas de nacimiento confirmables dentro de los próximos 30 días.</span></div>}
      </div>
    </section></div>
    <div className="col-xl-6"><section className="card no-hover dashboard-panel people-dates-panel" aria-label="Aniversarios laborales">
      <div className="card-header d-flex justify-content-between align-items-center"><div><h2>Próximos aniversarios laborales</h2><p>Según la fecha de ingreso · próximos 30 días</p></div><span className="panel-count">{anniversaries.length}</span></div>
      {data.management && data.missing_start_dates > 0 && <Link className="data-warning" to="/empleados">{data.missing_start_dates} empleados no tienen fecha de ingreso cargada.</Link>}
      <div className="activity-list" tabIndex={0} role="region" aria-label="Lista de aniversarios laborales">{anniversaries.map(item => <div key={item.employee_id} className="activity-row"><span className="activity-file"><BriefcaseBusiness/></span><span className="activity-main"><strong>{item.employee_name}</strong><small>{dateLabel(item.date)} · Cumple {item.years} {item.years === 1 ? "año" : "años"} en la empresa</small></span><span className="days-away">{daysLabel(item.days)}</span></div>)}
        {anniversaries.length === 0 && <div className="empty-dashboard"><BriefcaseBusiness/><strong>Sin aniversarios laborales próximos</strong><span>No hay aniversarios de ingreso dentro de los próximos 30 días.</span></div>}
      </div>
    </section></div>
  </>;
}
