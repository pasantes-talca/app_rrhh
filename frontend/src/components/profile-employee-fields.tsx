import type { ProfileEmployeeField } from "../api/rrhh";

const multiline = new Set(["domicilio_completo", "familiares_a_cargo", "estado_salud", "salud_reporte"]);

type Props = {
  fields: ProfileEmployeeField[];
  values: Record<string, string | null>;
  lockedColumns?: string[];
  mode?:'personal'|'hr';
  onChange: (column: string, value: string | null) => void;
};

export function ProfileEmployeeFields({ fields, values, lockedColumns = [], mode='personal', onChange }: Props) {
  const groups = [...new Set(fields.map(field => field.group))];
  return <div className="space-y-4 md:col-span-2">
    <p className="rounded-xl border p-4 text-sm text-neutral-600">{mode==='hr'?'Podés corregir los datos cargados y completar los vacíos. Desplegá cada grupo para editarlo; los identificadores técnicos permanecen protegidos.':'Completá sólo los campos vacíos. Para corregir los que ya tienen datos, usá «Solicitar cambio a RRHH».'} Los campos con nombres similares corresponden a columnas distintas de la ficha de origen.</p>
    {groups.map(group => <details key={group} className="rounded-xl border p-4" open={mode==='personal'?true:undefined}>
      <summary className="cursor-pointer font-bold">{group}</summary>
      <div className="mt-4 grid min-w-0 gap-4 md:grid-cols-2">
        {fields.filter(field => field.group === group).map(field => <label key={field.column} className="min-w-0 text-sm font-semibold">
          {field.label}
          <small className="ml-2 font-normal text-neutral-500">{field.column}</small>
          {multiline.has(field.column) ? <textarea
            aria-label={field.label}
            className="mt-2 block min-h-24 w-full min-w-0 resize-y rounded-xl border border-neutral-300 bg-white px-3 py-2 outline-none focus:border-talca-500"
            maxLength={10000}
            rows={3}
            readOnly={field.read_only || lockedColumns.includes(field.column)}
            value={values[field.column] ?? ""}
            onChange={event => { onChange(field.column, event.target.value || null); }}
          /> : <input
            aria-label={field.label}
            className="mt-2 h-11 w-full min-w-0 rounded-xl border border-neutral-300 bg-white px-3 outline-none focus:border-talca-500 read-only:opacity-70"
            type={field.type === "date" ? "date" : "text"}
            readOnly={field.read_only || lockedColumns.includes(field.column)}
            maxLength={field.read_only ? undefined : 10000}
            value={values[field.column] ?? ""}
            onChange={event => { onChange(field.column, event.target.value || null); }}
          />}
          {field.read_only && <small className="mt-1 block font-normal text-neutral-500">{field.column === "supervisor" ? mode==='hr'?'La asignación vigente se administra en «Supervisor para solicitudes».':'Solo RRHH puede modificar el supervisor.' : "Dato técnico de solo lectura."}</small>}
        </label>)}
      </div>
    </details>)}
  </div>;
}
