import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ArrowUpRight,Bell,BellRing,CalendarDays,Check,CheckCheck,FileText,History,Megaphone,UserRound,X} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {dismissNotification,getNotifications,readAllNotifications,readNotification,type NotificationItem} from '../../api/rrhh';
import {notificationDate,notificationTarget,refreshNotifications} from '../../lib/notifications';
import './notifications.css';

function NoticeIcon({kind}:{kind:string}){
  const Icon=kind.includes('trilay')||kind.includes('perfil')?UserRound:kind.includes('licencia')||kind.includes('vacacion')?CalendarDays:kind.includes('noticia')?Megaphone:kind.includes('document')?FileText:BellRing;
  return <span className="notice-icon" aria-hidden="true"><Icon size={18}/></span>;
}

export function NotificationsBell({open,onOpenChange}:{open:boolean;onOpenChange:(open:boolean)=>void}){
  const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
  const client=useQueryClient();
  const result=useQuery({queryKey:['notifications'],queryFn:getNotifications,refetchInterval:60_000});
  const [message,setMessage]=useState('');
  const unread=result.data?.filter(item=>!item.read).length??0;
  const read=useMutation({mutationFn:readNotification,onSuccess:(_data,id)=>{
    client.setQueryData<NotificationItem[]>(['notifications'],previous=>previous?.map(item=>item.id===id?{...item,read:true}:item));
    void refreshNotifications(client);
  }});
  const all=useMutation({mutationFn:readAllNotifications,onSuccess:()=>{void refreshNotifications(client);setMessage('Notificaciones marcadas como leídas.');}});
  const dismiss=useMutation({mutationFn:dismissNotification,onSuccess:(_data,id)=>{
    client.setQueryData<NotificationItem[]>(['notifications'],previous=>previous?.filter(item=>item.id!==id));
    setMessage('Aviso quitado de la campanita. Sigue en tu historial.');
    panel.current?.focus({preventScroll:true});
    void refreshNotifications(client);
  }});
  useEffect(()=>{
    if(!open)return;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))onOpenChange(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){onOpenChange(false);trigger.current?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[open,onOpenChange]);
  const busy=read.isPending||all.isPending||dismiss.isPending;
  const close=()=>{onOpenChange(false);};
  return <div ref={root} className="native-dropdown notifications-root">
    <button ref={trigger} type="button" className="notification-button" aria-label={`Notificaciones: ${String(unread)} sin leer`}
      aria-expanded={open} aria-controls={open?'notifications-panel':undefined} onClick={()=>{
        if(!open){void result.refetch();setMessage('');read.reset();dismiss.reset();all.reset();}
        onOpenChange(!open);
      }}><Bell size={20}/>{unread>0&&<span className="notification-badge" aria-hidden="true">{unread<100?unread:'99+'}</span>}</button>
    {open&&<div ref={panel} id="notifications-panel" tabIndex={-1} role="region" aria-label="Notificaciones recientes" className="native-popover notification-dropdown notifications-panel">
      <header className="notice-heading"><span className="notice-heading-icon"><BellRing size={21}/></span><div><h2>Notificaciones</h2><p>{unread>0?`${String(unread)} sin leer`:'Estás al día'}</p></div>
        <button type="button" className="notice-action" aria-label="Cerrar notificaciones" onClick={close}><X size={18}/></button></header>
      <div className="notice-toolbar"><span>Recientes</span><button type="button" disabled={busy||!unread} onClick={()=>{all.mutate();}}><CheckCheck size={15}/>Marcar todas como leídas</button></div>
      {message&&<p role="status" className="notice-feedback">{message}</p>}
      {[result,read,all,dismiss].filter(item=>item.isError).map((item,index)=><p key={index} role="alert" className="notice-error">{item.error.message}</p>)}
      <div className="notice-list">
        {result.isPending&&<p role="status" className="notice-empty">Cargando notificaciones…</p>}
        {result.data?.length===0&&<div className="notice-empty"><Bell size={28}/><strong>No hay avisos en la campanita</strong><p>Podés consultar los anteriores en el historial.</p></div>}
        {result.data?.slice(0,20).map(item=>{
          const target=notificationTarget(item.target_url);
          const content=<><NoticeIcon kind={item.kind}/><span className="notice-copy"><strong>{item.title}</strong><span className="notice-preview">{item.kind==='cambio_perfil_rrhh'?'Un empleado actualizó sus datos. Abrí el aviso para ver los cambios.':item.message}</span><time dateTime={item.created_at}>{notificationDate(item.created_at)}</time><span className="notice-status">{item.read?<><CheckCheck size={12}/>Leída</>:<><i/>Sin leer</>}</span></span>{target&&<ArrowUpRight size={15} aria-hidden="true"/>}</>;
          return <article key={item.id} className={`notice-row${item.read?'':' is-unread'}`} aria-label={item.title}>
            {target?<Link className="notice-main" to={target} onClick={()=>{if(!item.read)read.mutate(item.id);close();}}>{content}</Link>:<div className="notice-main">{content}</div>}
            <div className="notice-actions">
              {!item.read&&<button type="button" className="notice-action" disabled={busy} aria-label={`Marcar como leída: ${item.title}`} title="Marcar como leída" onClick={()=>{read.mutate(item.id);}}><Check size={17}/></button>}
              <button type="button" className="notice-action" disabled={busy} aria-label={`Quitar de la campanita: ${item.title}`} title="Quitar de la campanita, conservar en el historial" onClick={()=>{dismiss.mutate(item.id);}}><X size={17}/></button>
            </div>
          </article>;
        })}
      </div>
      <footer className="notice-footer"><Link to="/notificaciones" onClick={close}><History size={17}/>Ver historial completo<ArrowUpRight size={15}/></Link><small>La cruz sólo quita el aviso de esta lista.</small></footer>
    </div>}
  </div>;
}
