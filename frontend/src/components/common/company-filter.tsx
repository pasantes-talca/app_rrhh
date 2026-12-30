import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, CheckCheck, ChevronDown, LoaderCircle, MapPin, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { request, type RosterFilters } from "../../api/rrhh";
import { matchesOptionSearch } from '../../lib/option-search';

const schema = z.object({ selected: z.array(z.string()), companies: z.array(z.object({ value: z.string(), label: z.string() })),
  selected_plaza: z.string().default(""), plazas: z.array(z.object({value:z.string(),label:z.string()})).default([]),
  selected_plazas: z.array(z.string()).default([]),
});
type Selection = { companies?: string[]; plazas?: string[] };
async function load(roster=false) {
  const response = await request("/api/v1/company-scope?filter_version=plazas"+(roster?'&filter_context=roster':''));
  if (!response.ok) throw new Error("No fue posible cargar el filtro de empresas.");
  return schema.parse(await response.json());
}
async function select(selection: Selection) {
  const response = await request("/api/v1/company-scope", { method: "POST", body: JSON.stringify(selection) });
  if (!response.ok) throw new Error("No fue posible cambiar los filtros seleccionados.");
  return schema.parse(await response.json());
}

type Props = {roster?:{value:RosterFilters;onChange:(value:RosterFilters)=>void};compact?:boolean;simplified?:boolean;caption?:string};
export function CompanyFilter({roster,compact=false,simplified=false,caption='Empresa de los empleados'}:Props={}) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [draftPlazas, setDraftPlazas] = useState<string[] | null>(null);
  const [companySearch, setCompanySearch] = useState('');
  const [plazaSearch, setPlazaSearch] = useState('');
  const dropdown = useRef<HTMLDetailsElement>(null);
  const regionDropdown = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => { for (const ref of [dropdown, regionDropdown]) if (ref.current && !ref.current.contains(event.target as Node)) ref.current.open = false; };
    const escape = (event: KeyboardEvent) => { for (const ref of [dropdown, regionDropdown]) if (event.key === "Escape" && ref.current?.open) { ref.current.open = false; ref.current.querySelector("summary")?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, []);
  const query = useQuery({ queryKey: roster ? ["company-scope","roster"] : ["company-scope"], queryFn: () => load(Boolean(roster)) });
  const change = useMutation({ mutationFn: select, onMutate: async values => {
    if (values.companies) setDraft(values.companies);
    if (values.plazas !== undefined) setDraftPlazas(values.plazas);
    // Evitar que respuestas de la empresa anterior repueblen las consultas.
    await client.cancelQueries({ predicate: item => item.queryKey[0] !== "session" });
  }, onSuccess: async value => {
    client.setQueryData(["company-scope"], value);
    setDraft(null);
    setDraftPlazas(null);
    // Actualizar sin vaciar los datos: evita desmontar la pantalla y perder
    // el desplegable abierto, la búsqueda y los formularios sin guardar.
    // Las consultas inactivas también quedan obsoletas para la próxima visita.
    await client.invalidateQueries({ predicate: item => !["company-scope", "session"].includes(String(item.queryKey[0])) });
  }, onError: () => { setDraft(null); setDraftPlazas(null); } });
  const companies = query.data?.companies ?? [];
  const selected = roster?.value.companies ?? draft ?? query.data?.selected ?? [];
  const selectedPlazas = roster?.value.plazas ?? draftPlazas ?? query.data?.selected_plazas ?? [];
  const plazas = query.data?.plazas ?? [];
  const visibleCompanies = companies.filter(company => matchesOptionSearch(company.label, companySearch));
  const visiblePlazas = plazas.filter(plaza => matchesOptionSearch(plaza.label, plazaSearch));
  const choose = (values:Selection) => {if(roster)roster.onChange({...roster.value,...values});else change.mutate(values);};
  const chooseCompanies = (companies: string[]) => { choose({ companies }); };
  const disabled = !query.data || change.isPending;
  const labels = companies.filter(company => selected.includes(company.value)).map(company => company.label);
  const title = selected.length === 0 ? (companies.length === 1 ? companies[0]?.label ?? "Todas las empresas" : "Todas las empresas") : labels.join(", ");
  const shortTitle = selected.length > 1 ? `${selected.length.toString()} empresas seleccionadas` : title;
  const initials: Record<string, string> = { oeste: "O", oelsa: "OE", consultora_officient: "OF", consultora_bakim: "BA",unassigned:"—" };
  return <div className={`company-filter${compact?' company-filter-compact':''}${simplified?' company-filter-simple':''}`} aria-busy={change.isPending}>
    <div className="company-filter-row">{!compact&&<span className="company-filter-caption"><span className="company-filter-symbol"><Building2 size={18}/></span><span><strong>{caption}</strong>{!simplified&&<small>Personalizá la información que querés ver</small>}</span></span>}
      <div className="company-filter-controls"><details ref={dropdown} className="company-multiselect" onToggle={event => { if (!event.currentTarget.open) setCompanySearch(''); }}>
        <summary aria-label="Filtrar por empresas" title={title}>
          <SlidersHorizontal size={16}/><span className="company-filter-value">{compact&&<small className="roster-filter-label">Empresa</small>}{query.isLoading ? "Cargando empresas…" : shortTitle}</span>
          {selected.length > 0 && <span className="company-filter-count" aria-hidden="true">{selected.length}</span>}
          {change.isPending ? <LoaderCircle size={16} className="company-filter-spinner"/> : <ChevronDown size={16} className="company-filter-chevron"/>}
        </summary>
        <div className="company-multiselect-menu" role="group" aria-label="Empresas de los empleados">
          <header className="company-multiselect-heading"><strong>Filtrar por empresa</strong>{!simplified&&<span>Elegí una o varias empresas asignadas a los empleados.</span>}</header>
          <label className="company-multiselect-search"><Search size={16} aria-hidden="true"/><input type="search" aria-label="Buscar empresas" placeholder="Buscar empresa…" value={companySearch} onChange={event => { setCompanySearch(event.target.value); }}/></label>
          <div className="company-multiselect-actions">
            <button type="button" disabled={disabled} onClick={() => { chooseCompanies(companies.map(company => company.value)); }}><CheckCheck size={14}/>Seleccionar todas</button>
            <button type="button" disabled={disabled || selected.length === 0} onClick={() => { chooseCompanies([]); }}><RotateCcw size={13}/>Quitar filtro</button>
          </div>
          <div className="company-multiselect-options">{visibleCompanies.map(company => <label key={company.value} className="company-multiselect-option" data-selected={selected.includes(company.value)}>
            <input type="checkbox" checked={selected.includes(company.value)} disabled={disabled}
              onChange={event => { chooseCompanies(event.target.checked ? [...selected, company.value] : selected.filter(value => value !== company.value)); }}/>
            {!simplified&&<span className="company-option-avatar" aria-hidden="true">{initials[company.value] ?? company.label.slice(0, 2).toUpperCase()}</span>}
            <span className="company-option-name">{company.label}</span>
            <span className="company-option-check" aria-hidden="true"><Check size={13}/></span>
          </label>)}{!visibleCompanies.length && !query.isLoading && <p role="status" className="p-3 text-sm">No hay empresas que coincidan.</p>}</div>
          {query.isLoading && <small role="status">Cargando empresas…</small>}
          {!simplified&&<footer className="company-multiselect-footer"><span aria-live="polite">{selected.length > 0 ? `${selected.length.toString()} de ${companies.length.toString()} seleccionadas` : "Sin filtro de empresa"}<small>Los cambios se aplican al seleccionar.</small></span><button type="button" onClick={() => { if (dropdown.current) dropdown.current.open = false; }}>Listo</button></footer>}
        </div>
      </details>
      <details ref={regionDropdown} className="company-multiselect region-multiselect" onToggle={event => { if (!event.currentTarget.open) setPlazaSearch(''); }}>
        <summary aria-label="Filtrar por plazas"><MapPin size={16}/><span className="company-filter-value">{compact&&<small className="roster-filter-label">Plaza</small>}{selectedPlazas.length === 0 ? "Todas las plazas" : plazas.filter(plaza => selectedPlazas.includes(plaza.value)).map(plaza => plaza.label).join(", ")}</span><ChevronDown size={16}/></summary>
        <div className="company-multiselect-menu" role="group" aria-label="Plazas de los empleados">
          <header className="company-multiselect-heading"><strong>Filtrar por plaza</strong>{!simplified&&<span>Elegí una o varias plazas laborales registradas en las fichas.</span>}</header>
          <label className="company-multiselect-search"><Search size={16} aria-hidden="true"/><input type="search" aria-label="Buscar plazas" placeholder="Buscar plaza…" value={plazaSearch} onChange={event => { setPlazaSearch(event.target.value); }}/></label>
          <div className="company-multiselect-actions"><button type="button" aria-label="Seleccionar todas las plazas" disabled={disabled} onClick={() => { choose({plazas: plazas.map(plaza => plaza.value)}); }}><CheckCheck size={14}/>Seleccionar todas</button><button type="button" aria-label="Quitar filtro de plazas" disabled={disabled || selectedPlazas.length === 0} onClick={() => { choose({plazas: []}); }}><RotateCcw size={13}/>Quitar filtro</button></div>
          <div className="company-multiselect-options">{visiblePlazas.map(plaza => <label key={plaza.value} className="company-multiselect-option" data-selected={selectedPlazas.includes(plaza.value)}>
            <input type="checkbox" checked={selectedPlazas.includes(plaza.value)} disabled={disabled} onChange={event => { choose({plazas: event.target.checked ? [...selectedPlazas, plaza.value] : selectedPlazas.filter(value => value !== plaza.value)}); }}/>
            {!simplified&&<span className="company-option-avatar"><MapPin size={16}/></span>}<span className="company-option-name">{plaza.label}</span><span className="company-option-check" aria-hidden="true"><Check size={13}/></span>
          </label>)}{!visiblePlazas.length && !query.isLoading && <p role="status" className="p-3 text-sm">No hay plazas que coincidan.</p>}</div>
          {!simplified&&<footer className="company-multiselect-footer"><span>Los cambios se aplican al seleccionar.</span><button type="button" aria-label="Listo, plazas" onClick={() => { if (regionDropdown.current) regionDropdown.current.open = false; }}>Listo</button></footer>}
        </div>
      </details></div>
    </div>
    {selected.length > 1 && <div className="company-filter-tags" aria-label="Empresas seleccionadas">{labels.map(label => <span key={label}>{label}</span>)}</div>}
    {selectedPlazas.length > 0 && <div className="company-filter-tags" aria-label="Plazas seleccionadas">{plazas.filter(plaza => selectedPlazas.includes(plaza.value)).map(plaza => <span key={plaza.value}>{!simplified&&<MapPin size={11}/>} {plaza.label}</span>)}</div>}
    {(query.isError || change.isError) && <p role="alert">{change.error?.message ?? query.error?.message}</p>}
  </div>;
}
