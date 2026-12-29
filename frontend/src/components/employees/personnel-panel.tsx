import {useQuery} from '@tanstack/react-query';
import {ArrowRight,BriefcaseBusiness,Building2,Check,ContactRound,LoaderCircle,MapPin,ShieldCheck,UserRoundCheck,X} from 'lucide-react';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useBlocker} from 'react-router-dom';
import {getEmployeeEditor,type EmployeeEditor} from '../../api/employees';
import {employmentStatusLabel} from '../../lib/employment';
import {Button} from '../ui/button';
import {EmployeeAvatar} from './employee-avatar';
import {EmployeeCreate} from './employee-create';
import {EmployeeEdit} from './employee-edit';
import {EmploymentStatus} from './employment-status';
import {SupervisorAssignment} from './supervisor-assignment';

export type PersonnelView='summary'|'data'|'supervisor'|'status';
const tabs=[['summary','Resumen'],['data','Datos'],['supervisor','Supervisor'],['status','Estado laboral']] as const;
type Props={employeeId:number|null;creating:boolean;name?:string|undefined;photoUrl?:string|null|undefined;view:PersonnelView;onClose:()=>void;onView:(view:PersonnelView)=>void;onCreated:(id:number)=>void};

function date(value:string|null){return value&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):value;}
function Summary({data,onView}:{data:EmployeeEditor;onView:Props['onView']}){
  const values=data.values;
  const shared=data.supervisor_id?[]:data.shared_supervisors??[];
  const assigned=Boolean(data.supervisor_id||shared.length);
  const available=assigned&&data.supervisor_has_account;
  const catalog=(key:'companies'|'sectors'|'positions'|'schedules',id:number|null)=>data.catalogs[key].find(item=>item.id===id)?.name;
  const company=catalog('companies',values.empresa_id),sector=catalog('sectors',values.sector_id),position=catalog('positions',values.puesto_id);
  const blocks=[
    {title:'Información laboral',icon:<BriefcaseBusiness size={17}/>,rows:[['Empresa',company],['Plaza',values.employee_data.plaza],['Sector',sector],['Puesto',position],['Fecha de ingreso original',date(values.fecha_ingreso)],['Último reingreso',date(data.fecha_reingreso??null)],['Fecha de egreso',date(values.employee_data.fecha_egreso??null)],['Jornada',catalog('schedules',values.jornada_id)]]},
    {title:'Datos personales',icon:<ContactRound size={17}/>,rows:[['DNI',values.dni],['CUIL',values.cuil],['Fecha de nacimiento',date(values.fecha_nacimiento)],['Género',values.genero]]},
    {title:'Contacto',icon:<MapPin size={17}/>,rows:[['Correo',values.correo],['Teléfono',values.telefono],['Domicilio',values.employee_data.domicilio_completo||values.domicilio],['Provincia',values.provincia]]},
  ];
  return <div className="personnel-summary">
    <section className={`personnel-supervisor-card${!available?' needs-assignment':''}`}><span className="personnel-card-icon"><UserRoundCheck size={22}/></span><div><small>SUPERVISOR PARA SOLICITUDES</small><h3>{assigned&&!available?'Sin supervisor disponible':shared.length?'Supervisión compartida':data.supervisor_name||'Sin supervisor asignado'}</h3><p>{assigned&&!available?'La asignación anterior se conserva, pero RRHH debe revisar el estado o asignar un supervisor activo.':shared.length?shared.map(person=>person.name).join(' · '):data.supervisor_id?'Revisa primero las licencias, vacaciones y horas extra.':'Asigná quién revisará primero las solicitudes de esta persona.'}</p></div><button type="button" disabled={!data.can_edit} onClick={()=>{onView('supervisor');}}>{assigned?'Cambiar':'Asignar'}<ArrowRight size={15}/></button></section>
    {blocks.map(block=><section className="personnel-summary-section" key={block.title}><h3>{block.icon}{block.title}</h3><dl>{block.rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd className={!value?'is-missing':''}>{value||'Sin informar'}</dd></div>)}</dl></section>)}
    <Button variant="outline" disabled={!data.can_edit} onClick={()=>{onView('data');}}>Editar datos del empleado<ArrowRight size={16}/></Button>
  </div>;
}

