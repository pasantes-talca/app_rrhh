import { SectionCompanyFilter } from "../components/common/section-company-filter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarX2, Plus, Search, UserRoundX } from "lucide-react";
import { useState } from "react";
import { getAbsencePage } from "../api/rrhh";
import { useDebouncedValue } from "../hooks/use-debounced-value";
import { Button } from '../components/ui/button';
import { AbsenceEntry } from '../components/absence-entry';
import { SearchableSelect } from '../components/ui/searchable-select';

export function AbsencePage() {
  const [query, setQuery] = useState("");
  const client=useQueryClient();
  const [year,setYear]=useState(()=>Number(new Date().toLocaleDateString('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'}).slice(0,4)));
  const [page,setPage]=useState(1);
  const [open,setOpen]=useState(false);
  const [saved,setSaved]=useState(false);
  const search = useDebouncedValue(query);
  const result = useQuery({ queryKey: ["absence", search,year,page], queryFn: () => getAbsencePage(search,year,page), placeholderData: (previous) => previous });
  return <section className="mx-auto max-w-6xl space-y-7"><header className="flex flex-wrap items-center justify-between gap-4"><div><p className="mb-2 text-xs font-black uppercase tracking-[.2em] text-talca-500">Control</p><h1 className="text-3xl font-black">Ausentismo</h1><p className="mt-2 text-neutral-500">Registros consolidados del período seleccionado.</p></div>{result.data?.can_create&&!open&&<Button onClick={()=>{setOpen(true);setSaved(false);}}><Plus size={18}/>Cargar ausentismo</Button>}</header>
    <SectionCompanyFilter/>
    {open&&result.data?.can_create&&<AbsenceEntry onClose={()=>{setOpen(false);}} onSaved={date=>{setYear(Number(date.slice(0,4)));setQuery('');setPage(1);setOpen(false);setSaved(true);for(const key of ['absence','absence-indicators','indicator-trend','vacation-indicators'])void client.invalidateQueries({queryKey:[key]});}}/>}
    {saved&&<p role="status" className="rounded-xl border bg-white p-4 text-sm">Ausentismo guardado correctamente.</p>}
    <label className="flex items-center gap-3 text-sm font-semibold">Año del registro<SearchableSelect value={year} onChange={event=>{setYear(Number(event.target.value));setPage(1);}} className="w-28 rounded-xl border bg-white p-2">{Array.from({length:201},(_,index)=>2000+index).map(value=><option key={value} value={value}>{value}</option>)}</SearchableSelect></label>
    {result.data && <div className="grid gap-4 sm:grid-cols-3">{[{ label: "Registros", value: result.data.total_records, icon: CalendarX2 }, { label: "Personas", value: result.data.total_people, icon: UserRoundX }, { label: "Días calendario", value: result.data.total_days, icon: CalendarX2 }].map(({ label, value, icon: Icon }) => <article key={label} className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm"><Icon className="mb-4 size-6 text-talca-500"/><p className="text-sm text-neutral-500">{label}</p><p className="text-3xl font-black">{value}</p></article>)}</div>}
    <article className="rounded-2xl border border-neutral-200 bg-white shadow-sm"><div className="flex items-center gap-3 border-b border-neutral-200 p-5"><Search className="size-4 text-neutral-400"/><input aria-label="Buscar persona o legajo" value={query} onChange={(event) => { setQuery(event.target.value);setPage(1); }} placeholder="Buscar persona o legajo" className="w-full outline-none"/></div>{result.isError ? <p role="alert" className="p-8 text-talca-600">{result.error.message}</p> : result.isPending ? <p className="p-8 text-neutral-500">Cargando…</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-neutral-50 text-xs uppercase text-neutral-500"><tr><th className="p-4">Empleado</th><th className="p-4">Tipo de ausentismo</th><th className="p-4">Desde</th><th className="p-4">Hasta</th><th className="p-4">Días</th></tr></thead><tbody>{result.data.items.map((item) => <tr key={item.id} className="border-t border-neutral-100"><td className="p-4"><strong>{item.employee_name}</strong><small className="block text-neutral-500">Legajo {item.employee_number||'sin asignar'}</small></td><td className="p-4">{item.description}<small className="block text-neutral-500">{item.category}</small></td><td className="p-4">{item.date_from}</td><td className="p-4">{item.date_to}</td><td className="p-4 font-bold">{item.calendar_days}</td></tr>)}</tbody></table></div>}
    {result.data&&<footer className="flex items-center justify-between gap-3 border-t p-4 text-sm"><span>Página {page} de {Math.max(1,Math.ceil(result.data.total_records/result.data.page_size))}</span><div className="flex gap-2"><Button variant="outline" disabled={page<=1||result.isFetching} onClick={()=>{setPage(page-1);}}>Anterior</Button><Button variant="outline" disabled={page*result.data.page_size>=result.data.total_records||result.isFetching} onClick={()=>{setPage(page+1);}}>Siguiente</Button></div></footer>}</article>
  </section>;
}

