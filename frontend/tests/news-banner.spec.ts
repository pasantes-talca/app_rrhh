import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const base = { id: 650, title: 'Una noticia para nuestro equipo', content: 'Compartimos esta novedad con las personas que forman parte de Talca.', has_image: false, visible_to_all: true, is_important_date: false, important_date: null, company_id: null, sector_id: null, published_at: '2026-12-24T12:00:00Z' };
const designs = [
  { template: 'bienvenida', data: { palette: 'azul', person_name: 'Persona de prueba', position: 'Ayudante de reparto' } },
  { template: 'nacimiento', data: { palette: 'rosa', person_name: 'Nombre sintético', collaborator: 'Colaborador de prueba', event_date: '2026-12-24' } },
  { template: 'cumpleanos', data: { palette: 'azul', month: 12, people: [{ day: 4, name: 'Persona Uno' }, { day: 5, name: 'Persona Dos' }, { day: 10, name: 'Persona Tres' }, { day: 11, name: 'Persona Cuatro' }] } },
  { template: 'jubilacion', data: { palette: 'azul', person_name: 'Persona de prueba' } },
  { template: 'aniversario', data: { palette: 'azul', years: 21 } },
  { template: 'evento', data: { palette: 'azul', event_date: '2027-01-10', time_from: '18:00', time_until: '20:00', place: 'Nuestra planta', rescheduled: true } },
  { template: 'efemeride', data: { palette: 'celeste', occasion: 'patria' } },
  { template: 'efemeride', data: { palette: 'azul', occasion: 'madre' } },
  { template: 'efemeride', data: { palette: 'azul', occasion: 'navidad' } },
  { template: 'valor', data: { palette: 'verde', occasion: 'recursos' } },
  { template: 'afiche', data: { palette: 'azul' } },
  { template: 'comunicado', data: { palette: 'azul' } },
];

for (const mobile of [false, true]) {
  for (const dark of [false, true]) {
    test(`Inicio adapta los formatos ${mobile ? 'celular' : 'horizontal'} ${dark ? 'oscuro' : 'claro'}`, async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize({ width: mobile ? 390 : 1440, height: 1000 });
      let fixture = { ...base, design: designs[0] };
      await page.route('**/api/v1/news/featured', route => route.fulfill({ json: [fixture] }));
      await page.route('**/api/v1/news/650/image', route => route.fulfill({ path: fileURLToPath(new URL('../public/logo-talca.png', import.meta.url)) }));
      const errors: string[] = [];
      page.on('pageerror', error => { errors.push(error.message); });
      await page.goto('/login');
      await page.evaluate(value => { localStorage.setItem('talca-theme', value ? 'dark' : 'light'); }, dark);
      await page.getByLabel('Usuario', { exact: true }).fill('synthetic');
      await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
      await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
      await expect(page).toHaveURL(/\/$/);
      for (const design of designs) {
        fixture = { ...base, design, has_image: ['bienvenida', 'afiche'].includes(design.template) };
        await page.reload();
        const banner = page.getByRole('link', { name: `Leer noticia: ${base.title}`, exact: true });
        await expect(banner).toHaveClass(new RegExp(`news-banner--${design.template}`));
        await expect(banner.getByRole('heading', { level: 3, name: base.title, exact: true })).toBeVisible();
        await expect(page.locator('.original-portal')).toHaveAttribute('data-theme', dark ? 'dark' : 'light');
        const visual = await banner.locator('.news-banner-visual').boundingBox();
        const copy = await banner.locator('.news-banner-copy').boundingBox();
        if (!visual || !copy) throw new Error('Falta el contenido del banner');
        if (!mobile) {
          expect(visual.x + visual.width).toBeLessThanOrEqual(copy.x + 1);
          expect((await banner.boundingBox())?.height).toBeLessThan(470);
        }
        else expect(visual.y + visual.height).toBeLessThanOrEqual(copy.y + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (['bienvenida', 'evento', 'valor', 'afiche'].includes(design.template)) {
          await banner.screenshot({ path: `test-results/news-banner-${design.template}-${mobile ? 'mobile' : 'desktop'}-${dark ? 'dark' : 'light'}.png`, animations: 'disabled' });
        }
        if (design.template === 'cumpleanos') await expect(banner.getByText('Y 1 persona más · Ver lista completa', { exact: true })).toBeVisible();
        if (design.template === 'afiche') await expect(banner.locator('.news-banner-photo')).toHaveCSS('object-fit', 'contain');
      }
      if (mobile) {
        await page.setViewportSize({ width: 320, height: 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await page.route('**/api/v1/news?*', route => route.fulfill({ json: [fixture] }));
      await page.route('**/api/v1/news', route => route.fulfill({ json: [fixture] }));
      await page.getByRole('link', { name: `Leer noticia: ${base.title}`, exact: true }).click();
      await expect(page).toHaveURL(/\/noticias\?referencia=650$/);
      await expect(page.getByRole('heading', { level: 2, name: base.title, exact: true })).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
}
