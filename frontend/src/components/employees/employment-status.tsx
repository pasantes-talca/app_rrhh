import { SearchableSelect } from '../ui/searchable-select';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getCurrentUser, setEmployeeStatus } from "../../api/rrhh";
import { hasRole } from "../../lib/roles";
import { Button } from "../ui/button";
import { useState } from "react";
import { employmentStatusLabel } from "../../lib/employment";

export function EmploymentStatus({ id, estado,onDirtyChange,onBusyChange }: { id: number; estado: string | null;onDirtyChange?:(dirty:boolean)=>void;onBusyChange?:(busy:boolean)=>void }) {
  const client = useQueryClient();
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false });
  const [selected,setSelected] = useState<"Activo" | "Inactivo" | "Baja">();
  const change = useMutation({ mutationFn: (next: "Activo" | "Inactivo" | "Baja") => setEmployeeStatus(id, next),onMutate:()=>{onBusyChange?.(true);},onSettled:()=>{onBusyChange?.(false);}, onSuccess: async () => {
    onDirtyChange?.(false);
    setSelected(undefined);
    await client.invalidateQueries({ predicate: query => query.queryKey[0] !== "session" });
  } });
  const canChange = hasRole(session.data, "administrador", "recursos_humanos") && session.data?.employee_id !== id;
  const next = selected ?? (estado === "Activo"||estado === "Inactivo"||estado === "Baja" ? estado : "Activo");
  return <article className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-bold">Estado laboral</h2><p className="mt-2">Estado: <strong>{employmentStatusLabel(estado)}</strong></p>
    {canChange && <><p className="my-3 text-sm text-neutral-500">Inactivo y Dado de baja bloquean el ingreso y cierran las sesiones. No eliminan fichas ni historial. Volver a Activo no cambia contraseñas ni habilita cuentas desactivadas por Sistemas o de consultoras.</p><label className="mb-3 block text-sm font-semibold">Nuevo estado<SearchableSelect className="mt-2 block rounded-xl border bg-white p-3" value={next} disabled={change.isPending} onChange={event=>{setSelected(event.target.value as typeof next);onDirtyChange?.(event.target.value!==estado);}}><option value="Activo">Activo</option><option value="Inactivo">Inactivo</option><option value="Baja">Dado de baja</option></SearchableSelect></label><Button variant={next === "Activo" ? "default" : "outline"} disabled={change.isPending || next===estado} onClick={() => {
      if (window.confirm(`¿Cambiar el estado a ${employmentStatusLabel(next)}? ${next === "Activo" ? "Se mantienen los controles de acceso de la cuenta." : "Se bloqueará su acceso al sistema."}`)) change.mutate(next);
    }}>{change.isPending ? "Guardando…" : next===estado ? "Elegí un estado diferente" : next === "Baja" ? "Dar de baja" : next === "Inactivo" ? "Marcar inactivo" : "Dar de alta nuevamente"}</Button></>}
    {change.isError && <p role="alert" className="mt-3 text-red-700">{change.error.message}</p>}
    {change.isSuccess && <p role="status" className="mt-3 text-emerald-700">Estado actualizado correctamente.</p>}
  </article>;
}
