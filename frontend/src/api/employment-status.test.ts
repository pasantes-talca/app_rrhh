import { afterEach, expect, test, vi } from 'vitest';
import { setEmployeeStatus } from './rrhh';

afterEach(() => { vi.unstubAllGlobals(); });
function server(body: unknown, status = 400) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(url => Promise.resolve(url.endsWith('/auth/csrf') ? Response.json({ csrf_token: 'synthetic-token' }) : Response.json(body, { status })));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

test('la baja envía la fecha de egreso elegida a la ficha del empleado', async () => {
  const fetch = server({ fecha_egreso: ['Mensaje de prueba'] });
  await expect(setEmployeeStatus(11, 'Inactivo', '2026-11-30')).rejects.toThrow('Mensaje de prueba');
  const call = fetch.mock.calls.find(([url]) => url.endsWith('/employees/11/employment-status'));
  const body = call?.[1]?.body;
  if (typeof body !== 'string') throw new Error('Falta el cuerpo JSON del cambio de estado');
  expect(JSON.parse(body) as unknown).toEqual({ estado: 'Inactivo', fecha_egreso: '2026-11-30' });
});

test('Activo no envía una fecha de egreso', async () => {
  const estado = 'Activo';
  const fetch = server({ detail: 'Error sintético' });
  await expect(setEmployeeStatus(11, estado, '2026-11-30')).rejects.toThrow('No fue posible actualizar el estado');
  const call = fetch.mock.calls.find(([url]) => url.endsWith('/employees/11/employment-status'));
  const body = call?.[1]?.body;
  if (typeof body !== 'string') throw new Error('Falta el cuerpo JSON del cambio de estado');
  expect(JSON.parse(body) as unknown).toEqual({ estado });
});

test('envía la fecha de reingreso y muestra su validación', async () => {
  const fetch = server({ fecha_reingreso: ['El reingreso debe ser posterior al egreso.'] });
  await expect(setEmployeeStatus(11, 'Activo', undefined, '2026-12-01')).rejects.toThrow('El reingreso debe ser posterior al egreso.');
  const body = fetch.mock.calls.find(([url]) => url.endsWith('/employees/11/employment-status'))?.[1]?.body;
  if (typeof body !== 'string') throw new Error('Falta el cuerpo');
  expect(JSON.parse(body) as unknown).toEqual({ estado: 'Activo', fecha_reingreso: '2026-12-01' });
});

test('los errores de permiso no se confunden con una validación de fechas', async () => {
  server({ detail: 'Forbidden' }, 403);
  await expect(setEmployeeStatus(11, 'Inactivo', '2026-11-30')).rejects.toThrow('No tenés permiso');
});
