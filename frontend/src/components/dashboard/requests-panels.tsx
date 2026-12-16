import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getApprovalInbox, getWorkflows } from '../../api/workflows';
import { Button } from '../ui/button';

type Item={key:string;title:string;status:string;created_at:string;url:string;employee_name?:string;stage?:string};

export function RequestsPanels() {
  const location=useLocation();
  useEffect(()=>{if(location.hash==='#mis-solicitudes')document.getElementById('mis-solicitudes')?.scrollIntoView({block:'start'});},[location.hash]);
  const [minePage,setMinePage]=useState(1);
  const [inboxPage,setInboxPage]=useState(1);
  const mine=useQuery({queryKey:['workflows','dashboard',minePage],queryFn:()=>getWorkflows(false,minePage,6),refetchInterval:60_000});
  const inbox=useQuery({queryKey:['approval-inbox',inboxPage],queryFn:()=>getApprovalInbox(inboxPage),refetchInterval:60_000});
  return <section id="mis-solicitudes" aria-label="Seguimiento de solicitudes" className="dashboard-tools-grid mt-4">
    <RequestPanel title="Mis solicitudes" description="Tus gestiones, su estado y su historial" items={mine.data?.items} pending={mine.isPending}
      error={mine.error?.message} page={minePage} total={mine.data?.total??0} onPage={setMinePage} size={6}/>
    {(inbox.data?.can_review||inbox.isPending||inbox.isError)&&<RequestPanel title="Pendientes de mi aprobación" description="Solicitudes del personal que requieren tu revisión en esta etapa"
      items={inbox.data?.items} pending={inbox.isPending} error={inbox.error?.message} notice={inbox.data?.notice}
      page={inboxPage} total={inbox.data?.total??0} onPage={setInboxPage} size={6} review/>}
  </section>;
}

function RequestPanel({title,description,items,pending,error,notice,page,total,size,onPage,review=false}:{title:string;description:string;items:Item[]|undefined;pending:boolean;error?:string|undefined;notice?:string|undefined;page:number;total:number;size:number;onPage:(value:number)=>void;review?:boolean}) {
  return <section className="card no-hover dashboard-panel h-100" aria-label={title}>
    <div className="card-header"><div><h2>{title}</h2><p>{description}</p></div><span className="panel-count" aria-label={`${String(total)} solicitudes`}>{total}</span></div>
    {error&&<p role="alert" className="p-3 text-danger">{error}</p>}
    {notice&&<p role="status" className="p-3">{notice}</p>}
    <div className="max-h-96 overflow-auto" tabIndex={0} role="region" aria-label={`Lista: ${title}`}>
      {pending?<p role="status" className="p-4">Cargando solicitudes…</p>:items?.length?items.map(item=><Link key={item.key} className="activity-row" to={item.url}>
        <span className="activity-main"><strong>{item.title}</strong>{review&&<small>{item.employee_name}</small>}<small>{item.stage??item.status} · {new Date(item.created_at).toLocaleDateString('es-AR')}</small></span>
        <span className={`module-status ${!review&&['Aprobada','Aprobado'].includes(item.status)?'approved':!review&&['Rechazada','Rechazado','Cancelada'].includes(item.status)?'rejected':'pending'}`}>{review?'Revisar':item.status}</span>
      </Link>):!error&&<p className="p-4">{review?'No tenés solicitudes pendientes de aprobación.':'Todavía no registraste solicitudes.'}</p>}
    </div>
    {(total>size||page>1)&&<footer className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
      <Button variant="outline" disabled={page<=1||pending} onClick={()=>{onPage(page-1);}}>Anterior</Button>
      <span className="text-sm">Página {page} de {Math.max(1,Math.ceil(total/size))}</span>
      <Button variant="outline" disabled={page*size>=total||pending} onClick={()=>{onPage(page+1);}}>Siguiente</Button>
    </footer>}
  </section>;
}
