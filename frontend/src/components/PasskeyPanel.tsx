import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fingerprint } from "lucide-react";
import { useState } from "react";
import { getPasskeyStatus, registerPasskey } from "../api/passkeys";
import { Button } from "./ui/button";
import { PasswordInput } from "./ui/password-input";

export function PasskeyPanel() {
  const client = useQueryClient();
  const status = useQuery({ queryKey: ["passkey-status"], queryFn: getPasskeyStatus, retry: false });
  const [password, setPassword] = useState("");
  const enroll = useMutation({ mutationFn: () => registerPasskey(password), onSettled: () => { setPassword(""); },
    onSuccess: () => { void client.invalidateQueries({ queryKey: ["passkey-status"] }); } });
  const ready = status.data?.ready && status.data.origin === window.location.origin;
  if (status.data?.released === false) return null;
  if (status.data?.mode === "name") return <article className="rounded-2xl border bg-white p-6 shadow-sm"><h2 className="font-black">Confirmación de recibos</h2><p className="mt-2 text-sm">Al confirmar un recibo deberás ingresar tu nombre y apellido y aceptar expresamente la constancia. No se requiere Face ID ni huella. No es una firma digital certificada.</p>{!status.data.ready && <p role="status" className="mt-3 text-amber-800">Falta habilitar las tablas de confirmaciones nominales.</p>}</article>;
  return <article className="rounded-2xl border bg-white p-6 shadow-sm">
    <h2 className="flex items-center gap-2 text-lg font-black"><Fingerprint className="size-6 text-talca-500"/>Face ID y firma de recibos</h2>
    <p className="mt-2 text-sm text-neutral-600">Registrá una passkey para verificar tu identidad al firmar cada recibo. Tu dispositivo puede ofrecer Face ID, huella o su código de desbloqueo. No guardamos tu rostro ni tu huella.</p>
    {status.isPending && <p role="status" className="mt-4">Consultando dispositivo registrado…</p>}
    {status.isError && <p role="alert" className="mt-4 text-talca-600">{status.error.message}</p>}
    {status.data && !ready && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">La firma está pendiente de habilitación en esta dirección. Sistemas debe verificar las tablas de passkeys, la variable de habilitación y un origen HTTPS que coincida exactamente con {status.data.origin}. Para pruebas locales se admite localhost. No hay una firma alternativa por botón.</p>}
    {status.data?.registered && <p className="mt-4 font-semibold text-emerald-700">Ya tenés una passkey registrada. Usala al firmar tus recibos. No se puede reemplazar desde este formulario.</p>}
    {ready && !status.data?.registered && <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); enroll.mutate(); }}>
      <label className="min-w-0 flex-1 text-sm font-semibold">Contraseña actual<PasswordInput autoComplete="current-password" maxLength={256} required value={password} onChange={event => { setPassword(event.target.value); }} wrapperClassName="mt-2" className="h-12 w-full rounded-xl border bg-white px-3"/></label>
      <Button disabled={enroll.isPending}>{enroll.isPending ? "Verificando dispositivo…" : "Registrar Face ID / huella"}</Button>
    </form>}
    {enroll.isError && <p role="alert" className="mt-3 text-talca-600">{enroll.error.message}</p>}
    {enroll.isSuccess && <p role="status" className="mt-3 text-emerald-700">Dispositivo registrado correctamente.</p>}
  </article>;
}
