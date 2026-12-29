import { afterEach, expect, test, vi } from 'vitest';
import { downloadVacationsExcel } from './rrhh';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

test('descarga un XLSX con año y empleado, enviando la sesión y liberando el archivo temporal', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValue(new Response('synthetic-xlsx', {headers: {'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}}));
  vi.stubGlobal('fetch', fetch);
  const create = vi.fn().mockReturnValue('blob:synthetic-vacations');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL { static createObjectURL = create; static revokeObjectURL = revoke; });
  let downloaded = '';
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloaded = this.download; });
  await downloadVacationsExcel(2027, 15);
  expect(fetch).toHaveBeenCalledWith('/api/v1/vacations/export?year=2027&employee_id=15', expect.objectContaining({credentials: 'include'}));
  expect(downloaded).toBe('vacaciones-2027.xlsx');
  expect(create).toHaveBeenCalledTimes(1);
  expect(document.querySelector('a[download]')).toBeNull();
  vi.runAllTimers();
  expect(revoke).toHaveBeenCalledWith('blob:synthetic-vacations');
});

test.each([403, 404, 500])('no descarga respuestas HTTP %s como si fueran Excel', async status => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({detail: 'Error sintético'}, {status})));
  await expect(downloadVacationsExcel(2027)).rejects.toThrow(status === 403 ? 'No tenés permiso' : status === 404 ? 'El empleado no está disponible' : 'No fue posible descargar');
});

test('rechaza una página HTML de inicio de sesión aunque responda HTTP 200', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>login</html>', {headers: {'content-type': 'text/html'}})));
  await expect(downloadVacationsExcel(2027)).rejects.toThrow('no devolvió un Excel válido');
});
