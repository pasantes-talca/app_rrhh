import {ArrowLeft} from 'lucide-react';
import {useLocation,useNavigate} from 'react-router-dom';

export function BackButton(){
  const navigate=useNavigate();
  const location=useLocation();
  if(location.pathname==='/')return null;
  return <button type="button" className="app-back-button" aria-label="Volver a la pantalla anterior" title="Volver" onClick={()=>{
    const state:unknown=window.history.state;
    if(state&&typeof state==='object'&&'idx' in state&&typeof state.idx==='number'&&state.idx>0)void navigate(-1);
    else void navigate('/',{replace:true});
  }}><ArrowLeft size={19}/><span>Volver</span></button>;
}
