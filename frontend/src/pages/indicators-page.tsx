import { SearchableSelect } from '../components/ui/searchable-select';
import { SectionCompanyFilter } from "../components/common/section-company-filter";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useState } from "react";
import { getAbsenceIndicators, getOvertimeIndicators } from "../api/rrhh";
import { getIndicatorTrend, getVacationIndicators } from "../api/indicators";

type Series = { labels: string[]; values: number[] };
function Chart({ title, series, horizontal = false }: { title: string; series: Series; horizontal?: boolean }) {
  const rows = series.labels.map((name, index) => ({ name, value: series.values[index] ?? 0 }));
  return <article className="min-w-0 rounded-2xl border bg-white p-5 shadow-sm"><h2 className="mb-4 font-black">{title}</h2>
    {rows.length ? <div className="h-80 min-w-0" role="img" aria-label={title}>
      <ResponsiveContainer width="100%" height="100%"><BarChart data={rows} layout={horizontal ? "vertical" : "horizontal"}>
        <CartesianGrid strokeDasharray="3 3" stroke="#a3a3a3"/>
        {horizontal ? <><XAxis type="number"/><YAxis type="category" dataKey="name" width={130}/></> : <><XAxis dataKey="name"/><YAxis/></>}
        <Tooltip/><Bar dataKey="value" name="Valor" fill="#ed1c24" radius={4}/>
      </BarChart></ResponsiveContainer></div> : <p className="grid h-80 place-items-center text-sm text-neutral-500">Sin registros para estos filtros.</p>}
    <details className="mt-3 text-sm"><summary className="cursor-pointer">Ver datos del gráfico</summary><ul className="mt-2 space-y-1">{rows.map((row, index) => <li key={index}>{row.name}: {row.value.toLocaleString("es-AR")}</li>)}</ul></details>
  </article>;
}
function Metrics({ items }: { items: [string, string | number][] }) {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map(([label, value]) => <article key={label} className="rounded-2xl border bg-white p-5"><p className="text-sm text-neutral-500">{label}</p><p className="mt-2 text-3xl font-black">{value}</p></article>)}</div>;
}

