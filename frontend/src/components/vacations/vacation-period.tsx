import type {VacationPlan} from '../../api/vacations-registration';

const dateLabel=(value:string)=>value.split('-').reverse().join('/');
export function VacationPeriodInfo({plan,loading,error}:{plan?:VacationPlan|undefined;loading:boolean;error?:Error|null|undefined}){
  if(error)return <p role="alert" className="text-sm text-talca-600">{error.message}</p>;
  if(loading)return <p role="status" className="text-sm text-neutral-500">Calculando fechas y feriados inamovibles…</p>;
  if(!plan)return <p className="text-sm text-neutral-500">Seleccioná Desde y Hasta para calcular los días y la fecha de regreso. El período puede cruzar de año.</p>;
  return <div className="space-y-2 rounded-xl border p-4 text-sm" role="region" aria-label="Cálculo del período de vacaciones"><p><strong>{plan.days} días de saldo</strong> · {plan.holiday_days} feriados inamovibles adicionados.</p><p>Último día de vacaciones: <strong>{dateLabel(plan.date_to)}</strong>. Regreso: <strong>{dateLabel(plan.return_date)}</strong>.</p><p>Se descuenta del saldo de {plan.balance_year}. Los sábados y domingos siguen contando como días corridos.</p>{plan.holidays.length>0&&<ul className="list-disc pl-5">{plan.holidays.map(day=><li key={day.date}>{dateLabel(day.date)} · {day.name}</li>)}</ul>}<p className="text-xs text-neutral-500">Solo se adicionan feriados nacionales inamovibles. {plan.sources.some(source=>source.kind==='statutory')?'Para los años sin calendario oficial disponible se aplican las fechas recurrentes de la Ley 27.399. ':''}<a href="https://www.argentina.gob.ar/feriados" target="_blank" rel="noreferrer" className="underline">Fuente: Argentina.gob.ar</a></p></div>;
}
