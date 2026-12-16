import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { submitOnboarding, type Requirement } from '../api/workflows';
import { Button } from './ui/button';

export function OnboardingForm({rule,status,requestId,observation,own}:{rule:Requirement;status:string;requestId:number|null;observation:string;own:boolean}) {
  const client=useQueryClient();
  const [values,setValues]=useState<Record<string,string|boolean>>({});
  const [confirmed,setConfirmed]=useState(false);
  const [file,setFile]=useState<File>();
  const send=useMutation({mutationFn:()=>submitOnboarding(rule.id,values,confirmed,file),onSuccess:async()=>{await Promise.all([client.invalidateQueries({queryKey:['onboarding']}),client.invalidateQueries({queryKey:['workflows']})]);}});
  const canSend=own&&!['Pendiente','En revisión','Aprobada'].includes(status);
  return <details className="rounded-2xl border bg-white p-5" open={status!=='Aprobada'}><summary className="cursor-pointer font-bold">{rule.titulo} · {status}{rule.obligatorio?' · Obligatorio':' · Opcional'}</summary><div className="mt-4 space-y-4">
    <p className="whitespace-pre-wrap text-sm text-neutral-600">{rule.instrucciones}</p>{rule.texto&&<div className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border p-4 text-sm">{rule.texto}</div>}
    {observation&&<p className="rounded-xl border p-3 text-sm">RRHH: {observation}</p>}{requestId&&!send.isPending&&<Link className="block font-bold text-talca-600" to={`/mis-solicitudes?tramite=${String(requestId)}${own?'':'&vista=gestion'}`}>Ver presentación e historial</Link>}
    {canSend&&<form className="space-y-4" onSubmit={e=>{e.preventDefault();send.mutate();}}>
      <div className="grid gap-4 sm:grid-cols-2">{rule.campos.map(field=><label key={field.key} className="min-w-0 text-sm font-semibold">{field.label}{field.required?' *':''}{field.type==='checkbox'?<input type="checkbox" required={field.required} className="ml-3" checked={values[field.key]===true} onChange={e=>{setValues({...values,[field.key]:e.target.checked});}}/>:field.type==='textarea'?<textarea rows={3} required={field.required} maxLength={10000} value={String(values[field.key]??'')} onChange={e=>{setValues({...values,[field.key]:e.target.value});}} className="mt-2 block w-full rounded-xl border p-3"/>:<input type={field.type} step={field.type==='number'?'any':undefined} required={field.required} maxLength={10000} value={String(values[field.key]??'')} onChange={e=>{setValues({...values,[field.key]:e.target.value});}} className="mt-2 block w-full rounded-xl border p-3"/>}</label>)}</div>
      {rule.tipo_documento_id&&<label className="block text-sm font-semibold">{rule.requiere_archivo?'Documento obligatorio':'Archivo de respaldo (opcional)'}<input aria-label={rule.requiere_archivo?'Documento obligatorio':'Archivo de respaldo (opcional)'} type="file" required={rule.requiere_archivo} className="mt-2 block w-full rounded-xl border p-3" onChange={e=>{setFile(e.target.files?.[0]);}}/><small>Hasta 20 MB. Si corresponde firma física, adjuntá el formulario firmado que indique RRHH.</small></label>}
      {rule.clase==='declaracion'&&<label className="flex items-start gap-3 text-sm"><input type="checkbox" required checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);}}/>Confirmo los datos y el texto de esta presentación. No constituye una firma digital certificada.</label>}
      {send.isError&&<p role="alert" className="text-talca-600">{send.error.message}</p>}<Button disabled={send.isPending}>Presentar a RRHH</Button>{send.isSuccess&&<p role="status">Presentación enviada para revisión.</p>}
    </form>}<small className="block text-neutral-500">Versión {rule.version}{rule.referencia_validacion?' · Referencia: '+rule.referencia_validacion:''}</small>
  </div></details>;
}
