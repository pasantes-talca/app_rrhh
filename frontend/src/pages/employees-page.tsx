import { SearchableSelect } from '../components/ui/searchable-select';
import { SectionCompanyFilter } from "../components/common/section-company-filter";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { getCurrentUser, listEmployees, type RosterFilters } from "../api/rrhh";
import { CompanyFilter } from "../components/common/company-filter";
import { hasRole } from "../lib/roles";
import { EmployeeCreate } from "../components/employees/employee-create";
import { EmployeeAvatar } from "../components/employees/employee-avatar";
import { Button } from "../components/ui/button";
import { SectionHeading } from "../components/common/section-heading";
import { EmptyState } from "../components/common/empty-state";
import { useDebouncedValue } from "../hooks/use-debounced-value";
import { employmentStatusLabel } from "../lib/employment";
import { PersonnelDirectory } from "../components/employees/personnel-directory";

export function EmployeesPage({title="Directorio de empleados"}:{title?:string}) {
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false });
  if(session.isPending)return <p role="status">Cargando nómina…</p>;
  if(session.isError)return <p role="alert">No fue posible cargar tu sesión. Volvé a ingresar.</p>;
  return hasRole(session.data,"administrador","recursos_humanos")?<PersonnelDirectory title={title} canExport={session.data.can_export_employees??true}/>:<LegacyEmployeesPage title={title}/>;
}

function LegacyEmployeesPage({title}:{title:string}) {
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false });
  const [creating, setCreating] = useState(false);
  const [query,setQuery] = useState("");
  const [page,setPage] = useState(1);
  const [state,setState] = useState("");
  const [filters,setFilters] = useState<RosterFilters>({companies:[],plazas:[]});
  const managesRoster=hasRole(session.data,"administrador","recursos_humanos");
  const search = useDebouncedValue(query);
  const employees = useQuery({queryKey: ["employees",search,page,state,managesRoster?filters:null], queryFn: () => listEmployees(search,page,state,managesRoster?filters:undefined),enabled:Boolean(session.data), refetchInterval:managesRoster?60_000:false, placeholderData: previous => previous});
  const result = employees.data;
  const totalPages = result ? Math.max(1,Math.ceil(result.total/result.page_size)) : 1;
  return <section className="mx-auto max-w-7xl space-y-6">
    <SectionHeading eyebrow="NUESTRO EQUIPO" title={title} description="Información laboral y datos de las personas que forman parte de Talca."/>
    {managesRoster ? <CompanyFilter roster={{value:filters,onChange:value=>{setFilters(value);setPage(1);}}}/> : <SectionCompanyFilter/>}
    {hasRole(session.data, "administrador", "recursos_humanos") && <div className="flex justify-end"><Button onClick={() => { setCreating(true); }}>Agregar empleado</Button></div>}
    {creating && <EmployeeCreate onClose={() => { setCreating(false); }}/>}
    {managesRoster&&<p className="text-sm text-neutral-500">Abrí «Ver ficha» o el nombre del empleado para editar sus datos y asignar su supervisor para solicitudes.</p>}
    {result?.includes_unassigned && <p className="text-sm text-neutral-500">Esta nómina incluye las fichas sin empresa asignada. Para verlas por separado, elegí «Sin empresa» en el filtro de empresas.</p>}
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border bg-white p-4"><label className="text-sm font-semibold">Estado laboral<SearchableSelect className="ml-3 rounded-xl border bg-white p-2" value={state} onChange={event=>{setState(event.target.value);setPage(1);}}><option value="">Todos los estados</option><option>Activo</option><option>Inactivo</option></SearchableSelect></label></div>
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-3 border-b p-5"><Search className="size-4 text-neutral-400"/><input aria-label="Buscar empleados" value={query} onChange={event => {setQuery(event.target.value);setPage(1);}} placeholder="Buscar por nombre o legajo" className="min-w-0 flex-1"/>{result && <span className="text-xs text-neutral-500">{result.total} empleados</span>}</div>
      {employees.isError ? <p role="alert" className="p-6">{employees.error.message}</p> : employees.isPending ? <p role="status" className="p-8">Cargando empleados…</p> : <><div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th>Legajo</th><th>Nombre</th><th>Empresa</th><th>Sector</th><th>Puesto</th><th>Estado</th>{managesRoster&&<th>Ficha</th>}</tr></thead><tbody>{result?.items.map(employee => <tr key={employee.id}><td className="font-semibold">{employee.employee_number ?? "—"}</td><td className="font-bold"><div className="flex items-center gap-3">{managesRoster && <EmployeeAvatar name={employee.display_name} photoUrl={employee.photo_url ?? null}/>}<Link className="hover:text-talca-600 hover:underline" to={`/empleados/${String(employee.id)}`}>{employee.display_name}</Link></div></td><td>{employee.company ?? "Sin empresa"}</td><td>{employee.sector ?? "—"}</td><td>{employee.position ?? "—"}</td><td><span className={employee.estado === "Baja" ? "font-semibold text-red-600" : "font-semibold"}>{employmentStatusLabel(employee.estado)}</span></td>{managesRoster&&<td><Link className="whitespace-nowrap font-semibold text-talca-600 hover:underline" aria-label={`Ver ficha de ${employee.display_name}`} to={`/empleados/${String(employee.id)}`}>Ver ficha</Link></td>}</tr>)}</tbody></table></div>{result?.items.length === 0 && <EmptyState icon={<Users/>} title="No encontramos empleados" description="Probá con otro nombre o número de legajo."/>}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t p-4"><p className="text-xs text-neutral-500">Página {page} de {totalPages}</p><div className="flex gap-2"><Button variant="outline" disabled={page<=1 || employees.isPlaceholderData} onClick={() => {setPage(page-1);}}><ChevronLeft className="size-4"/>Anterior</Button><Button variant="outline" disabled={page>=totalPages || employees.isPlaceholderData} onClick={() => {setPage(page+1);}} >Siguiente<ChevronRight className="size-4"/></Button></div></footer></>}
    </article>
  </section>;
}

