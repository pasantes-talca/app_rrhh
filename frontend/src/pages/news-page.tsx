import { useNotificationFocus } from '../components/common/notification-focus';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Megaphone, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CommunicationAcknowledgement } from '../components/common/communication-acknowledgement';
import { NewsAudience } from '../components/common/news-audience';
import { NewsDesigner } from '../components/news/news-designer';
import { NewsPoster } from '../components/news/news-poster';
import { newNewsDesign } from '../lib/news-design';
import { hasRole } from '../lib/roles';
import { Button } from '../components/ui/button';
import { deleteNews, getCurrentUser, getNews, getNewsRecipients, saveNews, type NewsInput, type NewsItem } from '../api/rrhh';
import '../components/news/news-editor.css';

const emptyForm:NewsInput={title:'',content:'',design:newNewsDesign('comunicado'),visibleToAll:true,isImportantDate:false,importantDate:'',requiresAcknowledgement:false,audienceMode:'todos',includedEmployeeIds:[],excludedEmployeeIds:[],publishFrom:null,publishUntil:null};
const field='mt-2 h-11 w-full min-w-0 rounded-xl border border-neutral-300 px-3';
const zone='America/Argentina/Buenos_Aires';
function localInput(value?:string|null){
  if(!value)return '';
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));
  const part=(type:Intl.DateTimeFormatPartTypes)=>parts.find(p=>p.type===type)?.value??'';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}
const fromInput=(value:string)=>value?new Date(`${value}:00-03:00`).toISOString():null;
const showDate=(value:string)=>new Date(value).toLocaleString('es-AR',{timeZone:zone,dateStyle:'short',timeStyle:'short',hourCycle:'h23'});

