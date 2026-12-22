import { SearchableSelect } from '../components/ui/searchable-select';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getCurrentUser } from '../api/rrhh';
import { cancelWorkflow, getWorkflow, getWorkflowCatalogs, getWorkflows, reviewWorkflow, workflowEvidence } from '../api/workflows';
import { SectionCompanyFilter } from '../components/common/section-company-filter';
import { Button } from '../components/ui/button';
import { hasRole } from '../lib/roles';

export function RequestsPage() {
  const client=useQueryClient();
  const [params,setParams]=useSearchParams();
  const session=useQuery({queryKey:['session'],queryFn:getCurrentUser});
  const canManage=hasRole(session.data,'recursos_humanos','administrador');
  const manage=canManage&&params.get('vista')==='gestion';
  const [page,setPage]=useState(1);
  const id=Number(params.get('tramite'))||0;
  const list=useQuery({queryKey:['workflows',manage,page],queryFn:()=>getWorkflows(manage,page),enabled:Boolean(session.data)});
  const detail=useQuery({queryKey:['workflow',id],queryFn:()=>getWorkflow(id),enabled:id>0});
  const catalogs=useQuery({queryKey:['workflow-catalogs'],queryFn:getWorkflowCatalogs,enabled:id>0});
  const [note,setNote]=useState('');
  const refresh=()=>client.invalidateQueries({predicate:q=>!['session','company-scope'].includes(String(q.queryKey[0]))});
  const review=useMutation({mutationFn:(state:string)=>reviewWorkflow(id,state,note),onSuccess:()=>{setNote('');void refresh();}});
  const cancel=useMutation({mutationFn:()=>cancelWorkflow(id),onSuccess:()=>{void refresh();}});
  const evidence=useMutation({mutationFn:({type,file}:{type:number;file:File})=>workflowEvidence(id,type,file),onSuccess:()=>{void refresh();}});
  const row=detail.data;
  const open=Boolean(row&&['Pendiente','En revisión','Falta documentación'].includes(row.status));
  return <section className="mx-auto max-w-6xl space-y-6">
    <Link className="font-bold text-talca-600" to="/#mis-solicitudes">← Volver a mis solicitudes en Inicio</Link>
    <header><p className="eyebrow">AUTOGESTIÓN</p><h1 className="text-3xl font-black">{manage?'Gestión de trámites':'Mis solicitudes'}</h1><p className="mt-2 text-neutral-500">Solicitudes, documentación pendiente, resoluciones e historial en un solo lugar.</p></header>
    {canManage&&<nav className="flex flex-wrap gap-2" aria-label="Vistas de trámites"><Button variant={!manage?'default':'outline'} onClick={()=>{setPage(1);setParams({});}}>Mis solicitudes</Button><Button variant={manage?'default':'outline'} onClick={()=>{setPage(1);setParams({vista:'gestion'});}}>Gestión de RRHH</Button></nav>}
    {manage&&<SectionCompanyFilter/>}
    {[list,detail,review,cancel,evidence].filter(q=>q.isError).map((q,i)=><p key={i} role="alert" className="rounded-xl border p-4 text-talca-600">{q.error.message}</p>)}
    {row&&<article className="space-y-5 rounded-2xl border bg-white p-5" aria-label="Detalle del trámite">
      <header className="flex flex-wrap justify-between gap-3"><div><h2 className="text-xl font-black">{row.title}</h2><p>{row.employee_name} · {row.status}</p><small>Solicitud #{row.id} · {new Date(row.created_at).toLocaleString('es-AR')}</small></div><Button variant="outline" onClick={()=>{const next=new URLSearchParams(params);next.delete('tramite');setParams(next);}}>Cerrar detalle</Button></header>
      {row.observation&&<p className="whitespace-pre-wrap rounded-xl border p-3">Observación: {row.observation}</p>}
      {typeof row.data.reason==='string'&&<p className="whitespace-pre-wrap rounded-xl border p-3">Motivo del cambio: {row.data.reason}</p>}
      {row.changes.length>0&&<div className="max-h-80 overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Campo</th><th className="p-2">Anterior</th><th className="p-2">Propuesto</th></tr></thead><tbody>{row.changes.map(c=><tr key={c.key} className="border-t"><td className="p-2">{c.label}</td><td className="max-w-64 break-words p-2">{c.before_label}</td><td className="max-w-64 break-words p-2">{c.after_label}</td></tr>)}</tbody></table></div>}
      {row.data.requirement&&<div className="space-y-3"><p className="whitespace-pre-wrap">{row.data.requirement.texto}</p><dl className="space-y-2">{row.data.requirement.campos.map(f=><div key={f.key}><dt className="font-semibold">{f.label}</dt><dd className="whitespace-pre-wrap break-words">{String(row.data.values?.[f.key]??'Sin informar')}</dd></div>)}</dl><small>Versión {row.data.version} · {row.data.confirmed?'Presentación confirmada por el empleado':'Documento presentado'}. No constituye firma digital certificada.</small></div>}
      <div className="flex flex-wrap gap-3"><Button variant="outline" asChild><a href={`/api/v1/workflows/requests/${String(row.id)}/pdf`}>Descargar constancia PDF</a></Button>{row.has_attachment&&<Button variant="outline" asChild><a href={`/api/v1/workflows/requests/${String(row.id)}/attachment`}>Ver respaldo adjunto</a></Button>}</div>
      {row.user_id===session.data?.id&&open&&!row.has_attachment&&<form className="space-y-3 rounded-xl border p-4" onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);const file=data.get('file');if(file instanceof File)evidence.mutate({type:Number(data.get('type')),file});}}><h3 className="font-bold">Adjuntar documentación respaldatoria</h3><label className="block">Tipo de documento<SearchableSelect required name="type" className="mt-2 w-full rounded-xl border p-2"><option value="">Seleccionar</option>{catalogs.data?.document_types.map(t=><option key={t.id} value={t.id}>{t.nombre}</option>)}</SearchableSelect></label><input aria-label="Archivo de respaldo" name="file" type="file" required/><Button disabled={evidence.isPending}>Enviar respaldo</Button></form>}
      {canManage&&row.user_id!==session.data?.id&&open&&<div className="space-y-3 rounded-xl border p-4"><label className="block font-semibold">Observación de RRHH<textarea value={note} maxLength={5000} onChange={e=>{setNote(e.target.value);}} className="mt-2 w-full rounded-xl border p-3"/></label><div className="flex flex-wrap gap-2">{['En revisión','Falta documentación','Aprobada','Rechazada'].map(state=><Button key={state} variant={state==='Aprobada'?'default':'outline'} disabled={review.isPending} onClick={()=>{review.mutate(state);}}>{state==='Aprobada'?'Aprobar':state==='Rechazada'?'Rechazar':state==='En revisión'?'Iniciar revisión':'Pedir documentación'}</Button>)}</div><small>Al aprobar una actualización se aplican sus datos a la ficha. No se permiten autoaprobaciones.</small></div>}
      {row.user_id===session.data?.id&&open&&<Button variant="outline" disabled={cancel.isPending} onClick={()=>{if(window.confirm('¿Cancelar esta solicitud? Se conservará su historial.'))cancel.mutate();}}>Cancelar solicitud</Button>}
      <details open><summary className="font-bold">Historial del trámite</summary><ol className="mt-3 max-h-64 space-y-3 overflow-auto">{row.events.map((event,i)=><li key={i} className="rounded-xl border p-3 text-sm"><strong>{event.estado}</strong> · {new Date(event.creado_en).toLocaleString('es-AR')} · Usuario #{event.actor_id}<p className="whitespace-pre-wrap">{event.observacion}</p></li>)}</ol></details>
    </article>}
    <article className="overflow-hidden rounded-2xl border bg-white"><h2 className="border-b p-5 font-black">{manage?'Presentaciones para RRHH':'Historial de mis gestiones'}</h2>{list.isPending?<p className="p-5">Cargando solicitudes…</p>:<div className="max-h-[65vh] overflow-auto"><table className="w-full text-left text-sm"><thead><tr>{manage&&<th className="p-3">Empleado</th>}<th className="p-3">Trámite</th><th className="p-3">Estado</th><th className="p-3">Fecha</th><th className="p-3">Detalle</th></tr></thead><tbody>{list.data?.items.map(item=><tr key={item.key} className="border-t">{manage&&<td className="p-3">{item.employee_name}</td>}<td className="p-3">{item.title}</td><td className="p-3">{item.status}</td><td className="whitespace-nowrap p-3">{new Date(item.created_at).toLocaleDateString('es-AR')}</td><td className="p-3"><Link className="font-bold text-talca-600" to={item.url+(manage?'&vista=gestion':'')}>Abrir</Link></td></tr>)}</tbody></table>{list.data?.items.length===0&&<p className="p-5">No hay trámites registrados.</p>}</div>}<footer className="flex justify-between gap-3 border-t p-4"><Button variant="outline" disabled={page<=1} onClick={()=>{setPage(page-1);}}>Anterior</Button><span>Página {page}</span><Button variant="outline" disabled={!list.data||page*list.data.page_size>=list.data.total} onClick={()=>{setPage(page+1);}}>Siguiente</Button></footer></article>
  </section>;
}
