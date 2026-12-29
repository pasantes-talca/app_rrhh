import {useQuery} from '@tanstack/react-query';
import {ArrowUpRight,ChevronLeft,ChevronRight,Download,LoaderCircle,Pencil,Plus,RotateCcw,Search,Users,X} from 'lucide-react';
import {useState,type MouseEvent} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {listEmployees,type EmployeePage,type RosterFilters} from '../../api/rrhh';
import {useDebouncedValue} from '../../hooks/use-debounced-value';
import {employmentStatusLabel} from '../../lib/employment';
import {CompanyFilter} from '../common/company-filter';
import {Button} from '../ui/button';
import {EmployeeAvatar} from './employee-avatar';
import {PersonnelPanel,type PersonnelView} from './personnel-panel';
import {RosterExport} from './roster-export';
import type {RosterExportScope} from '../../api/employees-export';
import {SearchableSelect} from '../ui/searchable-select';
import './personnel-directory.css';

const states=[['','Todos'],['Activo','Activos'],['Inactivo','Inactivos']] as const;
type Person=EmployeePage['items'][number];

export function PersonnelDirectory({title,canExport=false}:{title:string;canExport?:boolean}){
  const [exportScope,setExportScope]=useState<RosterExportScope|null>(null);
  const [params,setParams]=useSearchParams();
  const [query,setQuery]=useState(''),[page,setPage]=useState(1),[state,setState]=useState('');
  const [filters,setFilters]=useState<RosterFilters>({companies:[],plazas:[]});
  const search=useDebouncedValue(query);
  const employees=useQuery({queryKey:['employees',search,page,state,filters],queryFn:()=>listEmployees(search,page,state,filters),refetchInterval:60_000,placeholderData:previous=>previous});
  const result=employees.data;
  const totalPages=result?Math.max(1,Math.ceil(result.total/result.page_size)):1;
  const currentPage=result?.page??page;
  const filtered=Boolean(query||state||filters.companies.length||filters.plazas.length);
  const pending=employees.isFetching||search!==query;
  const selected=params.get('employee');
  const employeeId=selected&&/^\d+$/.test(selected)&&Number(selected)>0?Number(selected):null;
  const creating=params.get('employee')==='new';
  const requestedView=params.get('employee_view');
  const view:PersonnelView=requestedView==='data'||requestedView==='supervisor'||requestedView==='status'?requestedView:'summary';
  const reset=()=>{setQuery('');setState('');setFilters({companies:[],plazas:[]});setPage(1);};
  const open=(person:Person,tab:PersonnelView='summary')=>{setParams(previous=>{const next=new URLSearchParams(previous);next.set('employee',String(person.id));next.set('employee_view',tab);return next;},{preventScrollReset:true});};
  const intercept=(event:MouseEvent<HTMLAnchorElement>,person:Person)=>{
    if(event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();open(person);}
  };
  const close=()=>{setParams(previous=>{const next=new URLSearchParams(previous);next.delete('employee');next.delete('employee_view');return next;},{preventScrollReset:true,replace:true});};
  const selectedPerson=result?.items.find(person=>person.id===employeeId);
  return <section className="roster-workspace" aria-label="Gestión de la nómina">
    <header className="roster-header"><div><p className="roster-eyebrow">PERSONAS · RECURSOS HUMANOS</p><h1>{title}</h1><p>Tu equipo, sus datos y sus responsables. Todo en un mismo lugar.</p></div><div className="roster-header-actions">{canExport&&<Button variant="outline" onClick={()=>{setExportScope({query,state,filters:structuredClone(filters)});}}><Download size={18}/>Descargar Excel</Button>}<Button onClick={()=>{setParams(previous=>{const next=new URLSearchParams(previous);next.set('employee','new');next.delete('employee_view');return next;},{preventScrollReset:true});}}><Plus size={18}/>Agregar empleado</Button></div></header>
    <div className="roster-directory">
      <div className="roster-toolbar">
        <div className="roster-search"><Search size={19} aria-hidden="true"/><input type="search" aria-label="Buscar empleados" placeholder="Buscar por nombre, legajo o DNI…" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/>{query&&<button type="button" aria-label="Limpiar búsqueda" onClick={()=>{setQuery('');setPage(1);}}><X size={16}/></button>}</div>
      </div>
      <div className="roster-filter-bar" role="group" aria-label="Filtros de nómina">
        <label className="roster-state-control"><span className="roster-filter-label">Estado</span><SearchableSelect aria-label="Estado laboral" value={state} onChange={event=>{setState(event.target.value);setPage(1);}}>{states.map(([value,label])=><option key={value} value={value}>{label}</option>)}</SearchableSelect></label>
        <CompanyFilter compact roster={{value:filters,onChange:value=>{setFilters(value);setPage(1);}}}/>
      </div>
      <div className="roster-list-controls"><div className="roster-result-count"><span role="status" aria-live="polite">{pending?<><LoaderCircle className="roster-spinner" size={14}/>Actualizando…</>:result?`${String(result.total)} ${result.total===1?'persona':'personas'}`:'—'}</span>{filtered&&<button type="button" onClick={reset}><RotateCcw size={13}/>Limpiar filtros</button>}</div></div>
      {employees.isError?<div className="roster-empty" role="alert"><Users size={30}/><h2>No pudimos cargar la nómina</h2><p>Revisá la conexión e intentá nuevamente.</p><Button variant="outline" onClick={()=>{void employees.refetch();}}>Reintentar</Button></div>:employees.isPending?<div className="roster-empty" role="status"><LoaderCircle size={30} className="roster-spinner"/><p>Cargando las fichas del equipo…</p></div>:result?.items.length?<div className={`roster-table-wrap${pending?' is-refreshing':''}`} aria-busy={pending}><table className="roster-table"><thead><tr><th>Empleado</th><th>Empresa y plaza</th><th>Sector y puesto</th><th>Estado</th><th><span className="sr-only">Acciones</span></th></tr></thead><tbody>{result.items.map(person=><tr key={person.id} className={person.id===employeeId?'is-selected':''}>
        <td data-column="Empleado"><div className="roster-person"><EmployeeAvatar name={person.display_name} photoUrl={person.photo_url??null} initials/><div><Link to={`/empleados/${String(person.id)}`} onClick={event=>{intercept(event,person);}}>{person.display_name}</Link><small>{person.employee_number?`Legajo ${person.employee_number}`:'Sin legajo'}</small></div></div></td>
        <td data-column="Empresa y plaza"><span className={!person.company?'roster-unassigned':''}>{person.company??'Sin empresa'}</span><small>{person.plaza||'Sin plaza asignada'}</small></td>
        <td data-column="Sector y puesto"><span>{person.sector||'Sin sector asignado'}</span><small>{person.position||'Sin puesto asignado'}</small></td>
        <td data-column="Estado"><span className={`roster-status ${person.estado==='Activo'?'is-active':person.estado==='Baja'?'is-inactive':'is-neutral'}`}><i aria-hidden="true"/>{employmentStatusLabel(person.estado)}</span></td>
        <td className="roster-actions"><Link to={`/empleados/${String(person.id)}`} aria-label={`Ver ficha de ${person.display_name}`} onClick={event=>{intercept(event,person);}}>Ver ficha<ArrowUpRight size={15}/></Link><button type="button" title="Editar datos" aria-label={`Editar datos de ${person.display_name}`} onClick={()=>{open(person,'data');}}><Pencil size={16}/></button></td>
      </tr>)}</tbody></table></div>:<div className="roster-empty"><div className="roster-empty-icon"><Search size={26}/></div><h2>No encontramos empleados</h2><p>{filtered?'Probá con otro nombre o cambiá los filtros seleccionados.':'Todavía no hay fichas para mostrar en esta nómina.'}</p>{filtered&&<Button variant="outline" onClick={reset}>Ver toda la nómina</Button>}</div>}
      {result&&!employees.isError&&<footer className="roster-pagination"><p>{result.total>0?`${String((currentPage-1)*result.page_size+1)}–${String(Math.min(currentPage*result.page_size,result.total))} de ${String(result.total)} personas`:'0 personas'}<span>Página {currentPage} de {totalPages}</span></p><div><Button variant="outline" aria-label="Página anterior" disabled={currentPage<=1||pending} onClick={()=>{setPage(currentPage-1);}}><ChevronLeft size={17}/><span>Anterior</span></Button><Button variant="outline" aria-label="Página siguiente" disabled={currentPage>=totalPages||pending} onClick={()=>{setPage(currentPage+1);}}><span>Siguiente</span><ChevronRight size={17}/></Button></div></footer>}
    </div>
    <div className="roster-help"><Users size={16}/><p>{result?.includes_unassigned?'Esta nómina incluye las fichas sin empresa asignada. Para verlas por separado, elegí «Sin empresa» en el filtro de empresas.':'Abrí una ficha para consultar datos, editarlos o asignar al supervisor que revisará las solicitudes.'}</p></div>
    {(employeeId!==null||creating)&&<PersonnelPanel key={creating?'new':employeeId} employeeId={employeeId} creating={creating} name={selectedPerson?.display_name} photoUrl={selectedPerson?.photo_url} view={view} onClose={close} onView={next=>{setParams(previous=>{const values=new URLSearchParams(previous);values.set('employee_view',next);return values;},{preventScrollReset:true,replace:true});}} onCreated={id=>{setParams(previous=>{const next=new URLSearchParams(previous);next.set('employee',String(id));next.set('employee_view','summary');return next;},{preventScrollReset:true,replace:true});}}/>}
    {exportScope&&<RosterExport scope={exportScope} onClose={()=>{setExportScope(null);}}/>}
  </section>;
}
