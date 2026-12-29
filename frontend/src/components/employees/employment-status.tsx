import { SearchableSelect } from '../ui/searchable-select';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getCurrentUser, setEmployeeStatus, type EmploymentMovement } from '../../api/rrhh';
import { hasRole } from '../../lib/roles';
import { Button } from '../ui/button';
import { useState } from 'react';
import { employmentStatusLabel } from '../../lib/employment';

type State = 'Activo' | 'Inactivo';
type Props = { id: number; estado: string | null; fechaEgreso?: string | null | undefined; fechaIngreso?: string | null | undefined; fechaReingreso?: string | null | undefined; historial?: EmploymentMovement[] | undefined; onDirtyChange?: (dirty: boolean) => void; onBusyChange?: (busy: boolean) => void };
const displayDate = (value: string) => value.split('-').reverse().join('/');
const followingDay = (value: string) => {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

export function EmploymentStatus({ id, estado, fechaEgreso, fechaIngreso, fechaReingreso, historial, onDirtyChange, onBusyChange }: Props) {
  const client = useQueryClient();
  const session = useQuery({ queryKey: ['session'], queryFn: getCurrentUser, retry: false });
  const [selected, setSelected] = useState<State>();
  const [exitDraft, setExitDraft] = useState<string>();
  const [reentryDraft, setReentryDraft] = useState('');
  const current = employmentStatusLabel(estado);
  const date = exitDraft ?? (current === 'Inactivo' ? fechaEgreso ?? '' : '');
  const next = selected ?? (current === 'Inactivo' ? 'Inactivo' : 'Activo');
  const reentry = current === 'Inactivo' && next === 'Activo';
  const isDirty = (value: State, exitDate: string) => value !== current || (value === 'Inactivo' && exitDate !== (fechaEgreso ?? ''));
  const changed = isDirty(next, date);
  const change = useMutation({
    mutationFn: (value: { estado: State; fechaEgreso?: string; fechaReingreso?: string }) => setEmployeeStatus(id, value.estado, value.fechaEgreso, value.fechaReingreso),
    onMutate: () => { onBusyChange?.(true); },
    onSettled: () => { onBusyChange?.(false); },
    onSuccess: async () => {
      onDirtyChange?.(false);
      setSelected(undefined);
      setExitDraft(undefined);
      setReentryDraft('');
      await client.invalidateQueries({ predicate: query => query.queryKey[0] !== 'session' });
    },
  });
  const canChange = hasRole(session.data, 'administrador', 'recursos_humanos') && session.data?.employee_id !== id;
  return <article className="rounded-2xl border bg-white p-5 shadow-sm">
    <h2 className="font-bold">Estado laboral</h2>
    <p className="mt-2">Estado: <strong>{employmentStatusLabel(estado)}</strong></p>
    {fechaEgreso && <p className="mt-2">Fecha de egreso registrada: <time dateTime={fechaEgreso}>{displayDate(fechaEgreso)}</time></p>}
    {fechaReingreso && <p className="mt-2">Último reingreso: <time dateTime={fechaReingreso}>{displayDate(fechaReingreso)}</time></p>}
    {canChange && <form aria-label="Cambiar estado laboral" onSubmit={event => {
      event.preventDefault();
      if (!changed || change.isPending || !event.currentTarget.reportValidity() || (next === 'Inactivo' && !date) || (reentry && !reentryDraft)) return;
      const message = next === 'Inactivo' ? `¿${current === 'Inactivo' ? 'Guardar la fecha de egreso' : 'Pasar al empleado a Inactivo'} con fecha ${displayDate(date)}? La fecha se guardará en su ficha.${current === 'Inactivo' ? '' : ' Se bloqueará su acceso al sitio al confirmar.'}` : reentry ? `¿Registrar el reingreso del ${displayDate(reentryDraft)} y volver a Activo? El egreso anterior se conservará en el historial. No se reactivan cuentas deshabilitadas por Sistemas.` : '¿Cambiar el estado a Activo? Se mantienen los controles de acceso de la cuenta.';
      if (window.confirm(message)) change.mutate({ estado: next, ...(next === 'Inactivo' ? { fechaEgreso: date } : reentry ? { fechaReingreso: reentryDraft } : {}) });
    }}>
      <p className="my-3 text-sm text-neutral-500">Inactivo bloquea el acceso al sitio y cierra las sesiones. No elimina la ficha ni su historial. Un reingreso vuelve a Activo sin cambiar la contraseña ni habilitar cuentas desactivadas por Sistemas o de consultoras.</p>
      <label className="mb-3 block text-sm font-semibold">Nuevo estado<SearchableSelect aria-label="Nuevo estado" className="mt-2 block rounded-xl border bg-white p-3" value={next} disabled={change.isPending} onChange={event => {
        const value = event.target.value as State;
        setSelected(value); change.reset(); onDirtyChange?.(isDirty(value, date));
      }}><option value="Activo">Activo</option><option value="Inactivo">Inactivo</option></SearchableSelect></label>
      {next === 'Inactivo' && <>
        <label className="mb-3 block text-sm font-semibold">Fecha de egreso<input className="mt-2 block w-full rounded-xl border bg-white p-3" type="date" required min={fechaReingreso || fechaIngreso || undefined} value={date} disabled={change.isPending} onChange={event => {
          setExitDraft(event.target.value); change.reset(); onDirtyChange?.(isDirty(next, event.target.value));
        }}/></label>
        <p className="mb-3 text-sm text-neutral-500">Indicá la fecha de egreso que se guardará en la ficha del empleado. La baja y el bloqueo de acceso se aplican al confirmar, no se programan para esa fecha.</p>
      </>}
      {reentry && <><label className="mb-3 block text-sm font-semibold">Fecha de reingreso<input className="mt-2 block w-full rounded-xl border bg-white p-3" type="date" required min={fechaEgreso ? followingDay(fechaEgreso) : fechaReingreso || fechaIngreso || undefined} value={reentryDraft} disabled={change.isPending} onChange={event => { setReentryDraft(event.target.value); change.reset(); onDirtyChange?.(true); }}/></label><p className="mb-3 text-sm text-neutral-500">El reingreso debe ser posterior al último egreso. Se conserva el ingreso original y los movimientos anteriores. El acceso se habilita al confirmar, no se programa para esa fecha.</p></>}
      <Button type="submit" variant={next === 'Activo' ? 'default' : 'outline'} disabled={change.isPending || !changed || (next === 'Inactivo' && !date) || (reentry && !reentryDraft)}>{change.isPending ? 'Guardando…' : !changed ? 'Elegí un estado diferente' : next === 'Inactivo' ? current === 'Inactivo' ? 'Guardar fecha de egreso' : 'Desactivar empleado' : reentry ? 'Registrar reingreso' : 'Activar empleado'}</Button>
    </form>}
    {change.isError && <p role="alert" className="mt-3 text-red-700">{change.error.message}</p>}
    {change.isSuccess && <p role="status" className="mt-3 text-emerald-700">{change.variables.estado === 'Inactivo' ? 'Estado y fecha de egreso guardados correctamente.' : change.variables.fechaReingreso ? 'Reingreso registrado correctamente.' : 'Estado actualizado correctamente.'}</p>}
    {!!historial?.length && <section className="mt-5" aria-label="Historial laboral"><h3 className="font-bold">Historial laboral</h3><ul className="mt-2 space-y-2 text-sm">{historial.map((item, index) => <li key={index}>{item.movimiento === 'reingreso' ? 'Reingreso' : item.movimiento === 'correccion_egreso' ? 'Corrección de egreso' : 'Egreso'}: {displayDate(item.fecha)}{item.movimiento === 'reingreso' && item.egreso_anterior ? ` · Egreso anterior: ${displayDate(item.egreso_anterior)}` : ''}</li>)}</ul></section>}
  </article>;
}
