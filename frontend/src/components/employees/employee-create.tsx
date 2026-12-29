import { SearchableSelect } from '../ui/searchable-select';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { createEmployee, getProfileCatalogs, type EmployeeInput, type ProfileCatalogs,type EmployeeDetail } from "../../api/rrhh";
import { Button } from "../ui/button";
import { useState } from 'react';

const textFields = [
  ["nombre_apellido", "Nombre y apellido", "text", 150], ["dni", "DNI", "text", 20],
  ["legajo", "Legajo", "text", 50], ["cuil", "CUIL", "text", 30],
  ["correo", "Correo", "email", 150], ["telefono", "Teléfono", "tel", 50],
  ["fecha_nacimiento", "Fecha de nacimiento", "date", 0], ["fecha_ingreso", "Fecha de ingreso", "date", 0],
  ["domicilio", "Domicilio", "text", 200], ["provincia", "Provincia", "text", 100],
  ["codigo_postal", "Código postal", "text", 20], ["licencia_conducir", "Licencia de conducir", "text", 100],
] as const;
const selects: [keyof EmployeeInput, string, Exclude<keyof ProfileCatalogs, "employee_fields">][] = [
  ["empresa_id", "Empresa", "companies"], ["sector_id", "Sector", "sectors"],
  ["puesto_id", "Puesto", "positions"], ["supervisor_id", "Supervisor", "supervisors"],
  ["jornada_id", "Jornada", "schedules"],
];

export function EmployeeCreate({onClose,onCreated,onDirtyChange,onBusyChange}:{onClose:()=>void;onCreated?:(employee:EmployeeDetail)=>void;onDirtyChange?:(dirty:boolean)=>void;onBusyChange?:(busy:boolean)=>void}) {
  const client = useQueryClient();
  const [state, setState] = useState('Activo');
  const navigate = useNavigate();
  const catalogs = useQuery({ queryKey: ["profile-catalogs"], queryFn: getProfileCatalogs });
  const create = useMutation({ mutationFn: createEmployee,onMutate:()=>{onBusyChange?.(true);},onSettled:()=>{onBusyChange?.(false);}, onSuccess: async employee => {
    onDirtyChange?.(false);
    await client.invalidateQueries({ predicate: query => query.queryKey[0] !== "session" });
    if(onCreated){onCreated(employee);return;}
    await navigate(`/empleados/${String(employee.id)}?company=`);
    onClose();
  } });
  return <article className="rounded-2xl border bg-white p-5 shadow-sm sm:p-7" aria-labelledby="employee-create-title">
    <h2 id="employee-create-title" className="text-xl font-black">Agregar empleado</h2>
    <p className="mt-2 text-sm text-neutral-500">Se guardará en la ficha de empleados de RR. HH. No modifica Trilay ni crea una cuenta de acceso.</p>
    {catalogs.isError && <p role="alert" className="mt-4">{catalogs.error.message}</p>}
    <form aria-label="Registrar empleado" className="mt-5 space-y-5" onChange={()=>{onDirtyChange?.(true);}} onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const data: Record<string, string | number | null> = {};
      for (const [key, value] of form.entries()) data[key] = typeof value === "string" && value.trim() ? value.trim() : null;
      for (const [key] of selects) data[key] = data[key] === null ? null : Number(data[key]);
      data.jornada_horas = data.jornada_horas === null ? null : Number(data.jornada_horas);
      create.mutate(data as EmployeeInput);
    }}>
      <fieldset disabled={create.isPending} className="grid min-w-0 gap-4 sm:grid-cols-2">
        {textFields.map(([name, label, type, max]) => <label key={name} className="min-w-0 space-y-2 text-sm font-semibold">{label}{name === "nombre_apellido" || name === "dni" ? " *" : ""}<input name={name} type={type} maxLength={max || undefined} required={name === "nombre_apellido" || name === "dni"} className="block w-full min-w-0 rounded-xl border p-3"/></label>)}
        {selects.map(([name, label, catalog]) => <label key={name} className="min-w-0 space-y-2 text-sm font-semibold">{label}<SearchableSelect aria-label={label} name={name} defaultValue="" disabled={!catalogs.data} className="block w-full min-w-0 rounded-xl border p-3"><option value="">Sin informar</option>{catalogs.data?.[catalog].map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</SearchableSelect></label>)}
        <label className="space-y-2 text-sm font-semibold">Horas de jornada<input name="jornada_horas" type="number" min="0" max="99.99" step="0.01" className="block w-full rounded-xl border p-3"/></label>
        <label className="space-y-2 text-sm font-semibold">Género<SearchableSelect name="genero" defaultValue="" className="block w-full rounded-xl border p-3">{["", "Masculino", "Femenino", "Otro", "Prefiere no informar"].map(value => <option key={value} value={value}>{value || "Sin informar"}</option>)}</SearchableSelect></label>
        <label className="space-y-2 text-sm font-semibold">Estado<SearchableSelect aria-label="Estado" name="estado" value={state} onChange={event => { setState(event.target.value); }} className="block w-full rounded-xl border p-3">{["Activo", "Inactivo"].map(value => <option key={value} value={value}>{value}</option>)}</SearchableSelect></label>
        {state === 'Inactivo' && <label className="space-y-2 text-sm font-semibold">Fecha de egreso<input name="fecha_egreso" type="date" required className="block w-full rounded-xl border p-3"/></label>}
      </fieldset>
      {create.isError && <p role="alert" className="rounded-xl bg-talca-50 p-4 text-sm text-talca-600">{create.error.message}</p>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={create.isPending || !catalogs.data}>{create.isPending ? "Guardando…" : "Guardar empleado"}</Button><Button type="button" variant="outline" disabled={create.isPending} onClick={onClose}>Cancelar</Button></div>
    </form>
  </article>;
}
