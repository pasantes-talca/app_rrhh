import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { getSecuritySettings, resetAdminPassword, type AdminUser } from "../../api/rrhh";
import { Button } from "../ui/button";
import { PasswordInput } from "../ui/password-input";

export function PasswordReset({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const policy = useQuery({ queryKey: ["admin-security"], queryFn: getSecuritySettings });
  useEffect(() => {
    formRef.current?.scrollIntoView({ block: "center" });
    inputRef.current?.focus({ preventScroll: true });
  }, []);
  const reset = useMutation({ mutationFn: () => resetAdminPassword(user.id, password), onSuccess: () => { setPassword(""); } });
  return <form ref={formRef} aria-label={`Restablecer contraseña de @${user.username}`} className="rounded-2xl border bg-white p-5" onSubmit={event => {
    event.preventDefault();
    if (!policy.data || reset.isPending) return;
    if (window.confirm(`¿Restablecer la contraseña de @${user.username}? Se cerrarán sus sesiones.`)) reset.mutate();
  }}>
    <h2 className="mb-3 font-black">Restablecer contraseña de @{user.username}</h2>
    <label className="block text-sm font-semibold">Nueva contraseña temporal
      <PasswordInput ref={inputRef} autoComplete="new-password" minLength={policy.data?.password_min_length ?? 8} maxLength={128} required value={password}
        disabled={reset.isPending} onChange={event => { setPassword(event.target.value); reset.reset(); }} wrapperClassName="my-3" className="h-11 w-full rounded-xl border px-3" />
    </label>
    {policy.data && <p className="mb-3 text-sm">Mínimo {policy.data.password_min_length} caracteres.</p>}
    {policy.isError && <p role="alert" className="mb-3 text-talca-600">No fue posible consultar la política de contraseñas. Cerrá el formulario e intentá nuevamente.</p>}
    <p className="mb-3 text-sm text-neutral-500">Se exigirá el cambio de contraseña. La contraseña anterior no se muestra.</p>
    {reset.isError && <p role="alert" className="mb-3 text-talca-600">{reset.error.message}</p>}
    {reset.isSuccess && <p role="status" className="mb-3 text-emerald-700">Contraseña restablecida y sesiones cerradas.</p>}
    <div className="flex flex-wrap gap-2"><Button disabled={reset.isPending || !policy.data}>{reset.isPending ? "Restableciendo…" : "Restablecer"}</Button><Button type="button" variant="outline" disabled={reset.isPending} onClick={onClose}>Cerrar</Button></div>
  </form>;
}
