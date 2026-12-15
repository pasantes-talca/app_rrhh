import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentPropsWithRef } from "react";
import { cn } from "../../lib/utils";

type PasswordInputProps = Omit<ComponentPropsWithRef<"input">,"type"> & {
  wrapperClassName?: string;
};

export function PasswordInput({id,className,wrapperClassName,style,...props}:PasswordInputProps) {
  const generatedId=useId();
  const inputId=id??generatedId;
  const [visible,setVisible]=useState(false);
  const label=visible?"Ocultar contraseña":"Mostrar contraseña";
  return <span className={cn("password-field",wrapperClassName)}>
    <input {...props} id={inputId} type={visible?"text":"password"} className={cn("password-field-input",className)} style={{...style,paddingInlineEnd:"3rem"}}/>
    <button type="button" className="password-visibility-toggle" aria-label={label} title={label} aria-controls={inputId} aria-pressed={visible} disabled={props.disabled} onClick={()=>{setVisible(previous=>!previous);}}>
      {visible?<EyeOff size={18} aria-hidden="true"/>:<Eye size={18} aria-hidden="true"/>}
    </button>
  </span>;
}
