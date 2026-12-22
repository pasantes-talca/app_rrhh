import { SearchableSelect } from '../components/ui/searchable-select';
import { useNotificationFocus } from "../components/common/notification-focus";
import { hasRole } from "../lib/roles";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, Download, FileCheck2, Fingerprint, LockKeyhole, ReceiptText, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/ui/button";
import { getCurrentUser, getReceipts, getDocumentEmployees, publishReceipt, type PayrollReceipt } from "../api/rrhh";
import { confirmReceiptName, getPasskeyStatus, signReceipt } from "../api/passkeys";

export function ReceiptsPage() {
  return <section className="mx-auto max-w-7xl space-y-6">
    <header><p className="text-xs font-black uppercase tracking-widest text-talca-500">Haberes</p><h1 className="mt-2 text-3xl font-black">Recibos de sueldo</h1></header>
    <article className="receipts-pending rounded-2xl border bg-white p-8 text-center shadow-sm" aria-labelledby="receipts-launch-title">
      <span className="receipts-pending-icon" aria-hidden="true"><ReceiptText size={32}/></span>
      <p role="status" className="receipts-pending-status"><Clock3 size={15}/>Pendiente</p>
      <h2 id="receipts-launch-title" className="mt-5 text-2xl font-black">Próximamente su lanzamiento</h2>
      <p className="mx-auto mt-3 max-w-lg text-sm text-neutral-500">Esta sección está en preparación. La carga, visualización, firma y descarga de recibos todavía no están habilitadas.</p>
    </article>
  </section>;
}

