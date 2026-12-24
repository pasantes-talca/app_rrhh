import { SearchableSelect } from './ui/searchable-select';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { requestProfileCorrection, type ProfileCatalogs, type UserProfile } from '../api/rrhh';
import { profileCorrectionFields } from '../lib/profile-policy';
import { Button } from './ui/button';

const inputClass = 'mt-2 block w-full rounded-xl border border-neutral-300 bg-white p-3';

export type ProfileCorrectionHandle={propose:(field:string,value:string)=>void};

export const ProfileCorrection=forwardRef<ProfileCorrectionHandle,{profile:UserProfile;catalogs?:ProfileCatalogs|undefined}>(function ProfileCorrection({profile,catalogs},ref){
  const section=useRef<HTMLDetailsElement>(null);
  const [field, setField] = useState('');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const client = useQueryClient();
  const fields = profileCorrectionFields(profile, catalogs);
  const selected = fields.find(item => item.key === field);
  const send = useMutation({
    mutationFn: () => requestProfileCorrection({field, value: selected?.type === 'number' ? Number(value) : value, reason}),
    onSuccess: () => { void client.invalidateQueries({predicate: query => !['profile', 'session', 'profile-catalogs'].includes(String(query.queryKey[0]))}); },
  });
  useImperativeHandle(ref,()=>({propose(key,next){
    const requested=fields.find(item=>item.key===key);
    if(send.isPending||!requested?.options?.some(item=>String(item.id)===next))return;
    setField(key);setValue(next);setReason('');send.reset();
    if(section.current)section.current.open=true;
    requestAnimationFrame(()=>{
      section.current?.scrollIntoView({block:'center',behavior:'instant'});
      section.current?.querySelector('textarea')?.focus({preventScroll:true});
    });
  }}));
  return <details ref={section} id="profile-correction" className="rounded-2xl border bg-white p-6 shadow-sm">
    <summary className="cursor-pointer font-black">Solicitar cambio a RRHH</summary>
    <p className="my-4 text-sm text-neutral-500">Para corregir un dato ya cargado, proponé el nuevo valor e indicá el motivo. El dato vigente no cambia hasta que RRHH lo apruebe. El supervisor y el estado laboral sólo se gestionan desde RRHH.</p>
    <form className="grid gap-4 md:grid-cols-2" aria-label="Solicitud de corrección de datos" onSubmit={event => {event.preventDefault(); send.mutate();}}>
      <label className="text-sm font-semibold">Dato a corregir<SearchableSelect required className={inputClass} value={field} disabled={send.isPending || send.isSuccess} onChange={event => {setField(event.target.value); setValue(''); send.reset();}}><option value="">Seleccionar dato</option>{fields.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</SearchableSelect></label>
      {selected && <>
        <div className="rounded-xl border p-3 text-sm"><p className="font-semibold">Valor actual</p><p className="mt-2 whitespace-pre-wrap break-words">{selected.options?.find(item => String(item.id) === String(selected.value))?.name ?? String(selected.value)}</p></div>
        <label className="text-sm font-semibold md:col-span-2">Nuevo valor propuesto{selected.options ? <SearchableSelect required className={inputClass} value={value} disabled={send.isPending || send.isSuccess} onChange={event => {setValue(event.target.value); send.reset();}}><option value="">Seleccionar</option>{selected.options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</SearchableSelect> : <input required type={selected.type} maxLength={10000} step={selected.type === 'number' ? 'any' : undefined} className={inputClass} value={value} disabled={send.isPending || send.isSuccess} onChange={event => {setValue(event.target.value); send.reset();}}/>}</label>
        <label className="text-sm font-semibold md:col-span-2">Motivo del cambio<textarea required minLength={5} maxLength={2000} rows={3} className={inputClass} value={reason} disabled={send.isPending || send.isSuccess} onChange={event => {setReason(event.target.value); send.reset();}}/></label>
        {!send.isSuccess && <Button disabled={send.isPending || !value.trim() || reason.trim().length < 5 || value === String(selected.value)} className="md:col-span-2">Enviar solicitud de cambio</Button>}
      </>}
      {send.isError && <p role="alert" className="text-talca-600 md:col-span-2">{send.error.message}</p>}
      {send.isSuccess && <p role="status" className="text-emerald-700 md:col-span-2">Solicitud enviada. Tu dato actual sigue sin cambios hasta la aprobación de RRHH. <Link className="font-bold underline" to={`/mis-solicitudes?tramite=${String(send.data.id)}`}>Ver solicitud</Link></p>}
    </form>
  </details>;
});
