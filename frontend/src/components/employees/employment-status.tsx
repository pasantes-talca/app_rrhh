import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getCurrentUser, setEmployeeStatus } from "../../api/rrhh";
import { hasRole } from "../../lib/roles";
import { Button } from "../ui/button";

export function EmploymentStatus({ id, estado }: { id: number; estado: string | null }) {
  const client = useQueryClient();
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false });
  const change = useMutation({ mutationFn: (next: "Activo" | "Baja") => setEmployeeStatus(id, next), onSuccess: async () => {
    await client.invalidateQueries({ predicate: query => query.queryKey[0] !== "session" });
  } });
  const canChange = hasRole(session.data, "administrador", "recursos_humanos") && session.data?.employee_id !== id;
  const next = estado === "Baja" ? "Activo" : "Baja";
  return <article className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-bold">Estado laboral</h2><p className="mt-2">Estado: <strong>{estado || "Sin informar"}</strong></p>
    {canChange && <><p className="my-3 text-sm text-neutral-500">La baja bloquea las cuentas vinculadas y cierra sus sesiones. No elimina documentos ni historial. La reactivación no cambia contraseñas ni habilita cuentas desactivadas por Sistemas.</p><Button variant={next === "Baja" ? "outline" : "default"} disabled={change.isPending} onClick={() => {
      if (window.confirm(next === "Baja" ? "¿Dar de baja a este empleado y bloquear su acceso al sistema?" : "¿Reactivar a este empleado? Podrá volver a ingresar con sus credenciales.")) change.mutate(next);
    }}>{change.isPending ? "Guardando…" : next === "Baja" ? "Dar de baja" : "Dar de alta nuevamente"}</Button></>}
    {change.isError && <p role="alert" className="mt-3 text-red-700">{change.error.message}</p>}
    {change.isSuccess && <p role="status" className="mt-3 text-emerald-700">Estado actualizado correctamente.</p>}
  </article>;
}
