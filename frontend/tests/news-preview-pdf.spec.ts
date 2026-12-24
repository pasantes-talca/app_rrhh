import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

for (const mobile of [false, true]) {
  for (const dark of [false, true]) {
    test(`dos vistas previas y PDF ${mobile ? 'celular' : 'escritorio'} ${dark ? 'oscuro' : 'claro'}`, async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize({ width: mobile ? 390 : 1440, height: 960 });
      await page.goto('/login');
      await page.evaluate(value => { localStorage.setItem('talca-theme', value ? 'dark' : 'light'); }, dark);
      await page.getByLabel('Usuario', { exact: true }).fill('synthetic-hr');
      await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
      await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
      await expect(page).toHaveURL(/\/$/);
      await page.goto('/noticias');
      await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
      const errors: string[] = [];
      const saves: string[] = [];
      page.on('pageerror', error => { errors.push(error.message); });
      page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/api/v1/news')) saves.push(request.url()); });
      await page.getByLabel('Título', { exact: true }).fill('Bienvenida PDF de prueba');
      await page.getByLabel('Contenido', { exact: true }).fill('Nos alegra dar la bienvenida a nuestro nuevo compañero.');
      await page.getByLabel('Nombre de la persona', { exact: true }).fill('Persona de prueba');
      await page.getByLabel('Puesto o cargo', { exact: true }).fill('Ayudante de reparto');
      await page.getByLabel('Agregar o reemplazar imagen', { exact: true }).setInputFiles(fileURLToPath(new URL('../public/logo-talca.png', import.meta.url)));
      if (mobile) await page.getByRole('button', { name: 'Ver vista previa', exact: true }).click();
      const preview = page.getByRole('complementary', { name: 'Vista previa de la noticia' });
      await preview.getByRole('button', { name: 'En Inicio', exact: true }).click();
      await expect(preview.locator('.news-banner--bienvenida')).toBeVisible();
      await expect(preview.locator('.news-banner-photo')).toHaveJSProperty('naturalWidth', 297);
      await expect(preview.getByRole('link')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const banner = preview.locator('.news-banner');
      if (!mobile) {
        const visual = await banner.locator('.news-banner-visual').boundingBox();
        const copy = await banner.locator('.news-banner-copy').boundingBox();
        if (!visual || !copy) throw new Error('Falta el diseño horizontal');
        expect(visual.x + visual.width).toBeLessThanOrEqual(copy.x + 1);
      }
      await preview.screenshot({ path: `test-results/news-home-preview-${mobile ? 'mobile' : 'desktop'}-${dark ? 'dark' : 'light'}.png`, animations: 'disabled' });
      await preview.getByRole('button', { name: 'Noticia completa', exact: true }).click();
      const downloading = page.waitForEvent('download');
      await preview.getByRole('button', { name: 'Descargar PDF', exact: true }).click();
      const download = await downloading;
      expect(download.suggestedFilename()).toBe('talca-Bienvenida-PDF-de-prueba.pdf');
      const target = `test-results/news-export-${mobile ? 'mobile' : 'desktop'}-${dark ? 'dark' : 'light'}.pdf`;
      await download.saveAs(target);
      const bytes = await readFile(target);
      expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
      expect(bytes.byteLength).toBeGreaterThan(15000);
      await expect(preview.getByRole('button', { name: 'Descargar PDF', exact: true })).toBeEnabled();
      expect(saves).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
}
