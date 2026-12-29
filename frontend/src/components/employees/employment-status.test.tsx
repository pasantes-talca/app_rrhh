import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getCurrentUser, setEmployeeStatus, type EmployeeDetail, type SessionUser } from '../../api/rrhh';
import { EmploymentStatus } from './employment-status';

vi.mock('../../api/rrhh', () => ({ getCurrentUser: vi.fn(), setEmployeeStatus: vi.fn() }));
const hr: SessionUser = { id: 2, username: 'synthetic-hr', display_name: 'RRHH', role: 'recursos_humanos', employee_id: null, employee2_id: null, must_change_password: false, permissions: [] };
const saved: EmployeeDetail = { id: 11, estado: 'Inactivo', fecha_egreso: '2026-11-30', fecha_ingreso: '2020-01-01', numero_legajo: '11', numero_documento: 'TEST-11', nombre: null, apellido: null, nombre_completo: 'Persona sintética', empresa: null, sector: null, puesto: null, correo: null, telefono: null, fecha_nacimiento: null, sexo: null, domicilio: null, provincia: null, codigo_postal: null, cuil: null, licencia_conducir: null };
const confirmation = vi.fn<(message?: string) => boolean>();

beforeEach(() => {
  vi.mocked(getCurrentUser).mockResolvedValue(hr);
  vi.mocked(setEmployeeStatus).mockResolvedValue(saved);
  confirmation.mockReturnValue(true);
  vi.spyOn(window, 'confirm').mockImplementation(confirmation);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });
function mount(props: Partial<Parameters<typeof EmploymentStatus>[0]> = {}) {
  const onDirtyChange = vi.fn(), onBusyChange = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><EmploymentStatus id={11} estado="Activo" fechaIngreso="2020-01-01" onDirtyChange={onDirtyChange} onBusyChange={onBusyChange} {...props}/></QueryClientProvider>);
  return { onDirtyChange, onBusyChange };
}
async function select(state: string) {
  fireEvent.change(await screen.findByLabelText('Nuevo estado'), { target: { value: state } });
}

test('al dar de baja pide una fecha sin inventarla y guarda exactamente la elegida', async () => {
  const callbacks = mount();
  expect(screen.queryByLabelText('Fecha de egreso')).not.toBeInTheDocument();
  await select('Inactivo');
  const date = screen.getByLabelText('Fecha de egreso');
  expect(date).toBeRequired(); expect(date).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Desactivar empleado' })).toBeDisabled();
  fireEvent.submit(screen.getByRole('form', { name: 'Cambiar estado laboral' }));
  expect(setEmployeeStatus).not.toHaveBeenCalled();
  fireEvent.change(date, { target: { value: '2026-11-30' } });
  expect(callbacks.onDirtyChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole('button', { name: 'Desactivar empleado' }));
  await waitFor(() => { expect(setEmployeeStatus).toHaveBeenCalledWith(11, 'Inactivo', '2026-11-30', undefined); });
  expect(confirmation).toHaveBeenCalledWith(expect.stringContaining('30/11/2026'));
  expect(await screen.findByRole('status')).toHaveTextContent('Estado y fecha de egreso guardados correctamente.');
  expect(callbacks.onDirtyChange).toHaveBeenLastCalledWith(false);
  expect(callbacks.onBusyChange).toHaveBeenCalledWith(true);
  await waitFor(() => { expect(callbacks.onBusyChange).toHaveBeenLastCalledWith(false); });
});

test('cancelar la confirmación conserva el borrador sin dar de baja ni guardar', async () => {
  confirmation.mockReturnValue(false);
  mount(); await select('Inactivo');
  fireEvent.change(screen.getByLabelText('Fecha de egreso'), { target: { value: '2026-11-30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Desactivar empleado' }));
  expect(setEmployeeStatus).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Fecha de egreso')).toHaveValue('2026-11-30');
});

