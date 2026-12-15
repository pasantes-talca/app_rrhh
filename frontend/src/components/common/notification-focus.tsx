import { useSearchParams } from "react-router-dom";
import { useEffect, useRef } from "react";
import { Button } from "../ui/button";

export function useNotificationFocus<T extends { id:number }>(items:T[]|undefined) {
  const [params,setParams]=useSearchParams();
  const value=params.get("referencia");
  const id=value&&/^[1-9]\d*$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):undefined;
  const rows=id?items?.filter(item=>item.id===id):items;
  const positioned=useRef<number|undefined>(undefined);
  const found=Boolean(id&&rows?.length);
  useEffect(()=>{
    if(!id){positioned.current=undefined;return;}
    if(!found||positioned.current===id)return;
    const record=document.querySelector<HTMLElement>(`[data-notification-record="${String(id)}"]`);
    if(record){record.setAttribute("tabindex","-1");record.scrollIntoView({block:"center"});record.focus({preventScroll:true});positioned.current=id;}
  },[id,found]);
  const clear=()=>{const next=new URLSearchParams(params);next.delete("referencia");setParams(next);};
  const notice=id?<div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 text-sm"><p>{items===undefined?"Buscando el registro de la notificación…":rows?.length?"Registro relacionado con tu notificación.":"El registro ya no está disponible, no tenés acceso o está fuera del filtro de empresa seleccionado."}</p><Button variant="outline" onClick={clear}>Ver todos</Button></div>:null;
  return {id,rows,notice};
}
