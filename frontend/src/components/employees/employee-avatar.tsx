import { UserRound } from 'lucide-react';
import { useState } from 'react';

export function EmployeeAvatar({ name, photoUrl }: { name: string; photoUrl?: string | null }) {
  const [failed, setFailed] = useState<string>();
  return <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full border border-neutral-200 bg-neutral-100 text-neutral-500 dark:border-neutral-700 dark:bg-neutral-800">
    {photoUrl && failed !== photoUrl
      ? <img src={photoUrl} alt={`Foto de ${name}`} width={40} height={40} loading="lazy" decoding="async"
          className="size-full object-cover" onError={() => { setFailed(photoUrl); }}/>
      : <UserRound aria-label={`${name}: sin foto de perfil disponible`} className="size-5"/>}
  </span>;
}
