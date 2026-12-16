import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BriefcaseBusiness, UserRound } from 'lucide-react';
import { getCurrentUser, getProfile, getProfileCatalogs } from '../api/rrhh';
import { SectionHeading } from '../components/common/section-heading';
import { Button } from '../components/ui/button';
import { hasRole } from '../lib/roles';
import { employmentStatusLabel } from '../lib/employment';
import { EmployeesPage } from './employees-page';

export function EmployeeRosterPage() {
  const session=useQuery({queryKey:['session'],queryFn:getCurrentUser,retry:false});
  if(session.isError) return <p role="alert">No fue posible verificar tu acceso. Volvé a iniciar sesión.</p>;
  if(!session.data) return <p role="status">Cargando nómina…</p>;
  // El cambio de navegación no concede permisos para consultar otras fichas.
  return hasRole(session.data,'recursos_humanos','administrador')
    ? <EmployeesPage title="Nómina"/>
    : <OwnEmploymentRecord/>;
}

function OwnEmploymentRecord() {
  const profile=useQuery({queryKey:['profile'],queryFn:getProfile});
  const catalogs=useQuery({queryKey:['profile-catalogs'],queryFn:getProfileCatalogs});
  const item=profile.data;
  const name=(key:'companies'|'sectors'|'positions'|'schedules'|'supervisors',id:number|null)=>
    catalogs.data?.[key].find(row=>row.id===id)?.name??'Sin informar';
  const date=item?.start_date?new Date(item.start_date+'T12:00:00').toLocaleDateString('es-AR'):'Sin informar';
  return <section className="mx-auto max-w-6xl space-y-6">
    <SectionHeading eyebrow="MI FICHA LABORAL" title="Nómina" description="Consultá tus datos laborales. Esta vista muestra únicamente tu propia ficha."/>
    {[profile,catalogs].filter(query=>query.isError).map((query,index)=><p key={index} role="alert" className="rounded-xl border p-4 text-talca-600">{query.error.message}</p>)}
    {profile.isPending&&<p role="status">Cargando ficha laboral…</p>}
    {item&&<><article className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="flex items-center gap-3 text-xl font-black"><UserRound className="size-5 text-talca-500"/>{item.display_name}</h2><p className="mt-2 text-sm text-neutral-500">Legajo: {item.employee_number??'Sin informar'}</p>{!item.employee_id&&<p className="mt-3 text-sm">RRHH debe verificar la vinculación de tu cuenta con la ficha de empleados.</p>}</article>
      <article className="overflow-hidden rounded-2xl border bg-white shadow-sm"><header className="flex items-center gap-3 border-b p-5"><BriefcaseBusiness className="size-5 text-talca-500"/><h2 className="font-black">Mis datos laborales</h2></header><dl className="grid max-h-[65vh] divide-y divide-neutral-200 overflow-y-auto sm:grid-cols-2 dark:divide-neutral-700">{[
        ['Empresa',name('companies',item.company_id)],['Plaza / ciudad',item.employee_data.plaza??'Sin informar'],
        ['Sector',name('sectors',item.sector_id)],['Puesto',name('positions',item.position_id)],
        ['Fecha de ingreso',date],['Estado laboral',employmentStatusLabel(item.employee_state)],
        ['Supervisor',name('supervisors',item.supervisor_id)],['Jornada',name('schedules',item.schedule_id)],
        ['Horas de jornada',item.workday_hours===null?'Sin informar':String(item.workday_hours)],
      ].map(([label,value])=><div key={label} className="min-w-0 space-y-2 p-5 text-sm"><dt className="font-semibold text-neutral-500">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl></article>
      <Button variant="outline" asChild><Link to="/perfil">Ver o solicitar cambios en mis datos</Link></Button>
    </>}
  </section>;
}