export function PersonnelPanel({employeeId,creating,name,photoUrl,view,onClose,onView,onCreated}:Props){
  const panel=useRef<HTMLElement>(null),closeButton=useRef<HTMLButtonElement>(null);
  const dirty=useRef(false),busy=useRef(false),closeRef=useRef(onClose);
  const [saving,setSaving]=useState(false);
  useLayoutEffect(()=>{closeRef.current=onClose;});
  const editor=useQuery({queryKey:['employee-editor',employeeId,''],queryFn:()=>getEmployeeEditor(employeeId??0,''),enabled:employeeId!==null&&!creating});
  const data=editor.data;
  const displayName=data?.values.nombre_apellido||name||'Ficha del empleado';
  const blocker=useBlocker(()=>dirty.current||busy.current);
  useEffect(()=>{
    if(blocker.state!=='blocked')return;
    if(busy.current){blocker.reset();return;}
    if(window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos y continuar?')){dirty.current=false;blocker.proceed();}else blocker.reset();
  },[blocker]);
  useLayoutEffect(()=>{
    const previous=document.activeElement;
    const element=panel.current;
    const originalOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const overlay=element?.parentElement;
    const siblings=overlay?.parentElement?Array.from(overlay.parentElement.children).filter((item):item is HTMLElement=>item instanceof HTMLElement&&item!==overlay):[];
    const inert=siblings.map(item=>item.inert);
    siblings.forEach(item=>{item.inert=true;});
    closeButton.current?.focus({preventScroll:true});
    const keyboard=(event:KeyboardEvent)=>{
      if(event.target instanceof Element&&event.target.closest('.searchable-select-popup'))return;
      if(event.key==='Escape'){event.preventDefault();if(!busy.current)closeRef.current();return;}
      if(event.key!=='Tab'||!element)return;
      const focusable=Array.from(element.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex="0"]')).filter(item=>!item.matches(':disabled')&&!item.closest('details:not([open])')&&item.getClientRects().length>0);
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
    };
    const focus=(event:FocusEvent)=>{
      if(event.target instanceof Element&&!element?.contains(event.target)&&!event.target.closest('.searchable-select-popup'))closeButton.current?.focus({preventScroll:true});
    };
    const unload=(event:BeforeUnloadEvent)=>{if(dirty.current||busy.current)event.preventDefault();};
    document.addEventListener('keydown',keyboard);document.addEventListener('focusin',focus);window.addEventListener('beforeunload',unload);
    return ()=>{
      document.body.style.overflow=originalOverflow;
      siblings.forEach((item,index)=>{item.inert=inert[index]??false;});
      document.removeEventListener('keydown',keyboard);document.removeEventListener('focusin',focus);window.removeEventListener('beforeunload',unload);
      if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true});
    };
  },[]);
  const callbacks={onDirtyChange:(value:boolean)=>{dirty.current=value;},onBusyChange:(value:boolean)=>{busy.current=value;setSaving(value);}};
  const company=data?.catalogs.companies.find(item=>item.id===data.values.empresa_id)?.name||'Sin empresa';
  return createPortal(<div className="personnel-overlay portal-module" onClick={event=>{if(event.target===event.currentTarget&&!busy.current)onClose();}}><aside ref={panel} className="personnel-panel" role="dialog" aria-modal="true" aria-labelledby="personnel-title" aria-describedby="personnel-description">
    <header className="personnel-panel-top"><div><span className="roster-eyebrow">{creating?'NUEVA FICHA':'FICHA DEL EMPLEADO'}</span><p id="personnel-description">{creating?'Registrá los datos de una nueva persona.':'Consultá o gestioná esta ficha sin salir de la nómina.'}</p></div><button ref={closeButton} type="button" className="personnel-close" disabled={saving} aria-label="Cerrar ficha" onClick={onClose}><X size={21}/></button></header>
    {!creating&&<><div className="personnel-identity"><EmployeeAvatar name={displayName} photoUrl={photoUrl??null} initials/><div><h2 id="personnel-title">{displayName}</h2><p>{data?.values.legajo?`Legajo ${data.values.legajo}`:'Sin legajo'}<span>·</span>{company}</p></div>{data&&<span className={`roster-status ${data.estado==='Activo'?'is-active':data.estado==='Baja'?'is-inactive':'is-neutral'}`}><i aria-hidden="true"/>{employmentStatusLabel(data.estado)}</span>}</div><nav className="personnel-tabs" aria-label="Secciones de la ficha">{tabs.map(([value,label])=><button type="button" key={value} disabled={saving} aria-current={view===value?'page':undefined} onClick={()=>{if(value!==view)onView(value);}}>{label}</button>)}</nav></>}
    {creating&&<h2 id="personnel-title" className="personnel-create-title">Agregar empleado</h2>}
    <div className="personnel-panel-body" key={view}>
      {creating?<EmployeeCreate onClose={onClose} {...callbacks} onCreated={person=>{dirty.current=false;busy.current=false;onCreated(person.id);}}/>:editor.isPending?<div className="roster-empty" role="status"><LoaderCircle className="roster-spinner" size={28}/><p>Cargando la ficha…</p></div>:editor.isError?<div className="roster-empty" role="alert"><Building2 size={28}/><h3>No pudimos abrir la ficha</h3><p>{editor.error.message}</p><Button variant="outline" onClick={()=>{void editor.refetch();}}>Reintentar</Button></div>:data?<>
        {!data.can_edit&&<p className="personnel-notice"><ShieldCheck size={18}/>Esta ficha está disponible solo para consulta.</p>}
        {view==='summary'&&<Summary data={data} onView={onView}/>}
        {view==='data'&&<EmployeeEdit employeeId={data.id} company="" {...(data.can_edit?{initialData:data}:{})} {...callbacks}/>}
        {view==='supervisor'&&<SupervisorAssignment employeeId={data.id} company="" embedded {...callbacks}/>}
        {view==='status'&&<EmploymentStatus key={data.id} id={data.id} estado={data.estado} fechaIngreso={data.values.fecha_ingreso} fechaEgreso={data.values.employee_data.fecha_egreso} fechaReingreso={data.fecha_reingreso} historial={data.historial_laboral} {...callbacks}/>}
      </>:null}
    </div>
    <footer className="personnel-panel-footer"><span role="status">{saving?<><LoaderCircle size={14} className="roster-spinner"/>Guardando cambios…</>:<><Check size={14}/>Los cambios se aplican a la ficha de RRHH.</>}</span><Button variant="outline" disabled={saving} onClick={onClose}>Volver a la nómina</Button></footer>
  </aside></div>,document.querySelector('.original-portal')??document.body);
}
