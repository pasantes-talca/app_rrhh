import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function editor(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill('synthetic-hr');
  await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/noticias');
  await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
}

test('los once tipos seleccionan automáticamente el JPG completo en ambas vistas y el PDF conserva los bytes', async ({ page }) => {
  test.setTimeout(90000);
  await editor(page);
  const preview = page.getByRole('complementary', { name: 'Vista previa de la noticia' });
  const occasions = ['trabajador', 'revolucion_mayo', 'ninez', 'madre', 'navidad', 'patria', 'aguas_gaseosas', 'padre', 'san_martin', 'bandera', 'mujer'];
  for (const occasion of occasions) {
    const patriotic = ['patria', 'san_martin', 'bandera', 'revolucion_mayo'].includes(occasion);
    await page.getByLabel('Tipo de noticia', { exact: true }).selectOption(patriotic ? 'dias_patrios' : 'efemeride');
    await page.getByLabel(patriotic ? 'Día patrio' : 'Diseño de la pieza', { exact: true }).selectOption(occasion);
    await expect(page.getByRole('button', { name: 'Publicar ahora', exact: true })).toBeEnabled();
    await expect(page.getByLabel('Título', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Contenido', { exact: true })).toHaveCount(0);
    await expect(page.locator('input[type=file]')).toHaveCount(0);
    const image = preview.locator('.news-fixed-artwork img');
    await expect(image).toHaveAttribute('src', `/api/v1/news/artworks/${occasion}`);
    await expect(preview.locator('.news-poster-art, .news-poster-brand')).toHaveCount(0);
    await preview.getByRole('button', { name: 'En Inicio', exact: true }).click();
    const homeImage = preview.locator('.news-banner-fixed .news-original-image');
    await expect(homeImage).toHaveAttribute('src', `/api/v1/news/artworks/${occasion}`);
    expect(await homeImage.evaluate(node => getComputedStyle(node).objectFit)).toBe('contain');
    await expect(preview.locator('.news-banner-logo, .news-poster-art')).toHaveCount(0);
    await preview.getByRole('button', { name: 'Noticia completa', exact: true }).click();
  }
  const original = await page.request.get('/api/v1/news/artworks/mujer');
  const jpeg = await original.body();
  const downloading = page.waitForEvent('download');
  await preview.getByRole('button', { name: 'Descargar PDF', exact: true }).click();
  const download = await downloading;
  const target = 'test-results/news-original-bytes.pdf';
  await download.saveAs(target);
  const pdf = await readFile(target);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.includes(jpeg)).toBe(true);
  expect(pdf.toString('latin1')).toMatch(/\/Count 1\b/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Ver vista previa', exact: true }).click();
  await expect(preview.locator('.news-fixed-artwork img')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await preview.screenshot({ path: 'test-results/news-fixed-mobile.png', animations: 'disabled' });
});

test('un original ausente bloquea publicación y PDF sin sustituirlo por HTML', async ({ page }) => {
  await page.route('**/api/v1/news/artworks/navidad', route => route.fulfill({ status: 404, contentType: 'application/json', body: '{"detail":"Falta el original"}' }));
  await editor(page);
  await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('efemeride');
  await page.getByLabel('Diseño de la pieza', { exact: true }).selectOption('navidad');
  await expect(page.getByText(/Falta incorporar el JPG original/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publicar ahora', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Descargar PDF', exact: true })).toBeDisabled();
  await expect(page.locator('.news-fixed-artwork img, .news-reference-poster, .news-additional-reference')).toHaveCount(0);
  await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('comunicado');
  await expect(page.getByLabel('Contenido', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publicar ahora', exact: true })).toBeEnabled();
});
