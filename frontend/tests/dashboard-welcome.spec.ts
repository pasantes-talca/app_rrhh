import { expect, test } from '@playwright/test';

for (const width of [1440, 390]) {
  for (const dark of [false, true]) {
    test(`encabezado Talca con saludo y fecha en ${String(width)}px ${dark ? 'oscuro' : 'claro'}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto('/login');
      await page.evaluate(value => { localStorage.setItem('talca-theme', value ? 'dark' : 'light'); }, dark);
      await page.getByLabel('Usuario', { exact: true }).fill(width === 390 ? 'synthetic' : 'synthetic-manager');
      await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
      await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
      await expect(page).toHaveURL(/\/$/);
      const welcome = page.locator('.dashboard-welcome-talca');
      await expect(welcome.getByText('INICIO', { exact: true })).toBeVisible();
      await expect(welcome.getByText('MI ESPACIO', { exact: true })).toBeVisible();
      await expect(welcome.getByRole('heading', { name: /^Buen día,/ })).toBeVisible();
      const logo = welcome.getByRole('img', { name: 'Talca Capital Humano', exact: true });
      await expect(logo).toBeVisible();
      await expect(logo).toHaveCSS('width', width === 390 ? '190px' : '250px');
      await expect(logo).toHaveAttribute('src', '/logo-talca-capital-humano-ondas.png');
      await expect.poll(() => logo.evaluate(image => image instanceof HTMLImageElement ? image.naturalWidth : 0)).toBeGreaterThan(0);
      await expect(page.locator('.dashboard-news-card-header')).toHaveCSS('background-image', 'none');
      await expect(page.locator('.dashboard-news-card-header')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      const date = await page.evaluate(() => new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' }));
      await expect(welcome.locator('p')).toHaveText(date);
      await expect(welcome.getByRole('link')).toHaveCount(0);
      await expect(page.locator('.original-portal')).toHaveAttribute('data-theme', dark ? 'dark' : 'light');
      await expect(welcome.getByRole('heading')).toHaveCSS('color', 'rgb(255, 255, 255)');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await welcome.screenshot({ path: `test-results/dashboard-welcome-${String(width)}-${dark ? 'dark' : 'light'}.png` });
    });
  }
}
