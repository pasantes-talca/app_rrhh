import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {Pencil,Save,X} from 'lucide-react';
import {useRef,useState} from 'react';
import {getCurrentUser} from '../../api/rrhh';
import {getEmployeeEditor,saveEmployee,type EmployeeEditor,type EmployeeValues,type EmployeePatch} from '../../api/employees';
import {hasRole} from '../../lib/roles';
import {Button} from '../ui/button';
import {SearchableSelect} from '../ui/searchable-select';
import {ProfileEmployeeFields} from '../profile-employee-fields';

const textFields=[['nombre_apellido','Nombre y apellido','text',150],['dni','DNI','text',20],['legajo','Legajo','text',50],['cuil','CUIL','text',30],
  ['correo','Correo','email',150],['telefono','Teléfono','tel',50],['fecha_nacimiento','Fecha de nacimiento','date',0],['fecha_ingreso','Fecha de ingreso','date',0],
  ['domicilio','Domicilio','text',200],['provincia','Provincia','text',100],['codigo_postal','Código postal','text',20],['licencia_conducir','Licencia de conducir','text',100]] as const;
const selects=[['empresa_id','Empresa','companies'],['sector_id','Sector','sectors'],['puesto_id','Puesto','positions'],['jornada_id','Jornada','schedules']] as const;
const inputClass='mt-2 block w-full min-w-0 rounded-xl border p-3';

function changes(before:EmployeeValues,after:EmployeeValues,fields:EmployeeEditor['catalogs']['employee_fields']):EmployeePatch{
  const patch:Record<string,unknown>={};
  for(const [key,value] of Object.entries(after))if(key!=='employee_data'&&value!==before[key as keyof EmployeeValues])patch[key]=value;
  const extras:Record<string,string|null>={};
  for(const field of fields)if(!field.read_only&&before.employee_data[field.column]!==after.employee_data[field.column])extras[field.column]=after.employee_data[field.column]??null;
  if(Object.keys(extras).length)patch.employee_data=extras;
  return patch;
}

