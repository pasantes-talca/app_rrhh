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
      await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('jubilacion');
      await page.getByLabel('Título', { exact: true }).fill('Jubilación PDF de prueba');
      await page.getByLabel('Contenido', { exact: true }).fill('Gracias por estos años compartidos. ¡Feliz jubilación!');
      await page.getByLabel('Nombre de la persona', { exact: true }).fill('Persona de prueba');
      await page.getByLabel('Foto para la jubilación (opcional)', { exact: true }).setInputFiles(fileURLToPath(new URL('../public/logo-talca.png', import.meta.url)));
      if (mobile) await page.getByRole('button', { name: 'Ver vista previa', exact: true }).click();
      const preview = page.getByRole('complementary', { name: 'Vista previa de la noticia' });
      await preview.getByRole('button', { name: 'En Inicio', exact: true }).click();
      await expect(preview.locator('.news-banner--jubilacion')).toBeVisible();
      await expect.poll(() => preview.locator('.news-banner-photo').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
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
      expect(download.suggestedFilename()).toBe('talca-Jubilacion-PDF-de-prueba.pdf');
      const target = `test-results/news-export-${mobile ? 'mobile' : 'desktop'}-${dark ? 'dark' : 'light'}.pdf`;
      await download.saveAs(target);
      const bytes = await readFile(target);
      expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
      expect(bytes.byteLength).toBeGreaterThan(15000);
      // Inspect the embedded picture, not only the PDF header: white backgrounds
      // or a missing uploaded image can still produce a syntactically valid PDF.
      const jpegStart = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
      const jpegEnd = bytes.indexOf(Buffer.from([0xff, 0xd9]), jpegStart);
      expect(jpegStart).toBeGreaterThan(0);
      expect(jpegEnd).toBeGreaterThan(jpegStart);
      const colors = await page.evaluate(async encoded => {
        const image = new Image();
        image.src = `data:image/jpeg;base64,${encoded}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 160; canvas.height = 300;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Falta el lienzo de verificación');
        context.drawImage(image, 0, 0, 160, 300);
        const pixels = context.getImageData(0, 0, 160, 300).data;
        let blue = 0, red = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 2] > pixels[i] * 1.6 && pixels[i + 2] > pixels[i + 1] * 1.6) blue++;
          if (pixels[i] > 150 && pixels[i + 1] < 90 && pixels[i + 2] < 90) red++;
        }
        return { blue: blue / 48000, red: red / 48000 };
      }, bytes.subarray(jpegStart, jpegEnd + 2).toString('base64'));
      expect(colors.blue).toBeGreaterThan(.15);
      expect(colors.red).toBeGreaterThan(.05);
      await expect(preview.getByRole('button', { name: 'Descargar PDF', exact: true })).toBeEnabled();
      expect(saves).toEqual([]);
      expect(errors).toEqual([]);
      if (!mobile && !dark) {
        await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('nacimiento');
        await page.getByLabel('Título', { exact: true }).fill('Nacimiento de prueba');
        await page.getByLabel('Contenido', { exact: true }).fill('Felicitaciones por esta nueva alegría.');
        await expect(page.locator('input[type=file]')).toHaveCount(0);
        await expect(preview.locator('.news-poster-photo, .news-photo-placeholder')).toHaveCount(0);
        await page.getByLabel('Nombre del bebé', { exact: true }).fill('Nombre de prueba');
        await page.getByLabel('Nombre del colaborador o colaboradora', { exact: true }).fill('Persona de prueba');
        await page.getByLabel('Fecha de nacimiento', { exact: true }).fill('2026-12-28');
        await expect(preview.locator('.news-baby-name')).toHaveText('Nombre de prueba');
        await preview.screenshot({ path: 'test-results/news-birth-without-photo.png', animations: 'disabled' });
        const birthSaving = page.waitForResponse(response => response.url().endsWith('/api/v1/news') && response.request().method() === 'POST');
        await page.getByRole('button', { name: 'Publicar ahora', exact: true }).click();
        const birthResponse = await birthSaving;
        expect(birthResponse.status()).toBe(201);
        expect(await birthResponse.json()).toMatchObject({ has_image: false, design: { template: 'nacimiento' } });
        await page.getByRole('button', { name: 'Publicar noticia', exact: true }).click();
        saves.length = 0;
        await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('efemeride');
        await page.getByLabel('Diseño de la pieza', { exact: true }).selectOption('navidad');
        await expect(page.getByLabel('Título', { exact: true })).toHaveCount(0);
        await expect(page.getByLabel('Contenido', { exact: true })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Quitar imagen elegida', exact: true })).toHaveCount(0);
        await expect(preview.locator('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/navidad');
        await expect(preview.getByRole('button', { name: 'Descargar PDF', exact: true })).toBeEnabled();
        const christmasDownload = page.waitForEvent('download');
        await preview.getByRole('button', { name: 'Descargar PDF', exact: true }).click();
        await (await christmasDownload).saveAs('test-results/news-export-navidad.pdf');
        await preview.screenshot({ path: 'test-results/news-preview-navidad.png', animations: 'disabled' });
        await preview.getByRole('button', { name: 'En Inicio', exact: true }).click();
        await expect(preview.locator('.news-banner-occasion--navidad')).toBeVisible();
        await preview.screenshot({ path: 'test-results/news-home-preview-navidad.png', animations: 'disabled' });
        expect(saves).toEqual([]);
        const saving = page.waitForResponse(response => response.url().endsWith('/api/v1/news') && response.request().method() === 'POST');
        await page.getByRole('button', { name: 'Publicar ahora', exact: true }).click();
        const response = await saving;
        expect(response.status()).toBe(201);
        const christmas = await response.json() as { id: number };
        expect(christmas).toMatchObject({ design: { template: 'efemeride', data: { occasion: 'navidad', palette: 'azul', fixed_artwork: true } } });
        await page.reload();
        await expect(page.locator(`[data-notification-record="${String(christmas.id)}"] .news-fixed-artwork`)).toBeVisible();
      }
    });
  }
}
