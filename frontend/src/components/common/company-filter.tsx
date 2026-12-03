import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { z } from "zod";
import { request } from "../../api/rrhh";

const schema = z.object({ selected: z.string(), companies: z.array(z.object({ value: z.string(), label: z.string() })) });
async function load() {
  const response = await request("/api/v1/company-scope");
  if (!response.ok) throw new Error("No fue posible cargar el filtro de empresas.");
  return schema.parse(await response.json());
}
async function select(company: string) {
  const response = await request("/api/v1/company-scope", { method: "POST", body: JSON.stringify({ company }) });
  if (!response.ok) throw new Error("No fue posible cambiar la empresa seleccionada.");
  return schema.parse(await response.json());
}

export function CompanyFilter() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["company-scope"], queryFn: load });
  const change = useMutation({ mutationFn: select, onMutate: async () => {
    // Evitar que respuestas de la empresa anterior repueblen las consultas.
    await client.cancelQueries({ predicate: item => item.queryKey[0] !== "session" });
  }, onSuccess: async value => {
    client.setQueryData(["company-scope"], value);
    await client.resetQueries({ predicate: item => !["company-scope", "session"].includes(String(item.queryKey[0])) });
  } });
  return <div className="company-filter" aria-busy={change.isPending}>
    <label><Building2 size={17}/><span>Empresa de los empleados</span>
      <select aria-label="Filtrar por empresa" value={query.data?.selected ?? ""} disabled={!query.data || change.isPending}
        onChange={event => { change.mutate(event.target.value); }}>
        <option value="">Todas las empresas</option>
        {query.data?.companies.map(company => <option key={company.value} value={company.value}>{company.label}</option>)}
      </select>
    </label>
    {(query.isError || change.isError) && <p role="alert">{change.error?.message ?? query.error?.message}</p>}
  </div>;
}
