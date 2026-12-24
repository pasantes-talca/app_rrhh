import {useId} from 'react';
import {SearchableSelect} from './ui/searchable-select';

type Props={
  label:string;
  value:string|number|null;
  items:{id:string|number;name:string}[]|undefined;
  locked?:boolean|undefined;
  placeholder?:string;
  className:string;
  onChange:(value:string)=>void;
  onProposeChange?:((value:string)=>void)|undefined;
};

/** Distingue completar un dato vacío de proponer una corrección sujeta a RRHH. */
export function ProfileSelect({label,value,items,locked,placeholder='Sin informar',className,onChange,onProposeChange}:Props){
  const id=useId();
  const noteId=`${id}-note`;
  return <div className="min-w-0 text-sm font-semibold">
    <label htmlFor={id}>{label}</label>
    {locked&&!onProposeChange?<>
      <input id={id} readOnly className={className} aria-describedby={noteId}
        value={items?.find(item=>String(item.id)===String(value))?.name??String(value??placeholder)}/>
      <small id={noteId} className="mt-1 block font-normal text-neutral-500">Dato registrado. <a
        className="font-semibold text-talca-600 underline" href="#profile-correction" aria-label={`Solicitar corrección de ${label}`}
        onClick={event=>{
          const section=document.getElementById('profile-correction');
          if(section instanceof HTMLDetailsElement){
            event.preventDefault();section.open=true;
            section.scrollIntoView({block:'center',behavior:'instant'});
            section.querySelector('select')?.focus({preventScroll:true});
          }
        }}>Pedir corrección a RRHH</a></small>
    </>:<SearchableSelect id={id} value={value??''} className={className} aria-describedby={locked?noteId:undefined} onChange={event=>{
      const next=event.target.value;
      if(locked){if(next&&next!==String(value))onProposeChange?.(next);}
      else onChange(next);
    }}>
      <option value="" disabled={locked}>{placeholder}</option>
      {items?.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
    </SearchableSelect>}
    {locked&&onProposeChange&&<small id={noteId} className="mt-1 block font-normal text-neutral-500">Elegí otro sector para solicitar el cambio a RRHH. El actual se mantiene hasta su aprobación.</small>}
  </div>;
}
