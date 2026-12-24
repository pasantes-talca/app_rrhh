import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {ArrowUpRight,Bell,CheckCheck,ChevronLeft,ChevronRight,History,RotateCcw} from 'lucide-react';
import {useState} from 'react';
import {Link} from 'react-router-dom';
import {Button} from '../components/ui/button';
import {getNotificationHistory,readAllNotifications,readNotification,restoreNotification,type NotificationState} from '../api/rrhh';
import {notificationDate,notificationTarget,refreshNotifications} from '../lib/notifications';
import '../components/layout/notifications.css';

export function NotificationsPage(){
  const client=useQueryClient();
  const [page,setPage]=useState(1),[state,setState]=useState<NotificationState>('all');
  const [message,setMessage]=useState('');
  const result=useQuery({queryKey:['notification-history',page,state],queryFn:()=>getNotificationHistory(page,state),refetchOnMount:'always'});
  const refresh=()=>refreshNotifications(client);
  const read=useMutation({mutationFn:readNotification,onSuccess:()=>{void refresh();}});
  const all=useMutation({mutationFn:readAllNotifications,onSuccess:()=>{setMessage('Todas las notificaciones están marcadas como leídas.');setPage(1);void refresh();}});
  const restore=useMutation({mutationFn:restoreNotification,onSuccess:()=>{setMessage('El aviso vuelve a mostrarse en la campanita.');void refresh();}});
  const busy=read.isPending||all.isPending||restore.isPending;
  const pages=Math.max(1,Math.ceil((result.data?.count??0)/(result.data?.page_size??20)));
  return <section className="notification-history mx-auto max-w-5xl space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-black uppercase tracking-[.2em] text-talca-500">Mi cuenta</p><h1 className="flex items-center gap-3 text-3xl font-black"><History className="size-7"/>Historial de notificaciones</h1><p className="mt-2 text-neutral-500">Acá se conservan tus avisos, incluso los que quitaste de la campanita.</p></div><Button variant="outline" disabled={busy||!result.data?.unread_count} onClick={()=>{all.mutate();}}><CheckCheck className="size-4"/>Marcar todas como leídas</Button></header>
    <nav aria-label="Filtrar historial de notificaciones" className="flex flex-wrap items-center gap-2 rounded-2xl border bg-white p-2">
      {([['all','Todas'],['unread','Sin leer'],['read','Leídas']] as const).map(([value,label])=><Button key={value} variant={state===value?'default':'ghost'} aria-pressed={state===value} onClick={()=>{setState(value);setPage(1);}}>{label}</Button>)}
      {result.data&&<span className="ml-auto px-3 text-xs text-neutral-500">{result.data.count} avisos · {result.data.unread_count} sin leer</span>}
    </nav>
    {result.isPending&&<p role="status">Cargando historial…</p>}
    {[result,read,all,restore].filter(item=>item.isError).map((item,index)=><p key={index} role="alert" className="text-talca-600">{item.error.message}</p>)}
    {message&&<p role="status" className="rounded-xl border p-4 text-sm">{message}</p>}
    <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      {result.data?.items.length===0&&<p className="p-10 text-center text-neutral-500">{state==='all'?'Todavía no tenés notificaciones.':'No hay notificaciones con este filtro.'}</p>}
      {result.data?.items.map(item=>{
        const target=notificationTarget(item.target_url);
        const content=<><span className="notice-icon"><Bell size={18}/></span><div><h2>{item.title}</h2><p>{item.message}</p>{target&&<span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-talca-600">{item.target_label??'Ver detalle'}<ArrowUpRight size={15}/></span>}<div className="history-meta"><time dateTime={item.created_at}>{notificationDate(item.created_at)}</time><span className="history-pill">{item.read?'Leída':'Sin leer'}</span>{item.hidden_in_bell&&<span className="history-pill">Quitada de la campanita</span>}</div></div></>;
        return <article key={item.id} aria-label={item.title} className={`notification-history-row${item.read?'':' is-unread'}`}>
          {target?<Link className="history-main" to={target} onClick={()=>{if(!item.read)read.mutate(item.id);}}>{content}</Link>:<div className="history-main">{content}</div>}
          <div className="history-row-actions">
            {!item.read&&<Button variant="outline" disabled={busy} aria-label={`Marcar como leída: ${item.title}`} onClick={()=>{read.mutate(item.id);}}><CheckCheck size={15}/>Marcar como leída</Button>}
            {item.hidden_in_bell&&<Button variant="ghost" disabled={busy} aria-label={`Volver a mostrar en la campanita: ${item.title}`} onClick={()=>{restore.mutate(item.id);}}><RotateCcw size={15}/>Volver a la campanita</Button>}
            {!target&&<small className="text-neutral-500">El registro asociado ya no está disponible o no tenés acceso.</small>}
          </div>
        </article>;
      })}
    </div>
    {result.data&&<nav aria-label="Páginas del historial" className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-neutral-500">Página {page} de {pages}</span><div className="flex gap-2"><Button variant="outline" disabled={page<=1||result.isFetching} onClick={()=>{setPage(value=>value-1);}}><ChevronLeft size={16}/>Anterior</Button><Button variant="outline" disabled={page>=pages||result.isFetching} onClick={()=>{setPage(value=>value+1);}}>Siguiente<ChevronRight size={16}/></Button></div></nav>}
  </section>;
}