export function NewsPage(){
  const client=useQueryClient();
  const session=useQuery({queryKey:['session'],queryFn:getCurrentUser,retry:false});
  const canManage=session.data?.can_publish_news??false;
  const result=useQuery({queryKey:['news',canManage],queryFn:()=>getNews(canManage),enabled:!!session.data,refetchInterval:30000});
  const focus=useNotificationFocus(result.data);
  const [editing,setEditing]=useState<NewsItem|null>(null);
  const [form,setForm]=useState<NewsInput>(emptyForm);
  const [artworkReady,setArtworkReady]=useState(true);
  const [open,setOpen]=useState(false);
  const editorHeading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{if(open)editorHeading.current?.focus();},[open]);
  const [scheduled,setScheduled]=useState(false);
  const [ending,setEnding]=useState(false);
  const [start,setStart]=useState(''),[end,setEnd]=useState('');
  const [openedAt,setOpenedAt]=useState(()=>Date.now());
  const [notice,setNotice]=useState('');
  const recipients=useQuery({queryKey:['news-recipients'],queryFn:getNewsRecipients,enabled:canManage&&open,staleTime:30000});
  const refresh=()=>{for(const key of ['news','featured-news','dashboard','notifications'])void client.invalidateQueries({queryKey:[key]});};
  const close=()=>{setOpen(false);setEditing(null);setForm(emptyForm);};
  const save=useMutation({mutationFn:()=>saveNews({...form,publishFrom:scheduled?fromInput(start):editing?.publish_from&&new Date(editing.publish_from).getTime()<=openedAt?editing.publish_from:null,publishUntil:ending?fromInput(end):null},editing?.id),onSuccess:item=>{
    setNotice(item.publication_status==='scheduled'&&item.publish_from?`Programación guardada. La noticia se publicará automáticamente el ${showDate(item.publish_from)} (hora de Argentina). No necesitás volver a entrar.`:editing?'Cambios guardados.':'Noticia publicada. Ya está disponible para sus destinatarios.');
    refresh();close();
  }});
  const remove=useMutation({mutationFn:deleteNews,onSuccess:refresh});
  const begin=(item:NewsItem|null)=>{
    save.reset();setNotice('');setOpenedAt(Date.now());setEditing(item);setScheduled(!!item?.publish_from&&new Date(item.publish_from).getTime()>Date.now());setEnding(!!item?.publish_until);
    setStart(localInput(item?.publish_from));setEnd(localInput(item?.publish_until));
    setForm(item?{title:item.title,content:item.content,design:item.design??newNewsDesign('comunicado'),visibleToAll:item.visible_to_all,isImportantDate:item.is_important_date,importantDate:item.important_date??'',requiresAcknowledgement:item.requires_acknowledgement??false,
      audienceMode:item.audience_mode==='seleccion'||!item.visible_to_all?'seleccion':'todos',includedEmployeeIds:item.included_employee_ids??[],excludedEmployeeIds:item.excluded_employee_ids??[]}:emptyForm);
    setOpen(true);
  };
  const invalidPeriod=ending&&!!end&&((scheduled&&!!start&&end<=start)||(!scheduled&&new Date(`${end}:00-03:00`).getTime()<=openedAt));
  const invalidStart=scheduled&&!!start&&new Date(`${start}:00-03:00`).getTime()<=openedAt;
  const invalidAudience=form.audienceMode==='seleccion'&&!form.includedEmployeeIds?.length;
  return <section className="mx-auto max-w-6xl space-y-7">{!open&&focus.notice}
    {!open&&<div className="flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-black uppercase tracking-[.2em] text-talca-500">Comunicaciones</p><h1 className="text-3xl font-black">Noticias</h1><p className="mt-2 text-neutral-500">Novedades y anuncios de Talca.</p>{canManage&&<p className="mt-2 text-xs text-neutral-500">Gestión de noticias: también ves las programadas y las finalizadas.</p>}</div>{canManage&&<Button onClick={()=>{begin(null);}}><Plus className="size-4"/>Publicar noticia</Button>}</div>}
    {!open&&notice&&<p role="status" className="rounded-xl border border-neutral-200 p-4 text-sm">{notice}</p>}
    {open&&<article className="news-editor" aria-labelledby="news-editor-title">
      <header className="news-editor-header"><div><p className="news-editor-eyebrow">Comunicaciones · Editor</p><h1 id="news-editor-title" ref={editorHeading} tabIndex={-1}>{editing?'Editar noticia':'Nueva noticia'}</h1><p>Completá los datos y mirá cómo queda antes de publicar.</p></div><Button type="button" variant="outline" aria-label="Cerrar formulario de noticia" onClick={close}><X className="size-4"/>Volver al muro</Button></header>
      <form className="grid min-w-0 gap-5" onSubmit={event=>{event.preventDefault();if(artworkReady&&(!scheduled||!!start)&&!invalidStart&&!invalidPeriod&&!invalidAudience)save.mutate();}}>
        <NewsDesigner key={editing?.id??'new'} form={form} onChange={setForm} onPublishReadyChange={setArtworkReady} existingImage={editing?.has_image?`/api/v1/news/${String(editing.id)}/image?manage=1`:undefined}>
        <section className="news-publication-fields" aria-label="Destinatarios y publicación">
        <h3 className="font-bold">3. Destinatarios y publicación</h3>
        {editing?.audience_mode==='legacy'&&!editing.visible_to_all&&<p role="status" className="text-sm">Esta noticia tenía un destinatario por empresa o sector. Elegí las personas antes de guardar; no se hará pública automáticamente.</p>}
        <NewsAudience form={form} onChange={setForm} people={recipients.data??[]} loading={recipients.isPending} error={recipients.error?.message}/>
        <fieldset className="news-publication-timing min-w-0 space-y-4 rounded-xl border border-neutral-200 p-4"><legend className="px-2 font-bold">¿Cuándo querés publicarla?</legend>
          <div className="news-publication-options">
            <label className="news-publication-option"><input type="radio" name="news-start" aria-label="Publicar ahora" checked={!scheduled} onChange={()=>{setScheduled(false);}}/><span><strong>Publicar ahora</strong><small>Estará disponible al guardar.</small></span></label>
            <label className="news-publication-option"><input type="radio" name="news-start" aria-label="Programar fecha y hora" checked={scheduled} onChange={()=>{setScheduled(true);}}/><span><strong>Programar fecha y hora</strong><small>Se publicará sola en el momento que elijas.</small></span></label>
          </div>
          {scheduled&&<label className="block min-w-0 text-sm font-semibold">Fecha y hora de publicación<input type="datetime-local" value={start} onChange={event=>{setStart(event.target.value);}} required min={localInput(new Date(openedAt+60000).toISOString())} aria-describedby="news-publish-help" aria-invalid={invalidStart||undefined} className={field}/></label>}
          <p id="news-publish-help" role="status" className="news-publication-summary">{scheduled?start&&!invalidStart?`Al guardar, quedará programada para el ${showDate(`${start}:00-03:00`)}. Se publicará automáticamente; no necesitás volver a entrar ni dejar esta pantalla abierta.`:'Elegí cuándo publicarla y guardá la programación. Hasta ese momento, los destinatarios no podrán verla.':editing?.publication_status==='published'?'La noticia ya está publicada. Al guardar se actualizará para sus destinatarios.':'Al guardar, la noticia se publicará inmediatamente para los destinatarios elegidos.'}</p>
          {invalidStart&&<p role="alert" className="text-sm text-talca-600">Elegí una fecha y hora futuras o seleccioná «Publicar ahora».</p>}
          <p className="text-xs text-neutral-500">Fecha y hora de Argentina (UTC−3). La publicación automática requiere que el servidor de Talca Capital Humano esté encendido.</p>
          <div className="min-w-0 border-t border-neutral-200 pt-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ending} onChange={event=>{setEnding(event.target.checked);}}/>Definir fecha y hora de finalización</label>{ending&&<label className="mt-3 block text-sm font-semibold">Visible hasta<input type="datetime-local" value={end} onChange={event=>{setEnd(event.target.value);}} required min={scheduled?start:undefined} className={field}/></label>}<p className="mt-2 text-xs text-neutral-500">{ending?'Al finalizar, se ocultará automáticamente sin borrarse.':'Opcional. Sin finalización, la noticia permanece visible.'}</p></div>
          {invalidPeriod&&<p role="alert" className="text-sm text-talca-600">La finalización debe ser posterior al inicio y, si publicás ahora, estar en el futuro.</p>}
        </fieldset>
        <div className="space-y-2 rounded-xl border border-neutral-200 p-4"><label className="flex items-start gap-3 text-sm font-bold"><input className="mt-1" type="checkbox" checked={form.requiresAcknowledgement??false} onChange={event=>{setForm({...form,requiresAcknowledgement:event.target.checked});}}/>Pedir que confirmen que leyeron la noticia</label><p className="text-sm text-neutral-500">Cada destinatario verá el botón «Confirmar lectura». RRHH y Administración podrán consultar quién confirmó y quién tiene la lectura pendiente. No es una firma digital.</p></div>
        <div className="space-y-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isImportantDate} onChange={event=>{setForm({...form,isImportantDate:event.target.checked});}}/>Vincular a fecha importante</label>{form.isImportantDate&&<label className="block text-sm font-semibold">Fecha del evento<input type="date" value={form.importantDate} onChange={event=>{setForm({...form,importantDate:event.target.value});}} required className={field}/></label>}<p className="text-xs text-neutral-500">La noticia aparece en el calendario desde su publicación y, si elegís una fecha de evento, también ese día. Se respeta su vigencia y sus destinatarios.</p></div>
        </section>
        {save.isError&&<p role="alert" className="text-sm text-talca-600">{save.error.message}</p>}
        <div className="news-editor-actions"><Button disabled={!artworkReady||save.isPending||(scheduled&&!start)||invalidStart||invalidPeriod||invalidAudience}>{save.isPending?'Guardando…':editing?'Guardar cambios':scheduled?'Guardar programación':'Publicar ahora'}</Button><Button type="button" variant="outline" onClick={close}>Cancelar</Button></div>
        </NewsDesigner>
      </form>
    </article>}
    {!open&&<>{remove.isError&&<p role="alert">{remove.error.message}</p>}
    {result.isPending&&<p role="status">Cargando noticias…</p>}
    {!result.isPending&&!result.isError&&result.data.length===0&&<p role="status" className="rounded-2xl border p-6">Todavía no hay noticias publicadas.</p>}
    {result.isError?<p role="alert" className="rounded-2xl bg-talca-50 p-5 text-talca-600">{result.error.message}</p>:<div className="grid gap-5 md:grid-cols-2">{focus.rows?.map(item=><article key={item.id} data-notification-record={item.id} className="min-w-0 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
      <NewsPoster title={item.title} content={item.content} design={item.design} imageSrc={item.has_image?`/api/v1/news/${String(item.id)}/image${canManage?'?manage=1':''}`:undefined}/>
      <div className="p-6"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><Megaphone className="size-6 shrink-0 text-talca-500"/>{item.is_important_date&&<span className="flex items-center gap-1 rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700"><CalendarDays className="size-3"/>{item.important_date}</span>}</div>
        {canManage&&<div className="mb-3 space-y-1 text-xs text-neutral-500"><p className="font-bold">{item.publication_status==='scheduled'?'Programada':item.publication_status==='expired'?'Finalizada':'Publicada'} · {item.audience_mode==='seleccion'?`${String(item.included_employee_ids?.length??0)} destinatarios`:item.audience_mode==='todos'?`Todos${item.excluded_employee_ids?.length?` excepto ${String(item.excluded_employee_ids.length)}`:''}`:'Audiencia anterior'}</p>{item.publish_from&&<p>Desde {showDate(item.publish_from)}{item.publish_until?` hasta ${showDate(item.publish_until)}`:' · Sin finalización'}</p>}</div>}
        {item.requires_acknowledgement&&item.publication_status!=='scheduled'&&item.publication_status!=='expired'&&(item.can_read!==false||hasRole(session.data,'administrador','recursos_humanos'))&&<CommunicationAcknowledgement kind="noticia" id={item.id} trackingOnly={item.can_read===false} canManage={hasRole(session.data,'administrador','recursos_humanos')}/>}
        {canManage&&<div className="mt-5 flex flex-wrap gap-2"><Button variant="outline" onClick={()=>{begin(item);}}><Pencil className="size-4"/>Editar</Button><Button variant="ghost" onClick={()=>{if(window.confirm('¿Eliminar esta noticia?'))remove.mutate(item.id);}}><Trash2 className="size-4"/>Eliminar</Button></div>}
      </div>
    </article>)}</div>}</>}
  </section>;
}
