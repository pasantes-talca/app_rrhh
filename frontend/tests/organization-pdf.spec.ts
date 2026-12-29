import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const python = fileURLToPath(new URL(process.platform === 'win32' ? '../../backend/.venv/Scripts/python.exe' : '../../backend/.venv/bin/python', import.meta.url));
const inspectPdf = `import json,sys
from pypdf import PdfReader
reader=PdfReader(sys.argv[1]);page=reader.pages[0]
fonts=page['/Resources']['/Font'].get_object().values()
print(json.dumps({'pages':len(reader.pages),'width':float(page.mediabox.width),'height':float(page.mediabox.height),'images':len(page.images),'embedded_font':any('/FontFile2' in f.get_object().get('/FontDescriptor',{}) for f in fonts),'text':page.extract_text()},ensure_ascii=True))`;

test('Mendoza y Salta descargan el mismo esquema completo en una hoja horizontal vectorial', async ({page}) => {
  await page.goto('/login');
  await page.getByLabel('Usuario', {exact: true}).fill('synthetic-hr');
  await page.getByLabel('Contraseña', {exact: true}).fill('Synthetic!2026');
  await page.getByRole('button', {name: 'Ingresar', exact: true}).click();
  await expect(page).toHaveURL(/\/$/);
  for (const site of ['mendoza', 'salta']) {
    await page.goto(`/estructura?sede=${site}`);
    await expect(page.getByText(/una sola hoja horizontal de gran formato/)).toBeVisible();
    const response = await page.request.get(`/api/v1/organization?site=${site}`);
    const data = await response.json() as {layout_diagram: {width: number; height: number; nodes: Array<{title: string; members: string[]}>}};
    await expect(page.locator('[data-diagram-node]')).toHaveCount(data.layout_diagram.nodes.length);
    const downloading = page.waitForEvent('download');
    await page.getByRole('link', {name: 'Descargar PDF', exact: true}).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(`organigrama-talca-${site}.pdf`);
    expect(await download.failure()).toBeNull();
    const path = await download.path();
    if (!path) throw new Error('No se generó el organigrama PDF.');
    const info = JSON.parse(execFileSync(python, ['-c', inspectPdf, path], {encoding: 'utf8', windowsHide: true})) as {
      pages: number; width: number; height: number; images: number; embedded_font: boolean; text: string;
    };
    expect(info.pages).toBe(1);
    expect(info.width).toBeGreaterThan(info.height);
    expect(info.width).toBe(data.layout_diagram.width);
    expect(info.height).toBe(data.layout_diagram.height);
    expect(info.images).toBe(0);
    expect(info.embedded_font).toBe(true);
    const text = info.text.replace(/\s+/g, ' ');
    for (const node of data.layout_diagram.nodes) {
      for (const caption of [node.title, ...node.members]) {
        if (caption) expect(text).toContain(caption.replace(/\s+/g, ' '));
      }
    }
  }
});
