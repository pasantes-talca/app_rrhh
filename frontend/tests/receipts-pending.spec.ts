import { expect, test } from "@playwright/test";

test("recibos sigue visible y anuncia su lanzamiento para todos los roles", async ({ page }) => {
  const operations: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/v1/documents/receipts')) operations.push(request.url());
  });
  for (const user of ['synthetic','synthetic-hr','synthetic-admin','synthetic-manager']) {
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill(user);
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('link',{name: /^(Mis recibos|Recibos de sueldo)$/}).click();
    await expect(page).toHaveURL(/\/recibos$/);
    await expect(page.getByRole('heading',{name:'Recibos de sueldo'})).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Pendiente');
    await expect(page.getByRole('heading',{name:'Próximamente su lanzamiento'})).toBeVisible();
    await expect(page.locator('main').getByRole('button')).toHaveCount(0);
    await expect(page.getByLabel('Filtrar por empresas')).toHaveCount(0);
    await page.getByRole('button',{name:'Cerrar sesión',exact:true}).click();
    await expect(page).toHaveURL(/\/login$/);
  }
  expect(operations).toEqual([]);
});

test("el aviso de recibos conserva el diseño móvil y oscuro", async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/recibos');
  await page.getByRole('button',{name:'Activar modo oscuro',exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('.sidebar')).toBeHidden();
  await expect(page.locator('.original-portal')).toHaveAttribute('data-theme','dark');
  await expect(page.getByRole('heading',{name:'Próximamente su lanzamiento'})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.screenshot({path:'test-results/receipts-pending-mobile-dark.png',fullPage:true,animations:'disabled'});
});
