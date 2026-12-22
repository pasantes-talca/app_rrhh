import { SearchableSelect } from '../components/ui/searchable-select';
import { beginDocumentReview } from "../api/workflows";
import { Link, useNavigate } from "react-router-dom";
import { SectionCompanyFilter } from "../components/common/section-company-filter";
import { useNotificationFocus } from "../components/common/notification-focus";
import { hasRole } from "../lib/roles";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Download, FileText, FolderOpen, Pencil, Send, ShieldCheck, Upload, X } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "../components/ui/button";
import { getCurrentUser, getDocumentFolders, getDocuments, getDocumentTypes, getDocumentEmployees, setDocumentState, updateDocument, uploadDocument, type HrDocument } from "../api/rrhh";

export function DocumentsPage() {
  const client = useQueryClient();
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false });
  const canManage = hasRole(session.data, "administrador", "recursos_humanos");
  const types = useQuery({ queryKey: ["document-types"], queryFn: getDocumentTypes });
  const employees = useQuery({ queryKey: ["document-employees"], queryFn: getDocumentEmployees, enabled: canManage });
  const folders = useQuery({ queryKey: ["document-folders"], queryFn: getDocumentFolders, enabled: canManage });
  const [searchParams, setSearchParams] = useSearchParams();
  const reference=Number(searchParams.get("referencia"))||undefined;
  const fromNotification=Number(searchParams.get("empleado"))||undefined;
  const [selectedFolder, setFolder] = useState<number>();
  const folder=selectedFolder??fromNotification;
  const targetState=reference&&searchParams.get("estado")==="Archivado"?"Archivado":"Activo";
  const privateOnly = searchParams.get("vista") === "privado";
  const setPrivateOnly = (value: boolean) => { setSearchParams(value ? {vista: "privado"} : {}); };
  const documents = useQuery({ queryKey: ["documents", folder, reference, targetState], queryFn: () => getDocuments(folder,false,reference,targetState), enabled: !canManage || Boolean(folder) || Boolean(reference) });
  const privateDocuments = useQuery({ queryKey: ["private-documents"], queryFn: () => getDocuments(undefined, true), enabled: canManage && privateOnly });
  const [name, setName] = useState(""); const [typeId, setTypeId] = useState(0); const [employeeId, setEmployeeId] = useState<number>(); const [visible, setVisible] = useState(false); const [observations, setObservations] = useState(""); const [attachment, setAttachment] = useState<File>(); const [editing, setEditing] = useState<HrDocument>();
  const refresh = () => { void client.invalidateQueries({ queryKey: ["documents"] }); void client.invalidateQueries({ queryKey: ["document-folders"] }); void client.invalidateQueries({ queryKey: ["private-documents"] }); };
  const resetForm = () => { setEditing(undefined); setName(""); setTypeId(0); setEmployeeId(undefined); setVisible(false); setObservations(""); setAttachment(undefined); };
  const save = useMutation({ mutationFn: () => { if (!typeId || (!attachment && !editing)) throw new Error("Completá el tipo y el archivo"); const input = { typeId, name, ...(employeeId ? { employeeId } : {}), visibleToEmployee: visible, observations, ...(attachment ? { attachment } : {}) }; if (editing) return updateDocument(editing.id, input); if (!attachment) throw new Error("Seleccioná un archivo"); return uploadDocument({ ...input, attachment }); }, onSuccess: () => { refresh(); resetForm(); } });
  const state = useMutation({ mutationFn: ({ id, value }: { id: number; value: "Activo" | "Archivado" }) => setDocumentState(id, value), onSuccess: refresh });
  const edit = (item: HrDocument) => { setEditing(item); setName(item.name); setTypeId(item.type_id); setEmployeeId(item.employee_id ?? undefined); setVisible(item.visible_to_employee); setObservations(item.observations ?? ""); setAttachment(undefined); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const rows = privateOnly ? privateDocuments.data : documents.data;
  const focus=useNotificationFocus(rows);

  return <section className="mx-auto max-w-7xl space-y-7"><div><p className="mb-2 text-xs font-black uppercase tracking-[.2em] text-talca-500">Legajos digitales</p><h1 className="text-3xl font-black">{canManage ? "Documentos de empleados" : "Mis documentos"}</h1><p className="mt-2 text-neutral-500">{canManage ? "Archivo privado de RR. HH. y documentos organizados por empleado." : "Documentación compartida con vos y envíos a Recursos Humanos."}</p></div>
    <SectionCompanyFilter/><p className="text-sm"><Link className="font-bold text-talca-600" to="/#mis-solicitudes">Mis solicitudes y revisiones en Inicio</Link></p>{focus.notice}{documents.isError && <p role="alert">{documents.error.message}</p>}
    <article className="rounded-2xl border bg-white p-6 shadow-sm"><div className="mb-5 flex items-center gap-3"><Upload className="size-5 text-talca-500"/><h2 className="font-black">{editing ? "Editar documento" : canManage ? "Cargar documento" : "Enviar documento a RR. HH."}</h2>{editing && <Button variant="ghost" className="ml-auto" onClick={resetForm}><X className="size-4"/>Cancelar</Button>}</div><form className="grid gap-4 md:grid-cols-2" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <label className="text-sm font-semibold">Tipo<SearchableSelect required value={typeId} onChange={(event) => { setTypeId(Number(event.target.value)); }} className="mt-2 h-11 w-full rounded-xl border px-3"><option value={0}>Seleccionar</option>{types.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</SearchableSelect></label><label className="text-sm font-semibold">Nombre<input required maxLength={200} value={name} onChange={(event) => { setName(event.target.value); }} className="mt-2 h-11 w-full rounded-xl border px-3"/></label>
      {canManage && <label className="text-sm font-semibold">Empleado (opcional)<SearchableSelect value={employeeId ?? ""} onChange={(event) => { setEmployeeId(event.target.value ? Number(event.target.value) : undefined); }} className="mt-2 h-11 w-full rounded-xl border px-3"><option value="">Archivo interno de RR. HH.</option>{employees.data?.map((item) => <option key={item.id} value={item.id}>{item.employee_number ?? "-"} - {item.display_name}</option>)}</SearchableSelect></label>}<label className="text-sm font-semibold">Archivo{editing && <small className="ml-2 font-normal text-neutral-500">opcional al editar</small>}<input required={!editing} type="file" onChange={(event) => { setAttachment(event.target.files?.[0]); }} className="mt-2 block w-full rounded-xl border p-2"/></label>
      <label className="text-sm font-semibold md:col-span-2">Observaciones<textarea rows={3} value={observations} onChange={(event) => { setObservations(event.target.value); }} className="mt-2 w-full rounded-xl border p-3"/></label>{canManage && employeeId && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={visible} onChange={(event) => { setVisible(event.target.checked); }}/>Compartir con el empleado</label>}{save.isError && <p role="alert" className="text-sm text-talca-600">{save.error.message}</p>}<Button disabled={save.isPending} className="md:col-span-2"><Send className="size-4"/>{save.isPending ? "Guardando…" : editing ? "Guardar cambios" : "Guardar documento"}</Button>
    </form></article>
    {canManage && <div className="grid gap-5 lg:grid-cols-[320px_1fr]"><article className="rounded-2xl border bg-white p-4 shadow-sm"><div className="mb-3 flex items-center justify-between"><h2 className="font-black">Carpetas</h2><Button variant="ghost" onClick={() => { setPrivateOnly(true); setFolder(undefined); }}><ShieldCheck className="size-4"/>Privado</Button></div><div className="max-h-[620px] space-y-2 overflow-y-auto">{folders.data?.map((item) => <button key={item.employee_id} onClick={() => { setFolder(item.employee_id); setPrivateOnly(false); }} className="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-neutral-50"><FolderOpen className="size-5 text-talca-500"/><span className="min-w-0 flex-1"><strong className="block truncate text-sm">{item.employee_name}</strong><small className="text-neutral-500">{item.total} documentos</small></span></button>)}</div></article><DocumentList rows={focus.rows} canManage onEdit={edit} onArchive={(id, value) => { state.mutate({ id, value }); }}/></div>}
    {!canManage && <DocumentList rows={focus.rows} canManage={false} onEdit={() => undefined} onArchive={() => undefined}/>}</section>;
}

function DocumentList({ rows, canManage, onEdit, onArchive }: { rows: HrDocument[] | undefined; canManage: boolean; onEdit: (item: HrDocument) => void; onArchive: (id: number, state: "Activo" | "Archivado") => void }) {
  const navigate=useNavigate();
  const review=useMutation({mutationFn:beginDocumentReview,onSuccess:row=>{void navigate(`/mis-solicitudes?vista=gestion&tramite=${String(row.id)}`);}});
  return <article className="overflow-hidden rounded-2xl border bg-white shadow-sm"><header className="border-b p-5"><h2 className="font-black">Documentos</h2></header>{review.isError&&<p role="alert" className="p-4 text-talca-600">{review.error.message}</p>}{!rows?.length ? <p className="p-10 text-center text-sm text-neutral-500">Seleccioná una carpeta o todavía no hay documentos.</p> : rows.map((item) => <div key={item.id} data-notification-record={item.id} className="flex flex-wrap items-center gap-4 border-b p-4 last:border-0"><span className="grid size-10 place-items-center rounded-xl bg-talca-50 text-talca-600"><FileText className="size-5"/></span><div className="min-w-52 flex-1"><strong className="block">{item.name}</strong>{item.review_status && <small className="block font-semibold">Revisión: {item.review_status}</small>}<small className="block text-neutral-500">{item.employee_name ?? "Archivo interno de RR. HH."}{item.employee_number ? " · Legajo " + item.employee_number : ""}</small><small className="text-neutral-500">{item.type_name} · {item.source === "employee" ? "Enviado por empleado" : "RR. HH."}</small></div><Button variant="outline" asChild><a href={`/api/v1/documents/files/${String(item.id)}?download=true`}><Download className="size-4"/>Abrir</a></Button>{canManage && <><Button variant="outline" disabled={review.isPending} onClick={()=>{review.mutate(item.id);}}>Revisar presentación</Button>{!item.review_request_id&&<Button variant="ghost" onClick={() => { onEdit(item); }}><Pencil className="size-4"/>Editar</Button>}<Button variant="ghost" onClick={() => { onArchive(item.id, item.state === "Activo" ? "Archivado" : "Activo"); }}><Archive className="size-4"/>{item.state === "Activo" ? "Archivar" : "Restaurar"}</Button></>}</div>)}</article>;
}

