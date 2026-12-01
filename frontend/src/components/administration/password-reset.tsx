import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { resetAdminPassword, type AdminUser } from "../../api/rrhh";
import { Button } from "../ui/button";

export function PasswordReset({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const reset = useMutation({ mutationFn: () => resetAdminPassword(user.id, password), onSuccess: () => { setPassword(""); } });
  return <form className="rounded-2xl border bg-white p-5" onSubmit={event => {
    event.preventDefault();
    if (window.confirm(`¿Restablecer la contraseña de @${user.username}? Se cerrarán sus sesiones.`)) reset.mutate();
  }}>
    <h2 className="mb-3 font-black">Restablecer contraseña de @{user.username}</h2>
    <label className="block text-sm font-semibold">Nueva contraseña temporal
      <input type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={password}
        onChange={event => { setPassword(event.target.value); }} className="my-3 h-11 w-full rounded-xl border px-3" />
    </label>
    <p className="mb-3 text-sm text-neutral-500">Se exigirá el cambio de contraseña. La contraseña anterior no se muestra.</p>
    {reset.isError && <p role="alert" className="mb-3 text-talca-600">{reset.error.message}</p>}
    {reset.isSuccess && <p role="status" className="mb-3 text-emerald-700">Contraseña restablecida y sesiones cerradas.</p>}
    <div className="flex flex-wrap gap-2"><Button disabled={reset.isPending}>Restablecer</Button><Button type="button" variant="outline" onClick={onClose}>Cerrar</Button></div>
  </form>;
}
