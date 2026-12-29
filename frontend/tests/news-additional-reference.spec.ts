import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('los seis formatos adicionales se previsualizan, descargan y guardan sin imagen adjunta', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill('synthetic-hr');
  await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/noticias');
  const cases = [
    ['dias_patrios', 'bandera', 'DÍA DE LA\nBANDERA', 'Un solo sentimiento, una'],
    ['dias_patrios', 'revolucion_mayo', 'REVOLUCIÓN\nDE MAYO', '¡VIVA LA PATRIA,\nEQUIPO!'],
    ['efemeride', 'trabajador', '1 DE MAYO', 'Feliz día del Trabajador.'],
    ['efemeride', 'aguas_gaseosas', 'DÍA DEL\nTRABAJADOR\nDE AGUAS\nGASEOSAS', 'HOY QUEREMOS RECONOCER,'],
    ['efemeride', 'mujer', 'DÍA DE\nLA MUJER', 'CADA MUJER APORTA DÍA A DÍA.'],
    ['pausas_activas', 'general', 'Pausas\nactivas', 'Viernes 19/6'],
  ] as const;
  const errors: string[] = [];
  page.on('pageerror', error => { errors.push(error.message); });
  for (const [editorType, occasion, title, expected] of cases) {
    const key = occasion === 'general' ? editorType : occasion;
    await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
    await page.getByLabel('Tipo de noticia', { exact: true }).selectOption(editorType);
    if (occasion !== 'general') await page.getByLabel(editorType === 'dias_patrios' ? 'Día patrio' : 'Diseño de la pieza', { exact: true }).selectOption(occasion);
    const fixed = occasion !== 'general';
    if (fixed) await expect(page.getByLabel('Título', { exact: true })).toHaveCount(0);
    else await expect(page.getByLabel('Título', { exact: true })).toHaveValue(title);
    const content = fixed ? '' : await page.getByLabel('Contenido', { exact: true }).inputValue();
    if (!fixed) expect(content).toContain(expected);
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    if (editorType === 'pausas_activas') {
      await page.getByLabel('Quién coordina', { exact: true }).fill('Persona sintética');
      await page.getByLabel('Aviso de los encuentros', { exact: true }).fill('PRÓXIMOS ENCUENTROS DE PRUEBA');
    }
    const preview = page.getByRole('complementary', { name: 'Vista previa de la noticia' });
    await expect(preview.locator(fixed ? '.news-fixed-artwork' : '.news-additional-reference')).toBeVisible();
    await expect(preview.getByRole('button', { name: 'Descargar PDF', exact: true })).toBeEnabled();
    await preview.screenshot({ path: `test-results/news-added-${key}-editor.png`, animations: 'disabled' });
    const downloading = page.waitForEvent('download');
    await preview.getByRole('button', { name: 'Descargar PDF', exact: true }).click();
    const download = await downloading;
    const path = `test-results/news-added-${key}.pdf`;
    await download.saveAs(path);
    const bytes = await readFile(path);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(fixed ? 1000 : 15000);
    expect(bytes.toString('latin1')).toMatch(/\/Count 1\b/);
    await preview.getByRole('button', { name: 'En Inicio', exact: true }).click();
    await expect(preview.locator('.news-banner')).toBeVisible();
    await preview.screenshot({ path: `test-results/news-added-${key}-inicio.png`, animations: 'disabled' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const saving = page.waitForResponse(response => response.url().endsWith('/api/v1/news') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Publicar ahora', exact: true }).click();
    const response = await saving;
    expect(response.status()).toBe(201);
    const item = await response.json() as { id: number; content: string; design: { template: string; data: { occasion?: string; instructor?: string } } };
    if (fixed) expect(item.content.replace(/\r\n/g, '\n')).toContain(expected);
    else expect(item.content.replace(/\r\n/g, '\n')).toBe(content);
    expect(item.design.template).toBe(editorType === 'dias_patrios' ? 'efemeride' : editorType);
    if (occasion !== 'general') expect(item.design.data.occasion).toBe(occasion);
    if (editorType === 'pausas_activas') expect(item.design.data.instructor).toBe('Persona sintética');
    await page.reload();
    const card = page.locator(`[data-notification-record="${String(item.id)}"]`);
    await expect(card.locator(fixed ? '.news-fixed-artwork' : '.news-additional-reference')).toBeVisible();
    await card.getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(page.getByLabel('Tipo de noticia', { exact: true })).toHaveValue(editorType);
    if (fixed) await expect(page.getByLabel('Contenido', { exact: true })).toHaveCount(0);
    else await expect(page.getByLabel('Contenido', { exact: true })).toHaveValue(content);
    if (editorType === 'pausas_activas') {
      await expect(page.getByLabel('Quién coordina', { exact: true })).toHaveValue('Persona sintética');
      await expect(page.getByLabel('Aviso de los encuentros', { exact: true })).toHaveValue('PRÓXIMOS ENCUENTROS DE PRUEBA');
    }
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  }
  expect(errors).toEqual([]);
});
