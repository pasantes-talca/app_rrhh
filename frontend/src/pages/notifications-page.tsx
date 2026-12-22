import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Bell, CheckCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";
import { getNotifications, readAllNotifications, readNotification } from "../api/rrhh";

export function NotificationsPage() {
  const client=useQueryClient();
  const result=useQuery({queryKey:["notifications"],queryFn:getNotifications,refetchOnMount:"always"});
  const [message,setMessage]=useState("");
  const refresh=()=>client.invalidateQueries({queryKey:["notifications"]});
  const read=useMutation({mutationFn:readNotification,onSuccess:()=>{void refresh();}});
  const all=useMutation({mutationFn:readAllNotifications,onSuccess:()=>{void refresh();}});
  return <section className="mx-auto max-w-5xl space-y-7">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-black uppercase tracking-[.2em] text-talca-500">Mi cuenta</p><h1 className="text-3xl font-black">Notificaciones</h1><p className="mt-2 text-neutral-500">Abrí un aviso para consultar la ficha del empleado, documento o solicitud.</p></div><Button variant="outline" disabled={all.isPending} onClick={()=>{all.mutate();}}><CheckCheck className="size-4"/>Marcar todas leídas</Button></header>
    {result.isPending && <p role="status">Cargando notificaciones…</p>}
    {[result,read,all].filter(item=>item.isError).map((item,index)=><p key={index} role="alert" className="text-talca-600">{item.error.message}</p>)}
    {message && <p role="status" className="rounded-xl border p-4 text-sm">{message}</p>}
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      {result.data?.length===0 ? <p className="p-10 text-center text-neutral-500">No tenés notificaciones.</p> : result.data?.map(item=>{
        const target=item.target_url?.startsWith("/")&&!item.target_url.startsWith("//")&&!item.target_url.includes("\\")?item.target_url:null;
        const content=<><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-talca-600 shadow-sm"><Bell className="size-5"/></span><span className="min-w-0 flex-1"><strong>{item.title}</strong><span className="mt-1 block max-h-72 overflow-y-auto whitespace-pre-wrap break-words text-sm text-neutral-600">{item.message}</span>{item.target_label && <span className="mt-2 block text-sm font-semibold">{item.target_label}</span>}<small className="mt-2 block text-neutral-400">{new Date(item.created_at).toLocaleString("es-AR")}</small><span className="mt-2 block text-xs font-semibold text-talca-600">{target?"Ver detalle":"Registro no disponible"}</span></span>{!item.read&&<span className="mt-2 size-2 shrink-0 rounded-full bg-talca-500"/>}{target&&<ArrowUpRight className="size-4 shrink-0"/>}</>;
        const className="flex w-full items-start gap-4 border-b p-5 text-left last:border-0 hover:bg-neutral-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-talca-500 "+(item.read?"bg-white":"bg-talca-50");
        const mark=()=>{if(!item.read)read.mutate(item.id);};
        return target?<Link key={item.id} to={target} onClick={mark} className={className}>{content}</Link>:<button key={item.id} onClick={()=>{mark();setMessage("Este aviso no tiene un registro disponible, fue eliminado o ya no tenés permiso para consultarlo.");}} className={className}>{content}</button>;
      })}
    </article>
  </section>;
}