test('una nueva baja después de una reactivación pide una nueva fecha y no reutiliza la histórica', async () => {
  mount({ estado: 'Activo', fechaEgreso: '2025-11-30' });
  await select('Inactivo');
  expect(screen.getByText('30/11/2025')).toBeVisible();
  expect(screen.getByLabelText('Fecha de egreso')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Desactivar empleado' })).toBeDisabled();
});

test('una fecha anterior al ingreso no se envía', async () => {
  mount(); await select('Inactivo');
  const date = screen.getByLabelText('Fecha de egreso');
  expect(date).toHaveAttribute('min', '2020-01-01');
  fireEvent.change(date, { target: { value: '2019-12-31' } });
  fireEvent.click(screen.getByRole('button', { name: 'Desactivar empleado' }));
  expect(setEmployeeStatus).not.toHaveBeenCalled();
  expect(confirmation).not.toHaveBeenCalled();
});

test('el reingreso pide una fecha nueva, sin reenviar el egreso', async () => {
  mount({ estado: 'Inactivo', fechaEgreso: '2026-11-30' }); await select('Activo');
  expect(screen.queryByLabelText('Fecha de egreso')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Fecha de reingreso')).toHaveValue('');
  expect(screen.getByLabelText('Fecha de reingreso')).toHaveAttribute('min', '2026-12-01');
  expect(screen.getByRole('button', { name: 'Registrar reingreso' })).toBeDisabled();
  expect(screen.getByText('30/11/2026')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Fecha de reingreso'), { target: { value: '2026-12-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrar reingreso' }));
  await waitFor(() => { expect(setEmployeeStatus).toHaveBeenCalledWith(11, 'Activo', undefined, '2026-12-01'); });
});

test('muestra la fecha registrada y permite corregirla explícitamente sin cambiar el estado', async () => {
  const callbacks = mount({ estado: 'Inactivo', fechaEgreso: '2026-11-30' });
  const date = await screen.findByLabelText('Fecha de egreso');
  expect(date).toHaveValue('2026-11-30');
  expect(screen.getByText('30/11/2026')).toBeVisible();
  fireEvent.change(date, { target: { value: '2026-12-01' } });
  expect(callbacks.onDirtyChange).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole('button', { name: 'Guardar fecha de egreso' }));
  await waitFor(() => { expect(setEmployeeStatus).toHaveBeenCalledWith(11, 'Inactivo', '2026-12-01', undefined); });
});

test('conserva la fecha y muestra un error si falla el guardado', async () => {
  vi.mocked(setEmployeeStatus).mockRejectedValue(new Error('No fue posible guardar la fecha.'));
  mount(); await select('Inactivo');
  fireEvent.change(screen.getByLabelText('Fecha de egreso'), { target: { value: '2026-11-30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Desactivar empleado' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible guardar la fecha.');
  expect(screen.getByLabelText('Fecha de egreso')).toHaveValue('2026-11-30');
  expect(screen.getByRole('button', { name: 'Desactivar empleado' })).toBeEnabled();
});

test('el empleado no puede cambiar su propio estado ni cargar fecha de egreso desde este control', async () => {
  vi.mocked(getCurrentUser).mockResolvedValue({ ...hr, employee_id: 11 });
  mount({ estado: 'Inactivo', fechaEgreso: '2026-11-30' });
  await screen.findByText('30/11/2026');
  expect(screen.queryByLabelText('Nuevo estado')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Fecha de egreso')).not.toBeInTheDocument();
});

test('solo ofrece dos estados e interpreta una baja histórica como Inactivo', async () => {
  mount({ estado: 'Baja', fechaEgreso: '2026-11-30', historial: [{ movimiento: 'egreso', fecha: '2026-11-30', ingreso_original: '2020-01-01', ingreso_periodo: '2020-01-01', egreso_anterior: null }] });
  const control = await screen.findByLabelText('Nuevo estado');
  expect(control).toHaveValue('Inactivo');
  expect(control.querySelectorAll('option')).toHaveLength(2);
  expect(screen.getByRole('region', { name: 'Historial laboral' })).toHaveTextContent('Egreso: 30/11/2026');
});
