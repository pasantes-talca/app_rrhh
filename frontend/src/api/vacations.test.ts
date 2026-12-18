import { afterEach, expect, test, vi } from 'vitest';
import { requestVacation, resolveVacation } from './rrhh';

afterEach(() => {vi.unstubAllGlobals();});

function server(body: unknown, status = 400, html = false) {
  const fetch = vi.fn((url: string) => Promise.resolve(url.endsWith('/auth/csrf')
    ? Response.json({csrf_token: 'synthetic-token'})
    : html ? new Response('<html>Error del proxy</html>', {status, headers: {'Content-Type': 'text/html'}}) : Response.json(body, {status})));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

test.each([
  [['No tenés saldo disponible suficiente para ese período.'], 'No tenés saldo disponible suficiente para ese período.'],
  [['Ya tenés una solicitud pendiente o aprobada que se superpone con esas fechas.'], 'Ya tenés una solicitud pendiente o aprobada que se superpone con esas fechas.'],
  [{detail: 'RRHH debe habilitar el tipo de licencia Vacaciones.'}, 'RRHH debe habilitar el tipo de licencia Vacaciones.'],
  [{detail: ['Falta instalar la migración de trámites. Contactá a Sistemas.']}, 'Falta instalar la migración de trámites. Contactá a Sistemas.'],
  [{date_from: ['Fecha inválida.'], date_to: ['Campo requerido.']}, 'Desde: Fecha inválida. · Hasta: Campo requerido.'],
  [{attachment: ['Archivo demasiado grande.']}, 'Adjunto: Archivo demasiado grande.'],
  [{non_field_errors: ['Período inválido.']}, 'Período inválido.'],
])('muestra el motivo real de validación del servidor: %j', async (body, expected) => {
  server(body);
  await expect(requestVacation('2026-12-17', '2026-12-30', '.')).rejects.toThrow(expected);
});

test('envía las fechas ISO y no incluye adjunto si no se seleccionó', async () => {
  const fetch = server(['Error de validación de prueba']);
  await expect(requestVacation('2026-12-17', '2026-12-30', '')).rejects.toThrow('Error de validación de prueba');
  const call = fetch.mock.calls.find(([url]) => url.endsWith('/vacations/requests'));
  const init = (call as unknown as [string, RequestInit])[1];
  const data = init.body as FormData;
  expect(data.get('date_from')).toBe('2026-12-17');
  expect(data.get('date_to')).toBe('2026-12-30');
  expect(data.has('attachment')).toBe(false);
  expect(new Headers(init.headers).has('Content-Type')).toBe(false); // El navegador genera el límite multipart.
});

test('la resolución también muestra la validación de la aprobación', async () => {
  server(['Primero debe aprobar el supervisor.'], 409);
  await expect(resolveVacation(1, 'Aprobada', '')).rejects.toThrow('Primero debe aprobar el supervisor.');
});

test('una respuesta HTML del proxy no se muestra como contenido de la aplicación', async () => {
  server(null, 502, true);
  await expect(requestVacation('2026-12-17', '2026-12-30', '')).rejects.toThrow('HTTP 502');
});

test('informa que es necesario ingresar de nuevo si la sesión no es válida', async () => {
  server({detail: 'Unauthorized'}, 401);
  await expect(requestVacation('2026-12-17', '2026-12-30', '')).rejects.toThrow('Volvé a iniciar sesión');
});
