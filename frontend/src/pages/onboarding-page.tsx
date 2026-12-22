import { SearchableSelect } from '../components/ui/searchable-select';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { getCurrentUser } from '../api/rrhh';
import { getOnboarding, getWorkflowCatalogs } from '../api/workflows';
import { OnboardingForm } from '../components/onboarding-form';
import { SectionCompanyFilter } from '../components/common/section-company-filter';
import { Button } from '../components/ui/button';
import { hasRole } from '../lib/roles';

export function OnboardingPage() {
  const [params,setParams]=useSearchParams();
  const session=useQuery({queryKey:['session'],queryFn:getCurrentUser});
  const manage=hasRole(session.data,'recursos_humanos','administrador')&&params.get('vista')==='gestion';
  const id=manage?Number(params.get('empleado'))||undefined:session.data?.employee_id??undefined;
  const catalogs=useQuery({queryKey:['workflow-catalogs'],queryFn:getWorkflowCatalogs,enabled:manage});
  const result=useQuery({queryKey:['onboarding',id],queryFn:()=>getOnboarding(id),enabled:Boolean(id)});
  const canManage=hasRole(session.data,'recursos_humanos','administrador');
  return <section className="mx-auto max-w-6xl space-y-6"><header><p className="eyebrow">INCORPORACIÓN Y DOCUMENTACIÓN</p><h1 className="text-3xl font-black">{manage?'Seguimiento de legajos':'Mi legajo de ingreso'}</h1><p className="mt-2 text-neutral-500">Datos personales, formularios, declaraciones juradas y documentos requeridos por RRHH.</p></header>
    {canManage&&<nav aria-label="Vistas de legajo" className="flex flex-wrap gap-2"><Button variant={!manage?'default':'outline'} onClick={()=>{setParams({});}}>Mi legajo</Button><Button variant={manage?'default':'outline'} onClick={()=>{setParams({vista:'gestion'});}}>Gestión de RRHH</Button><Button variant="outline" asChild><Link to="/requisitos-legajo">Configurar requisitos</Link></Button></nav>}
    {manage&&<><SectionCompanyFilter/><label className="block rounded-2xl border bg-white p-5 font-semibold">Empleado<SearchableSelect aria-label="Empleado del legajo" value={id??''} onChange={e=>{setParams({vista:'gestion',empleado:e.target.value});}} className="mt-2 w-full rounded-xl border p-3"><option value="">Seleccionar persona</option>{catalogs.data?.people.map(p=><option key={p.id} value={p.id}>{p.nombre_apellido}</option>)}</SearchableSelect></label></>}
    {[result,catalogs].filter(q=>q.isError).map((q,i)=><p key={i} role="alert" className="rounded-xl border p-4 text-talca-600">{q.error.message}</p>)}
    {!manage&&!session.data?.employee_id&&<p>RRHH debe vincular tu cuenta con tu ficha para presentar el legajo.</p>}
    {id&&result.isPending&&<p role="status">Cargando legajo…</p>}
    {result.data&&<><article className="rounded-2xl border bg-white p-5"><h2 className="font-black">{result.data.employee_name}</h2><p>{!result.data.configured?'RRHH todavía debe definir los documentos obligatorios para esta empresa. No se considera completo por no tener requisitos.':result.data.complete?'Legajo completo y validado por RRHH':`${String(result.data.missing)} requisitos obligatorios pendientes de completar o validar.`}</p><Link to="/perfil" className="mt-3 inline-block font-bold text-talca-600">Completar o actualizar mis datos personales</Link></article><div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">{result.data.items.map(item=><OnboardingForm key={`${String(id)}-${String(item.requirement.id)}-${String(item.requirement.version)}`} rule={item.requirement} status={item.status} requestId={item.request_id} observation={item.observation} own={id===session.data?.employee_id}/>)}</div></>}
  </section>;
}