export function EmployeeEdit({employeeId,company,initialData,onDirtyChange,onBusyChange}:{employeeId:number;company?:string|undefined;initialData?:EmployeeEditor;onDirtyChange?:(dirty:boolean)=>void;onBusyChange?:(busy:boolean)=>void}){
  const client=useQueryClient();
  const session=useQuery({queryKey:['session'],queryFn:getCurrentUser});
  const allowed=hasRole(session.data,'recursos_humanos','administrador');
  const result=useQuery({queryKey:['employee-editor',employeeId,company],queryFn:()=>getEmployeeEditor(employeeId,company),enabled:allowed});
  const [draft,setDraft]=useState<{base:EmployeeEditor;values:EmployeeValues}|undefined>(()=>initialData?{base:initialData,values:structuredClone(initialData.values)}:undefined);
  const [message,setMessage]=useState('');
  const heading=useRef<HTMLHeadingElement>(null);
  const save=useMutation({mutationFn:()=>{
    if(!draft||draft.base.id!==employeeId)throw new Error('Volvé a abrir la ficha antes de guardar.');
    return saveEmployee(employeeId,draft.base.version,changes(draft.base.values,draft.values,draft.base.catalogs.employee_fields),company);
  },onMutate:()=>{onBusyChange?.(true);},onSettled:()=>{onBusyChange?.(false);},onSuccess:data=>{
    onDirtyChange?.(false);
    client.setQueryData(['employee-editor',employeeId,company],data);
    setDraft(undefined);setMessage('Datos del empleado guardados correctamente.');
    void client.invalidateQueries({predicate:query=>query.queryKey[0]!=='employee-editor'});
  }});
  if(!allowed)return null;
  const set=<K extends keyof EmployeeValues>(key:K,value:EmployeeValues[K])=>{
    if(!draft)return;
    const values={...draft.values,[key]:value};
    onDirtyChange?.(Object.keys(changes(draft.base.values,values,draft.base.catalogs.employee_fields)).length>0);
    save.reset();setDraft({...draft,values});
  };
  const patch=draft?changes(draft.base.values,draft.values,draft.base.catalogs.employee_fields):{};
  return <article className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6" aria-labelledby="employee-edit-heading">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 ref={heading} id="employee-edit-heading" className="text-lg font-black">Datos de la ficha del empleado</h2><p className="mt-1 text-sm text-neutral-500">RRHH puede corregir datos personales, laborales, de contacto y adicionales.</p></div>
      {!draft&&<Button disabled={!result.data?.can_edit} onClick={()=>{if(result.data){setDraft({base:result.data,values:structuredClone(result.data.values)});setMessage('');save.reset();}}}><Pencil size={16}/>Editar datos</Button>}</div>
    {result.isPending&&<p role="status" className="mt-3 text-sm">Cargando datos editables…</p>}
    {result.isError&&<p role="alert" className="mt-3 text-talca-600">{result.error.message}</p>}
    {message&&<p role="status" className="mt-4 text-sm text-emerald-700">{message}</p>}
    {draft&&<form aria-label="Editar datos del empleado" className="mt-5 space-y-5" onSubmit={event=>{event.preventDefault();if(Object.keys(patch).length)save.mutate();}}>
      <p className="rounded-xl border p-3 text-sm text-neutral-500">Los cambios se guardan en empleados de RRHH. No cambian credenciales ni la réplica de Trilay. El supervisor y el estado se gestionan en sus secciones de esta ficha.</p>
      <fieldset disabled={save.isPending} className="grid min-w-0 gap-4 md:grid-cols-2">
        {textFields.map(([key,label,type,max])=><label key={key} className="min-w-0 text-sm font-semibold">{label}{key==='nombre_apellido'||key==='dni'?' *':''}<input aria-label={label} type={type} maxLength={max||undefined} required={key==='nombre_apellido'||key==='dni'} className={inputClass} value={draft.values[key]??''} onChange={event=>{set(key,event.target.value||null);}}/></label>)}
        {selects.map(([key,label,catalog])=><label key={key} className="min-w-0 text-sm font-semibold">{label}<SearchableSelect aria-label={label} className={inputClass} value={draft.values[key]??''} onChange={event=>{set(key,event.target.value?Number(event.target.value):null);}}><option value="">Sin informar</option>{draft.base.catalogs[catalog].map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</SearchableSelect></label>)}
        <label className="text-sm font-semibold">Género<SearchableSelect aria-label="Género" className={inputClass} value={draft.values.genero??''} onChange={event=>{set('genero',event.target.value||null);}}><option value="">Sin informar</option>{[...new Set(['Femenino','Masculino','No binario','Otro','Prefiere no informar',...(draft.values.genero?[draft.values.genero]:[])])].map(value=><option key={value}>{value}</option>)}</SearchableSelect></label>
        <label className="text-sm font-semibold">Horas de jornada<input aria-label="Horas de jornada" className={inputClass} type="number" min="0" max="24" step="0.01" value={draft.values.jornada_horas??''} onChange={event=>{set('jornada_horas',event.target.value?Number(event.target.value):null);}}/></label>
        <ProfileEmployeeFields mode="hr" fields={draft.base.catalogs.employee_fields} values={draft.values.employee_data} onChange={(key,value)=>{set('employee_data',{...draft.values.employee_data,[key]:value});}}/>
      </fieldset>
      {save.isError&&<p role="alert" className="rounded-xl border p-4 text-sm text-talca-600">{save.error.message}</p>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={save.isPending||!Object.keys(patch).length}><Save size={16}/>{save.isPending?'Guardando…':'Guardar datos'}</Button><Button type="button" variant="outline" disabled={save.isPending} onClick={()=>{
        if(!Object.keys(patch).length||window.confirm('¿Descartar los cambios sin guardar?')){setDraft(undefined);save.reset();onDirtyChange?.(false);}
      }}><X size={16}/>Cancelar edición</Button></div>
      <Button type="button" variant="ghost" disabled={save.isPending} onClick={()=>{if(window.confirm('¿Recargar la ficha y descartar lo que editaste sin guardar?')){void result.refetch().then(next=>{if(next.data){setDraft({base:next.data,values:structuredClone(next.data.values)});save.reset();onDirtyChange?.(false);}});}}}>Recargar datos vigentes</Button>
    </form>}
  </article>;
}
