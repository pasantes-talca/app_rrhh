import { expect, test } from '@playwright/test';

for (const mobile of [false, true]) {
  for (const dark of [false, true]) {
    test(`Valores: textos y navegación ${mobile ? 'celular' : 'escritorio'} ${dark ? 'oscuro' : 'claro'}`, async ({ page }) => {
      await page.setViewportSize({ width: mobile ? 390 : 1440, height: 960 });
      const errors: string[] = [];
      page.on('pageerror', error => { errors.push(error.message); });
      await page.goto('/login');
      await page.evaluate(value => { localStorage.setItem('talca-theme', value ? 'dark' : 'light'); }, dark);
      await page.getByLabel('Usuario', { exact: true }).fill(mobile ? 'synthetic' : 'synthetic-hr');
      await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
      await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
      await expect(page).toHaveURL(/\/$/);
      if (mobile) await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
      await page.getByRole('link', { name: 'Valores', exact: true }).click();
      await expect(page).toHaveURL(/\/valores$/);
      await expect(page.getByRole('heading', { name: 'Valores', level: 1 })).toBeVisible();
      await expect(page.getByRole('article')).toHaveCount(5);
      await expect(page.locator('.original-portal')).toHaveAttribute('data-theme', dark ? 'dark' : 'light');
      for (const title of ['Respeto por nuestra historia', 'Cuidado de los recursos', 'Transparencia', 'Orientación a las personas', 'Flexibilidad']) {
        await expect(page.getByRole('article', { name: title, exact: true })).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `test-results/values-${mobile ? 'mobile' : 'desktop'}-${dark ? 'dark' : 'light'}.png`, fullPage: true, animations: 'disabled' });
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Valores', level: 1 })).toBeVisible();
      if (mobile) {
        await page.setViewportSize({ width: 320, height: 800 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      expect(errors).toEqual([]);
    });
  }
}

test('Valores requiere iniciar sesión, no un rol especial', async ({ page }) => {
  await page.goto('/valores');
  await expect(page).toHaveURL(/\/login$/);
});
