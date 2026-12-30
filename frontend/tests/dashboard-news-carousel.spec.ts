import { expect, test } from '@playwright/test';

const fixtures = Array.from({ length: 6 }, (_, index) => ({
  id: 800 + index, title: `Noticia semanal ${String(index + 1)}`, content: 'Compartimos información importante con todo el equipo de Talca.',
  has_image: false, visible_to_all: true, is_important_date: false, important_date: null, company_id: null, sector_id: null,
  published_at: new Date(Date.now() - index * 86400000).toISOString(),
  design: index === 1 ? { template: 'nacimiento', data: { palette: 'rosa', person_name: 'María', collaborator: 'Persona de prueba', event_date: '2026-12-28' } } : { template: 'comunicado', data: { palette: 'azul' } },
}));

for (const width of [1280, 390]) {
  test(`carrusel semanal vertical, accesible y sin desborde en ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let items = fixtures;
    await page.route('**/api/v1/news/featured', route => route.fulfill({ json: items }));
    await page.goto('/login');
    await page.getByLabel('Usuario', { exact: true }).fill('synthetic-manager');
    await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    const card = page.getByRole('region', { name: 'Novedades', exact: true });
    await expect(card).toHaveClass(/card/);
    await expect(card.locator('.dashboard-news-heading-icon')).toBeVisible();
    await expect(card.getByRole('heading', { name: 'Novedades', exact: true })).toBeVisible();
    await expect(card.getByRole('status')).toHaveText('1 de 6');
    await expect(card.getByRole('button', { name: 'Noticia anterior' })).toBeDisabled();
    await expect(card.getByRole('link', { name: /^Leer noticia:/ })).toHaveCount(1);
    await card.getByRole('button', { name: 'Noticia siguiente' }).click();
    await expect(card.getByRole('status')).toHaveText('2 de 6');
    await expect(card.getByRole('link', { name: 'Leer noticia: Noticia semanal 2' })).toHaveClass(/news-banner--nacimiento/);
    await card.screenshot({ path: `test-results/dashboard-news-carousel-${String(width)}.png` });
    const viewport = card.getByLabel('Deslizar noticias');
    await viewport.focus();
    await page.keyboard.press('End');
    await expect(card.getByRole('status')).toHaveText('6 de 6');
    await expect(card.getByRole('button', { name: 'Noticia siguiente' })).toBeDisabled();
    await page.keyboard.press('Home');
    await expect(card.getByRole('status')).toHaveText('1 de 6');
    await viewport.evaluate(element => {
      const slide = element.children.item(3);
      if (slide instanceof HTMLElement) element.scrollTop = slide.offsetTop;
    });
    await expect(card.getByRole('status')).toHaveText('4 de 6');
    await expect(card.getByRole('link', { name: 'Leer noticia: Noticia semanal 4' })).toHaveAttribute('href', '/noticias?referencia=803');
    expect(await viewport.evaluate(element => element.scrollHeight > element.clientHeight && element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.keyboard.press('ArrowDown');
    await expect(card.getByRole('status')).toHaveText('5 de 6');
    await page.keyboard.press('ArrowUp');
    await expect(card.getByRole('status')).toHaveText('4 de 6');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.getByRole('button', { name: /Activar modo oscuro/i }).click();
    await expect(page.locator('.original-portal')).toHaveAttribute('data-theme', 'dark');
    await card.screenshot({ path: `test-results/dashboard-news-carousel-dark-${String(width)}.png` });
    items = [];
    await page.reload();
    await expect(card.getByText('Sin noticias en los últimos siete días')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Noticia siguiente' })).toHaveCount(0);
  });
}
