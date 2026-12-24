import type {QueryClient} from '@tanstack/react-query';

export function notificationTarget(url:string|null|undefined){
  if(!url?.startsWith('/')||url.startsWith('//')||url.includes('\\'))return null;
  for(let index=0;index<url.length;index++)if(url.charCodeAt(index)<=32)return null;
  return url;
}

export function notificationDate(value:string){
  const date=new Date(value);
  return Number.isNaN(date.getTime())?'Fecha no disponible':date.toLocaleString('es-AR',{
    timeZone:'America/Argentina/Buenos_Aires',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',
  });
}

export async function refreshNotifications(client:QueryClient){
  await Promise.all([
    client.invalidateQueries({queryKey:['notifications']}),
    client.invalidateQueries({queryKey:['notification-history']}),
  ]);
}
