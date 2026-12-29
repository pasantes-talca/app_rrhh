import { afterEach, expect, test, vi } from 'vitest';
import { downloadNewsPdf } from './news-pdf';

const mock = vi.hoisted(() => ({ canvas: vi.fn(), addImage: vi.fn(), addPage: vi.fn(), properties: vi.fn(), output: vi.fn(() => new Blob(['%PDF-test'], { type: 'application/pdf' })) }));
vi.mock('html-to-image', () => ({ toCanvas: mock.canvas }));
vi.mock('jspdf', () => ({ jsPDF: class {
  internal = { pageSize: { getWidth: () => 210, getHeight: () => 297 } };
  addImage = mock.addImage; addPage = mock.addPage; setProperties = mock.properties; output = mock.output;
} }));

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.clearAllMocks(); });

function setup(height = 1600) {
  vi.useFakeTimers();
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve() } });
  const url = vi.fn(() => 'blob:test');
  const revoke = vi.fn();
  vi.stubGlobal('URL', class extends URL { static createObjectURL = url; static revokeObjectURL = revoke; });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  mock.canvas.mockResolvedValue({ width: 900, height, toDataURL: () => 'data:image/jpeg;base64,dGVzdA==' });
  return { node: document.createElement('div'), url, revoke, click };
}

test('descarga sólo el diseño en PDF, sanea el nombre y libera el archivo temporal', async () => {
  const { node, click, url, revoke } = setup();
  await downloadNewsPdf(node, '../¡Feliz día!');
  expect(mock.canvas).toHaveBeenCalledWith(node, expect.objectContaining({ includeQueryParams: true, fetchRequestInit: { credentials: 'same-origin' } }));
  expect(mock.canvas.mock.calls[0]?.[1]).not.toHaveProperty('backgroundColor');
  expect(mock.addImage).toHaveBeenCalledTimes(1);
  expect(mock.addPage).not.toHaveBeenCalled();
  expect(url).toHaveBeenCalledWith(expect.any(Blob));
  expect(click.mock.instances[0]).toHaveAttribute('download', 'talca-Feliz-dia.pdf');
  vi.runAllTimers();
  expect(revoke).toHaveBeenCalledWith('blob:test');
});

test('una lista larga continúa en otras páginas en lugar de recortarse', async () => {
  const { node } = setup(5000);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,dGVzdA==');
  await downloadNewsPdf(node, 'Cumpleaños');
  expect(mock.addImage).toHaveBeenCalledTimes(4);
  expect(mock.addPage).toHaveBeenCalledTimes(3);
});

test('no descarga un PDF vacío ni omite silenciosamente una imagen que falló', async () => {
  const { node, click } = setup();
  const image = document.createElement('img');
  image.decode = vi.fn().mockRejectedValue(new Error('No cargó'));
  node.appendChild(image);
  await expect(downloadNewsPdf(node, 'Noticia')).rejects.toThrow('No cargó');
  expect(mock.canvas).not.toHaveBeenCalled();
  expect(click).not.toHaveBeenCalled();
});

test('el PDF de una pieza fija incrusta los bytes JPEG originales sin pasar por canvas', async () => {
  const { node, click } = setup();
  node.dataset.originalArtwork = 'true';
  const image = document.createElement('img');
  image.src = '/api/v1/news/artworks/trabajador';
  image.decode = vi.fn().mockResolvedValue(undefined);
  Object.defineProperties(image, { naturalWidth: { value: 900 }, naturalHeight: { value: 1600 } });
  node.appendChild(image);
  const bytes = new Uint8Array([255, 216, 255, 217]);
  const fetch = vi.fn().mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(bytes.buffer) });
  vi.stubGlobal('fetch', fetch);
  await downloadNewsPdf(node, 'Día del Trabajador');
  expect(fetch).toHaveBeenCalledWith(image.src, { credentials: 'same-origin' });
  expect(mock.canvas).not.toHaveBeenCalled();
  expect(mock.addImage.mock.calls[0]?.[0]).toEqual(bytes);
  expect(mock.addImage.mock.calls[0]?.[1]).toBe('JPEG');
  expect(mock.addPage).not.toHaveBeenCalled();
  expect(click).toHaveBeenCalled();
});
