import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { confirmAcknowledgement, getAcknowledgement, getReaders } from '../../api/workflows';
import { Button } from '../ui/button';

export function CommunicationAcknowledgement({kind,id,canManage=false,trackingOnly=false}:{kind:'noticia';id:number;canManage?:boolean;trackingOnly?:boolean}) {
  const client=useQueryClient();
  const [acceptedVersion,setAcceptedVersion]=useState<string>();
  const [showReaders,setShowReaders]=useState(false);
  const result=useQuery({queryKey:['communication-ack',kind,id],queryFn:()=>getAcknowledgement(kind,id),enabled:!trackingOnly});
  const confirmed=Boolean(result.data&&acceptedVersion===result.data.version_hash);
  const readers=useQuery({queryKey:['communication-readers',kind,id],queryFn:()=>getReaders(kind,id),enabled:canManage&&showReaders});
  const save=useMutation({mutationFn:()=>confirmAcknowledgement(kind,id,result.data?.version_hash??''),onSuccess:()=>{void client.invalidateQueries({queryKey:['communication-ack',kind,id]});void client.invalidateQueries({queryKey:['communication-readers',kind,id]});}});
  return <section className="mt-5 space-y-3 rounded-xl border p-4" aria-label="Acuse de lectura">
    <h3 className="font-bold">Confirmación de lectura</h3>{trackingOnly?<p className="text-sm">No sos destinatario. Podés consultar el seguimiento como gestor, sin confirmar una lectura propia.</p>:result.data?.confirmed?<p role="status" className="text-sm">Confirmaste la lectura de esta versión el {new Date(result.data.confirmed_at??'').toLocaleString('es-AR')}.</p>:<><label className="flex items-start gap-3 text-sm"><input type="checkbox" disabled={!result.data||save.isPending} checked={confirmed} onChange={e=>{setAcceptedVersion(e.target.checked?result.data?.version_hash:undefined);}}/>Declaro que leí la versión actual de esta comunicación.</label><Button variant="outline" disabled={!confirmed||!result.data||save.isPending} onClick={()=>{save.mutate();}}>Confirmar lectura</Button></>}
    <small className="block text-neutral-500">Acuse declarado por el usuario. No es una firma digital certificada. Si cambia el texto, se requiere un acuse nuevo.</small>
    {[result,save,readers].filter(q=>q.isError).map((q,i)=><p key={i} role="alert" className="text-sm text-talca-600">{q.error.message}</p>)}
    {canManage&&<Button variant="ghost" onClick={()=>{setShowReaders(!showReaders);}}>{showReaders?'Ocultar seguimiento':'Ver seguimiento de lectura'}</Button>}
    {showReaders&&readers.data&&<div className="max-h-64 overflow-auto text-sm"><p className="mb-3">{readers.data.confirmed} confirmados · {readers.data.pending} pendientes</p>{readers.data.people.map(p=><div key={p.user_id} className="border-t py-2">{p.name} · {p.confirmed?'Confirmado':'Pendiente'}</div>)}</div>}
  </section>;
}