// Flujo conservado para una futura habilitación expresa; no está enrutado.
export function ReceiptsWorkflow() {
  const client = useQueryClient();
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false });
  const canManage = hasRole(session.data, "administrador", "recursos_humanos");
  const result = useQuery({ queryKey: ["receipts"], queryFn: getReceipts });
  const status = useQuery({ queryKey: ["passkey-status"], queryFn: getPasskeyStatus, retry: false });
  const employees = useQuery({ queryKey: ["receipt-employees"], queryFn: getDocumentEmployees, enabled: canManage });
  const [employeeId, setEmployeeId] = useState(0);
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [deadline, setDeadline] = useState("");
  const [observations, setObservations] = useState("");
  const [attachment, setAttachment] = useState<File>();
  const fileInput = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<PayrollReceipt | null>(null);
  const [answer, setAnswer] = useState<"Conforme" | "Disconforme">("Conforme");
  const [observation, setObservation] = useState("");
  const [fullName, setFullName] = useState("");
  const [consent, setConsent] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["receipts"] });
  const nominal = status.data?.mode === "name";
  const ready = status.data?.ready && (nominal || status.data.registered && status.data.origin === window.location.origin);
  const publish = useMutation({ mutationFn: () => {
    if (!attachment || !employeeId) throw new Error("Seleccioná un empleado y un PDF.");
    return publishReceipt({ employeeId, period, deadline, observations, attachment });
  }, onSuccess: () => {
    void refresh(); setAttachment(undefined); setObservations("");
    if (fileInput.current) fileInput.current.value = "";
  } });
  const sign = useMutation({ mutationFn: async () => {
    if (!selected) throw new Error("Seleccioná un recibo.");
    if (nominal) await confirmReceiptName(selected.id, fullName, consent, answer, observation);
    else await signReceipt(selected.id, answer, observation);
  }, onSuccess: () => { setSelected(null); setObservation(""); void refresh(); } });
  const focus=useNotificationFocus(result.data?.items);
  const input = "mt-2 h-12 w-full rounded-xl border bg-white px-3";
  return <section className="mx-auto max-w-7xl space-y-6">{focus.notice}
    <header><p className="text-xs font-black uppercase tracking-widest text-talca-500">Haberes</p><h1 className="mt-2 text-3xl font-black">{canManage ? "Recibos de sueldo" : "Mis recibos"}</h1><p className="mt-2 text-neutral-500">{nominal ? "El PDF se habilita después de confirmar expresamente con tu nombre y apellido." : "El PDF se habilita después de firmar con tu passkey."} La copia incluye tu nombre abajo a la derecha.</p></header>
    {canManage && <article className="rounded-2xl border bg-white p-6 shadow-sm"><h2 className="mb-5 flex items-center gap-2 font-black"><Upload className="size-5 text-talca-500"/>Publicar recibo</h2>
      {employees.isError && <p role="alert" className="mb-4 text-talca-600">{employees.error.message}</p>}
      <form className="grid gap-4 md:grid-cols-2" onSubmit={event => { event.preventDefault(); publish.mutate(); }}>
        <label className="text-sm font-semibold">Empleado<SearchableSelect required value={employeeId} onChange={event => { setEmployeeId(Number(event.target.value)); }} className={input}><option value={0}>Seleccionar empleado</option>{employees.data?.map(item => <option key={item.id} value={item.id}>{item.employee_number ?? "-"} — {item.display_name}</option>)}</SearchableSelect></label>
        <label className="text-sm font-semibold">Período<input required type="month" value={period} onChange={event => { setPeriod(event.target.value); }} className={input}/></label>
        <label className="text-sm font-semibold">Fecha límite<input type="date" value={deadline} onChange={event => { setDeadline(event.target.value); }} className={input}/></label>
        <label className="text-sm font-semibold">Recibo PDF<input ref={fileInput} required type="file" accept="application/pdf" onChange={event => { setAttachment(event.target.files?.[0]); }} className="mt-2 block w-full rounded-xl border p-3"/></label>
        <label className="text-sm font-semibold md:col-span-2">Mensaje<textarea rows={3} maxLength={10000} value={observations} onChange={event => { setObservations(event.target.value); }} className="mt-2 w-full rounded-xl border p-3"/></label>
        {publish.isError && <p role="alert" className="text-talca-600 md:col-span-2">{publish.error.message}</p>}
        {publish.isSuccess && <p role="status" className="text-emerald-700 md:col-span-2">Recibo publicado y empleado notificado.</p>}
        <Button disabled={publish.isPending || !employeeId} className="md:col-span-2">Publicar y notificar</Button>
      </form></article>}
    {canManage && result.data && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[["Total", result.data.total], ["Pendientes", result.data.pending], ["Conformes", result.data.compliant], ["Disconformes", result.data.non_compliant]].map(([label, value]) => <article key={String(label)} className="rounded-2xl border bg-white p-5"><p className="text-sm text-neutral-500">{label}</p><p className="text-3xl font-black">{value}</p></article>)}</div>}
    {status.isError && <p role="alert" className="rounded-xl border p-4">{status.error.message}</p>}
    {status.data && !ready && <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{nominal ? "Falta habilitar las tablas de confirmación nominal. Contactá a Sistemas." : "La firma no está habilitada en esta dirección. Sistemas debe revisar HTTPS, dominio y configuración. Los recibos pendientes no se pueden confirmar por un botón alternativo."}</p>}
    {!nominal && status.data?.ready && !status.data.registered && <p className="rounded-xl border p-4 text-sm">Antes de firmar, registrá tu dispositivo en <Link to="/perfil" className="font-bold underline">Mi perfil → Face ID y firma de recibos</Link>.</p>}
    {result.isPending && <p role="status">Cargando recibos…</p>}
    {result.isError && <p role="alert" className="text-talca-600">{result.error.message}</p>}
    <article className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      {result.data?.items.length === 0 && <p className="p-10 text-center text-neutral-500">No hay recibos disponibles.</p>}
      {focus.rows?.map(item => <div key={item.id} data-notification-record={item.id} className="flex flex-wrap items-center gap-4 border-b p-5 last:border-0"><FileCheck2 className="size-6 text-talca-500"/>
        <div className="min-w-0 flex-1"><strong>{canManage ? item.employee_name + " · " : ""}{item.period}</strong><p className="text-sm text-neutral-500">{item.signed ? "Con constancia registrada" : "Sin constancia registrada"} · {item.state}</p>{item.employee_observation && <p className="mt-1 text-sm">{item.employee_observation}</p>}</div>
        {item.can_view ? <Button variant="outline" asChild><a href={"/api/v1/documents/receipts/" + String(item.id) + "/file?download=true"}><Download className="size-4"/>{item.signed ? "Descargar firmado" : "Descargar original (RRHH)"}</a></Button> : <span className="flex items-center gap-2 text-sm text-neutral-500"><LockKeyhole className="size-4"/>PDF bloqueado hasta firmar</span>}
        {item.can_sign && <Button disabled={!ready || sign.isPending} onClick={() => { setSelected(item); setAnswer("Conforme"); setObservation(""); setFullName(""); setConsent(false); sign.reset(); }}><Fingerprint className="size-4"/>{nominal ? "Confirmar recibo" : item.state === "Pendiente" ? "Firmar recibo" : "Ratificar con passkey"}</Button>}
      </div>)}
    </article>
    {selected && <article className="rounded-2xl border bg-white p-6 shadow-sm"><h2 className="text-xl font-black">Firmar recibo de {selected.period}</h2>
      <p className="mt-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{nominal ? "Vas a confirmar sin vista previa del PDF, desde tu sesión autenticada, con tu nombre y apellido. No se verifica biometría." : "Vas a firmar sin vista previa del PDF. El archivo se habilita después de verificar tu identidad y llevará tu nombre como firma visible."} Esto no es una firma digital certificada.</p>
      {selected.state !== "Pendiente" && <p className="mt-3 text-sm">La confirmación anterior se conservará como antecedente dentro de la nueva constancia.</p>}
      <form className="mt-5 space-y-4" onSubmit={event => { event.preventDefault(); if (window.confirm(nominal ? "¿Confirmar este recibo sin vista previa con tu nombre y apellido?" : "¿Firmar este recibo sin vista previa? El dispositivo verificará tu identidad.")) sign.mutate(); }}>
        {nominal && <><label className="block text-sm font-semibold">Nombre y apellido tal como figura en tu ficha<input required maxLength={200} autoComplete="off" value={fullName} onChange={event => { setFullName(event.target.value); }} className={input}/></label><label className="flex items-start gap-3 text-sm"><input type="checkbox" required checked={consent} onChange={event => { setConsent(event.target.checked); }}/>Confirmo que soy el titular de este recibo y acepto registrar mi nombre y apellido, fecha y respuesta como constancia de esta operación.</label></>}
        <label className="block text-sm font-semibold">Respuesta<SearchableSelect value={answer} onChange={event => { setAnswer(event.target.value === "Disconforme" ? "Disconforme" : "Conforme"); }} className={input}><option>Conforme</option><option>Disconforme</option></SearchableSelect></label>
        <label className="block text-sm font-semibold">Observación{answer === "Disconforme" ? " (obligatoria)" : ""}<textarea required={answer === "Disconforme"} maxLength={2000} value={observation} onChange={event => { setObservation(event.target.value); }} className="mt-2 w-full rounded-xl border p-3" rows={3}/></label>
        {sign.isError && <p role="alert" className="text-talca-600">{sign.error.message}</p>}
        <div className="flex flex-wrap gap-3"><Button disabled={sign.isPending || !ready || nominal && (!fullName.trim() || !consent)}><Fingerprint className="size-4"/>{sign.isPending ? "Procesando…" : nominal ? "Confirmar con mi nombre y apellido" : "Verificar identidad y firmar"}</Button><Button type="button" variant="outline" disabled={sign.isPending} onClick={() => { setSelected(null); }}>Cancelar</Button></div>
      </form></article>}
    {sign.isSuccess && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">Recibo firmado correctamente. Ya podés descargar la copia firmada.</p>}
  </section>;
}

