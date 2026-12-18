import { KeyRound } from 'lucide-react';
import type { AdminUser } from '../../api/rrhh';
import { Button } from '../ui/button';

export function UserActions({ user, onEdit, onReset }: {
  user: AdminUser; onEdit: () => void; onReset: () => void;
}) {
  return <>
    {user.editable && <Button variant="outline" onClick={onEdit}>Editar</Button>}
    {(user.can_reset_password ?? user.editable) && <Button variant="outline" onClick={onReset}>
      <KeyRound className="size-4"/>Restablecer contraseña
    </Button>}
  </>;
}
