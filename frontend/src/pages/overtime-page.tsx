import { SectionCompanyFilter } from "../components/common/section-company-filter";
import { useNotificationFocus } from "../components/common/notification-focus";
import { hasRole } from "../lib/roles";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Plus, Upload, X } from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { clearOvertime, createOvertime, deleteOvertime, decideOvertime, downloadOvertimeSheets, getCurrentUser, getOvertime, importOvertime } from "../api/rrhh";

export function OvertimePage() {
  const client=useQueryClient();
  const session=useQuery({queryKey:["session"],queryFn:getCurrentUser,retry:false});
  const canManage=hasRole(session.data,"administrador","recursos_humanos");
  const canRequest=session.data?.can_request_overtime===true;
  const canReview=session.data?.can_review_overtime===true;
  const result=useQuery({queryKey:["overtime"],queryFn:getOvertime,enabled:Boolean(session.data)&&(canManage||canRequest||canReview)});
  const focus=useNotificationFocus(result.data?.items);
  const [manualOpen,setManualOpen]=useState(false);
  const [date,setDate]=useState(new Date().toLocaleDateString("en-CA"));
  const [hours,setHours]=useState("1");
  const [reason,setReason]=useState("");
  const [source,setSource]=useState<"manual"|"veotime">("manual");
  const [team,setTeam]=useState(false);
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [importMessage,setImportMessage]=useState<Awaited<ReturnType<typeof importOvertime>>|null>(null);
  const refresh=()=>Promise.all(['overtime','dashboard','approval-inbox','workflows','notifications'].map(key=>client.invalidateQueries({queryKey:[key]})));
  const remove=useMutation({mutationFn:deleteOvertime,onSuccess:()=>{void refresh();}});
  const clear=useMutation({mutationFn:clearOvertime,onSuccess:()=>{void refresh();}});
  const create=useMutation({mutationFn:()=>createOvertime(date,Number(hours),reason),onSuccess:()=>{void refresh();setManualOpen(false);setReason("");setTeam(false);}});
  const decide=useMutation({mutationFn:({id,action,observation,stage}:{id:number;action:"approve"|"reject";observation?:string;stage:"supervisor"|"hr"})=>decideOvertime(id,action,observation,stage),onSuccess:()=>{void refresh();}});
  const download=useMutation({mutationFn:downloadOvertimeSheets});
  const upload=useMutation({mutationFn:importOvertime,onSuccess:data=>{
    setImportMessage(data);setSource('veotime');void refresh();
    if(data.created>0&&data.download_url)download.mutate(data.download_url);
  }});
  const requestDecision=(id:number,action:"approve"|"reject",stage:"supervisor"|"hr")=>{
    const observation=action==='reject'?window.prompt('Observación del rechazo'):'';
    if(observation!==null)decide.mutate({id,action,stage,observation});
  };
  const exportParams=new URLSearchParams({source});
  if(from)exportParams.set('from',from);
  if(to)exportParams.set('to',to);
  const rows=focus.id?focus.rows:focus.rows?.filter(item=>canManage?(item.origin??(item.manually_loaded_by_employee?'manual':'veotime'))===source:
    canRequest&&(!canReview||!team)?item.employee_id===session.data?.employee_id:item.employee_id!==session.data?.employee_id);
  const canAct=canManage||canReview;
  if(session.isPending)return <p role="status">Cargando sesión…</p>;
  if(session.isError)return <p role="alert">No fue posible verificar tu acceso a horas extra.</p>;
  if(!canManage&&!canRequest&&!canReview)return <section className="mx-auto max-w-7xl space-y-5"><h1 className="text-3xl font-black">Horas extra</h1><p role="status" className="rounded-xl border p-5">La solicitud de horas extra está disponible únicamente para los operarios identificados en el organigrama. Si tu función cambió, consultá con RRHH.</p></section>;
  return <section className="mx-auto max-w-7xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow">JORNADA LABORAL</p><h1 className="text-3xl font-black">Horas extra</h1><p className="mt-2 text-neutral-500">{canManage?'Gestión de solicitudes, importación de Veotime y planillas.':canReview?'Revisá las solicitudes del personal que supervisás.':'Informá el día y las horas extra realizadas.'}</p></div>{canRequest&&<Button onClick={()=>{setManualOpen(true);setTeam(false);}}><Plus className="size-4"/>Cargar horas</Button>}</header>
    {canManage&&<nav aria-label="Circuitos de horas extra" className="flex flex-wrap gap-2 rounded-2xl border bg-white p-2"><Button variant={source==='manual'?'default':'outline'} aria-pressed={source==='manual'} onClick={()=>{setSource('manual');}}>Solicitudes de operarios</Button><Button variant={source==='veotime'?'default':'outline'} aria-pressed={source==='veotime'} onClick={()=>{setSource('veotime');}}>Importación Veotime</Button></nav>}
    {canManage&&<SectionCompanyFilter/>}{focus.notice}
    {!canManage&&canRequest&&canReview&&<nav aria-label="Vistas de horas extra" className="flex gap-2"><Button variant={!team?'default':'outline'} onClick={()=>{setTeam(false);}}>Mis horas extra</Button><Button variant={team?'default':'outline'} onClick={()=>{setTeam(true);}}>Revisión del equipo</Button></nav>}
    <p className="rounded-xl border bg-white p-4 text-sm">{canManage&&source==='veotime'?'Subí el reporte: se calculan las horas con la jornada configurada y se descargan automáticamente las planillas de los registros válidos. Las filas omitidas se detallan abajo.':'Circuito manual: operario → supervisor → aprobación final de RRHH → planillas. Las solicitudes pendientes o rechazadas no se liquidan.'}</p>
    {canManage&&<div className="flex flex-wrap items-end gap-3 rounded-2xl border bg-white p-4">
      {source==='veotime'&&<label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-talca-500 px-4 py-3 text-sm font-semibold text-white"><Upload className="size-4"/>Importar Veotime<input type="file" accept=".csv,.xls,.xlsx,.html,.htm" className="sr-only" disabled={upload.isPending||download.isPending} onChange={event=>{const file=event.target.files?.[0];if(file){setImportMessage(null);download.reset();upload.mutate(file);}event.target.value='';}}/></label>}
      <label className="text-sm font-semibold">Planillas desde<input className="mt-1 block rounded-xl border p-2" type="date" value={from} onChange={event=>{setFrom(event.target.value);}}/></label>
      <label className="text-sm font-semibold">Planillas hasta<input className="mt-1 block rounded-xl border p-2" type="date" min={from} value={to} onChange={event=>{setTo(event.target.value);}}/></label>
      <Button variant="outline" disabled={download.isPending||Boolean(from&&to&&from>to)} onClick={()=>{download.mutate('/api/v1/overtime/export?'+exportParams.toString());}}><Download className="size-4"/>Generar planillas</Button>
      <p className="w-full text-xs text-neutral-500">ZIP con planillas semanales por sector y planilla de impresión para RRHH. Sin fechas, incluye todo el historial habilitado, separado por semana.</p>
    </div>}
    {[create,decide,upload,remove,clear,download].filter(item=>item.isError).map((item,index)=><p key={index} role="alert" className="rounded-xl bg-talca-50 p-4 text-talca-600">{item.error.message}</p>)}
    {result.isLoading&&<p role="status">Cargando horas extra…</p>}
    {upload.isPending&&<p role="status">Procesando reporte de Veotime…</p>}
    {download.isPending&&<p role="status">Generando planillas…</p>}
    {download.isSuccess&&<p role="status">Planillas generadas. Se inició la descarga del ZIP.</p>}
    {importMessage&&source==='veotime'&&<article role={importMessage.errors.length?'alert':'status'} className={'rounded-xl border p-4 text-sm '+(importMessage.created>0&&!importMessage.errors.length?'border-emerald-200 bg-emerald-50 text-emerald-700':'border-amber-200 bg-amber-50 text-amber-800')}>
      <h2 className="font-black">{importMessage.created===0?'No se cargaron registros nuevos':'Resultado de la importación'}</h2><p>{importMessage.created} registros creados · {importMessage.skipped} omitidos.</p>
      {importMessage.errors.length>0&&<p className="mt-2">El archivo se pudo leer, pero hay datos pendientes de revisión. Las planillas solo incluyen los registros válidos. No se crearon empleados ni se asignaron jornadas automáticamente.</p>}
      {importMessage.created>0&&!importMessage.download_url&&<p className="mt-2">No hay horas extra positivas en los registros válidos de este reporte para generar planillas.</p>}
      {importMessage.download_url&&<Button className="mt-3" variant="outline" disabled={download.isPending} onClick={()=>{if(importMessage.download_url)download.mutate(importMessage.download_url);}}>Descargar planillas de este reporte</Button>}
      {importMessage.issues.length>0?<div className="mt-3 max-h-72 overflow-auto" tabIndex={0} role="region" aria-label="Detalle de filas omitidas"><table className="w-full text-left"><thead><tr><th>Empleado del reporte</th><th>Motivo</th><th>Filas afectadas</th></tr></thead><tbody>{importMessage.issues.map((issue,index)=><tr key={index}><td>{issue.employee_name}</td><td>{issue.reason}</td><td>{issue.count} · filas {issue.rows.join(', ')}</td></tr>)}</tbody></table></div>:importMessage.errors.length>0&&<ul className="mt-3 max-h-72 overflow-auto">{importMessage.errors.map((error,index)=><li key={index}>{error}</li>)}</ul>}
    </article>}
    {canRequest&&manualOpen&&<article className="rounded-2xl border bg-white p-6 shadow-sm"><header className="mb-5 flex justify-between"><h2 className="font-black">Informar horas extra</h2><Button variant="ghost" aria-label="Cerrar formulario" onClick={()=>{setManualOpen(false);}}><X className="size-4"/></Button></header><form className="grid gap-4 md:grid-cols-3" onSubmit={event=>{event.preventDefault();create.mutate();}}>
      <label>Fecha<input className="mt-2 w-full rounded-xl border p-3" type="date" max={new Date().toLocaleDateString('en-CA')} required value={date} onChange={event=>{setDate(event.target.value);}}/></label>
      <label>Cantidad de horas<input className="mt-2 w-full rounded-xl border p-3" type="number" min="0.25" max="16" step="0.25" required value={hours} onChange={event=>{setHours(event.target.value);}}/></label>
      <label>Motivo<input className="mt-2 w-full rounded-xl border p-3" maxLength={500} value={reason} onChange={event=>{setReason(event.target.value);}}/></label>
      <Button disabled={create.isPending} className="md:col-span-3">Enviar al supervisor</Button>
    </form></article>}
    {canManage&&source==='manual'&&result.data&&<p className="text-sm text-neutral-500">Solicitudes manuales pendientes: {result.data.pending_manual}. Solo las aprobadas por RRHH se incluyen en las planillas.</p>}
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">{result.isError?<p role="alert" className="p-8 text-talca-600">{result.error.message}</p>:<div className="max-h-[36rem] overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th>Empleado</th><th>Fecha</th><th>Horas</th><th>Estado</th>{canAct&&<th>Acciones</th>}</tr></thead><tbody>
      {rows?.length===0&&<tr><td colSpan={canAct?5:4} className="p-6 text-center">Sin registros de horas extra.</td></tr>}
      {rows?.map(item=>{
        const stage=item.can_supervisor_resolve?'supervisor':'hr';
        const actionable=item.can_supervisor_resolve||item.can_hr_resolve;
        const label=item.state==='Pendiente'&&item.manually_loaded_by_employee?'Pendiente de supervisor':item.state==='Pendiente RRHH'?'Pendiente de aprobación final de RRHH':item.state;
        return <tr key={item.id} data-notification-record={item.id} className="border-t"><td className="p-4"><strong>{item.employee_name}</strong><small className="block text-neutral-500">{item.reason}</small><small className="block text-neutral-500">{item.manually_loaded_by_employee?'Declaración del operario':'Veotime'}</small></td><td className="p-4">{item.date}</td><td className="p-4 font-black">{item.hours??0}</td><td className="p-4"><span className="module-status">{label}</span>{item.observations&&<small className="mt-1 block">{item.observations}</small>}</td>{canAct&&<td className="p-4"><div className="flex flex-wrap gap-2">{actionable&&<><Button aria-label={stage==='supervisor'?'Aprobar como supervisor':'Aprobar horas extra'} disabled={decide.isPending} variant="outline" onClick={()=>{requestDecision(item.id,'approve',stage);}}><Check className="size-4"/>{stage==='supervisor'?'Aprobar y enviar a RRHH':'Aprobación final RRHH'}</Button><Button aria-label="Rechazar horas extra" disabled={decide.isPending} variant="ghost" onClick={()=>{requestDecision(item.id,'reject',stage);}}><X className="size-4"/>Rechazar</Button></>}{canManage&&<Button variant="ghost" disabled={remove.isPending} onClick={()=>{if(window.confirm('¿Eliminar este registro de horas extra? Esta acción no se puede deshacer.'))remove.mutate([item.id]);}}>Eliminar</Button>}</div></td>}</tr>;
      })}
    </tbody></table></div>}</article>
    {canManage&&<Button variant="outline" disabled={clear.isPending} onClick={()=>{if(window.prompt('Esta acción elimina TODOS los registros de horas extra. Escribí ELIMINAR para confirmar.')==='ELIMINAR')clear.mutate('ELIMINAR');}}>Vaciar registros</Button>}
  </section>;
}