export function IndicatorsPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [plant, setPlant] = useState("");
  const [view, setView] = useState<"absence" | "trend" | "vacations" | "overtime">("absence");
  const absence = useQuery({ queryKey: ["absence-indicators", year, month, plant], queryFn: () => getAbsenceIndicators(year, month, plant), enabled: view === "absence" });
  const trend = useQuery({ queryKey: ["indicator-trend", year, plant], queryFn: () => getIndicatorTrend(year, plant), enabled: view === "trend" });
  const vacations = useQuery({ queryKey: ["vacation-indicators", year, month, plant], queryFn: () => getVacationIndicators(year, month, plant), enabled: view === "vacations" });
  const overtime = useQuery({queryKey:["overtime-indicators", year, month],queryFn:() => getOvertimeIndicators(year,month),enabled:view === "overtime"});
  const current = view === "absence" ? absence : view === "trend" ? trend : view === "overtime" ? overtime : vacations;
  const data = absence.data;
  const vacation = vacations.data;
  return <section className="mx-auto max-w-7xl space-y-6">
    <header><p className="text-xs font-black uppercase tracking-widest text-talca-500">Gestión</p><h1 className="mt-2 text-3xl font-black">Indicadores</h1><p className="mt-2 text-neutral-500">Información consolidada de Recursos Humanos.</p></header>
    <SectionCompanyFilter/>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Vista de indicadores">{([["absence", "Ausentismo"], ["overtime", "Horas extra"], ["vacations", "Vacaciones"]] as const).map(([key, label]) => <button key={key} type="button" aria-pressed={view === key || key === "absence" && view === "trend"} onClick={() => { setView(key); }} className={"rounded-xl border px-4 py-3 font-semibold " + (view === key || key === "absence" && view === "trend" ? "bg-talca-500 text-white" : "bg-white")}>{label}</button>)}</div>
    {(view === "absence" || view === "trend") && <div className="flex gap-3" role="group" aria-label="Detalle de ausentismo"><button type="button" className="rounded-xl border bg-white px-4 py-2 text-sm" aria-pressed={view === "absence"} onClick={()=>{setView("absence");}}>Resumen del período</button><button type="button" className="rounded-xl border bg-white px-4 py-2 text-sm" aria-pressed={view === "trend"} onClick={()=>{setView("trend");}}>Tendencia anual</button></div>}
    <div className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-3">
      <label className="text-sm font-semibold">Año<input aria-label="Año" type="number" min={2000} max={2200} value={year} onChange={e => { const value = Number(e.target.value); if (value >= 2000 && value <= 2200) setYear(value); }} className="mt-2 w-full rounded-xl border p-3"/></label>
      <label className="text-sm font-semibold">Mes<SearchableSelect aria-label="Mes" disabled={view === "trend"} value={month} onChange={e => { setMonth(Number(e.target.value)); }} className="mt-2 w-full rounded-xl border bg-white p-3"><option value={0}>Todo el año</option>{Array.from({ length: 12 }, (_, index) => <option key={index} value={index + 1}>{new Date(2026, index, 1).toLocaleDateString("es-AR", {month:"long"})}</option>)}</SearchableSelect></label>
      <label className="text-sm font-semibold">Planta<input aria-label="Planta" disabled={view === "overtime"} value={plant} maxLength={150} placeholder={view === "overtime" ? "Usar los filtros de empresa y región" : "Todas las plantas"} onChange={e => { setPlant(e.target.value); }} className="mt-2 w-full rounded-xl border p-3"/></label>
    </div>
    {current.isLoading && <p role="status">Cargando indicadores…</p>}
    {current.isError && <p role="alert" className="rounded-xl bg-talca-50 p-4 text-talca-600">{current.error.message}</p>}
    {view === "overtime" && overtime.data && <><Metrics items={[["Horas registradas", overtime.data.hours], ["Personas", overtime.data.employees], ["Registros", overtime.data.records]]}/><p role="status" className="rounded-xl border p-4 text-sm">{overtime.data.notice}</p><div className="grid gap-5 lg:grid-cols-2"><Chart title="Horas por región" series={{labels:Object.keys(overtime.data.by_region).map(key => key === "cuyo" ? "Cuyo" : key === "salta" ? "Salta" : "Sin región"),values:Object.values(overtime.data.by_region)}}/><Chart title="Horas por sector" horizontal series={{labels:Object.keys(overtime.data.by_sector),values:Object.values(overtime.data.by_sector)}}/></div></>}
    {view === "absence" && data && <>
      <Metrics items={[["Empleados activos", data.active_employees], ["Con ausencias", data.absent_employees], ["Días hábiles", data.absent_workdays], ["Tasa de ausentismo", data.rate.toFixed(2) + "%"], ["Injustificadas", data.unjustified_days], ["Promedio por persona", data.average_per_absent_employee.toFixed(1)]]}/>
      <div className="grid gap-5 lg:grid-cols-2"><Chart title="Ausencias por categoría" series={data.categories}/><Chart title="Empleados con más días de ausencia" series={data.people} horizontal/><Chart title="Tasa de ausentismo por área (%)" series={data.areas} horizontal/><Chart title="Ausencias por día de la semana" series={data.weekdays}/></div>
      <div className="overflow-x-auto rounded-2xl border bg-white"><table className="w-full text-left text-sm"><caption className="p-4 text-left font-bold">Registros del período</caption><thead><tr>{["Empleado", "Categoría", "Desde", "Hasta", "Días calendario"].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{data.detail.map(row => <tr key={row.id} className="border-t"><td className="p-3">{row.employee_name}</td><td className="p-3">{row.category}</td><td className="p-3">{row.date_from}</td><td className="p-3">{row.date_to}</td><td className="p-3">{row.calendar_days}</td></tr>)}</tbody></table></div>
    </>}
    {view === "trend" && trend.data && <div className="grid gap-5 lg:grid-cols-2"><Chart title="Días hábiles de ausencia por mes" series={{ labels: trend.data.labels, values: trend.data.days }}/><Chart title="Tasa de ausentismo mensual (%)" series={{ labels: trend.data.labels, values: trend.data.rates }}/>
      <div className="overflow-x-auto rounded-2xl border bg-white p-5 lg:col-span-2"><h2 className="mb-4 font-bold">Ausencias por mes y día de la semana</h2><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Mes</th>{trend.data.weekdays.map(day => <th className="p-2" key={day}>{day}</th>)}</tr></thead><tbody>{trend.data.heatmap.map((row, i) => <tr key={i} className="border-t"><th className="p-2">{trend.data.labels[i]}</th>{row.map((value, j) => <td key={j} className="p-2" style={{ backgroundColor: value ? "rgba(237,28,36," + Math.min(0.1 + value / 100, 0.6).toString() + ")" : undefined }}>{value}</td>)}</tr>)}</tbody></table></div>
    </div>}
    {view === "vacations" && vacation && <><Metrics items={[["Personas con vacaciones", vacation.personas], ["Dotación del período", vacation.dotacion], ["Porcentaje de dotación", vacation.porcentaje.toFixed(2) + "%"]]}/><div className="grid gap-5 lg:grid-cols-2"><Chart title="Personas de vacaciones por área" series={vacation.areas_personas} horizontal/><Chart title="Porcentaje de vacaciones por área" series={vacation.areas_porcentaje} horizontal/></div><div className="overflow-x-auto rounded-2xl border bg-white"><table className="w-full text-left text-sm"><caption className="p-4 text-left font-bold">Histórico de vacaciones del período</caption><thead><tr>{["Empleado", "Legajo", "Área", "Desde", "Hasta", "Días"].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead><tbody>{vacation.detalle.map((row, i) => <tr key={i} className="border-t">{[row.nombre, row.legajo, row.area, row.desde, row.hasta, row.dias].map((value, j) => <td key={j} className="p-3">{value}</td>)}</tr>)}</tbody></table></div></>}
  </section>;
}

