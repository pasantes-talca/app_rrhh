import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { EmployeeInactiveError, employeeInactiveEvent, employeeInactiveMessage } from "../lib/employment";
import { getCurrentUser } from "../api/rrhh";

export function RutaProtegida({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [blocked, setBlocked] = useState("");
  const session = useQuery({ queryKey: ["session"], queryFn: getCurrentUser, retry: false, refetchInterval: 30_000 });
  useEffect(() => {
    const block = (event: Event) => {
      setBlocked(event instanceof CustomEvent && typeof event.detail === "string" ? event.detail : employeeInactiveMessage);
      void client.cancelQueries().then(() => { client.removeQueries({ predicate: query => query.queryKey[0] !== "session" }); });
    };
    window.addEventListener(employeeInactiveEvent, block);
    return () => { window.removeEventListener(employeeInactiveEvent, block); };
  }, [client]);
  if (blocked || session.error instanceof EmployeeInactiveError) return <main className="grid min-h-screen place-items-center bg-[#f7f4f2] p-5"><section role="alert" className="w-full max-w-lg rounded-2xl border bg-white p-8 text-center shadow-sm"><h1 className="text-2xl font-bold text-red-700">Acceso bloqueado</h1><p className="mt-4 text-neutral-700">{blocked || session.error?.message}</p><button className="mt-6 rounded-xl bg-red-600 px-5 py-3 font-semibold text-white" onClick={() => { client.clear(); void navigate("/login", { replace: true }); }}>Volver al ingreso</button></section></main>;
  if (session.isPending) return <div className="grid min-h-screen place-items-center bg-[#f7f4f2] text-sm text-neutral-500">Cargando sesión…</div>;
  if (session.isError) return <Navigate to="/login" replace />;
  if (session.data.must_change_password && location.pathname !== "/perfil") return <Navigate to="/perfil" replace />;
  return children;
}


