import { expect, test } from '@playwright/test';

for (const width of [1280, 390]) {
  for (const management of [true, false]) {
  test(`resumen de ${management ? 'gestión' : 'empleado'} con cuatro tarjetas y acceso a vacaciones en ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/v1/dashboard?*', async route => {
      const response = await route.fetch();
      const data = await response.json() as Record<string, unknown>;
      await route.fulfill({ response, json: { ...data, counts: { active_employees: 253, pending_vacations: 7, pending_licenses: 2, pending_overtime: 19, received_documents: 5, pending_receipts: 3 } } });
    });
    await page.goto('/login');
    await page.getByLabel('Usuario', { exact: true }).fill(management ? 'synthetic-manager' : 'synthetic');
    await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    const stats = page.locator('.dashboard-stats');
    await expect(stats.getByRole('link')).toHaveCount(4);
    await expect.poll(() => page.locator('.dashboard-tools-grid').evaluate(element => {
      const next = element.nextElementSibling;
      return next ? next.getBoundingClientRect().top - element.getBoundingClientRect().bottom : 0;
    })).toBeGreaterThanOrEqual(24);
    await expect(stats.locator('small')).toHaveText(management ? ['Empleados activos', 'Vacaciones pendientes de revisar', 'Licencias pendientes', 'Documentos recibidos'] : ['Documentos disponibles', 'Licencias pendientes', 'Vacaciones pendientes', 'Recibos pendientes']);
    await expect(stats.locator('strong')).toHaveText(management ? ['253', '7', '2', '5'] : ['5', '2', '7', '3']);
    if(!management) await expect(stats.getByRole('link', { name: /Recibos pendientes/ })).toHaveAttribute('href', '/recibos');
    await expect(stats.getByRole('link', { name: /Horas extra/ })).toHaveCount(0);
    await stats.scrollIntoViewIfNeeded();
    await stats.screenshot({ path: `test-results/dashboard-summary-${management ? 'management' : 'employee'}-${String(width)}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await stats.getByRole('link', { name: /Vacaciones pendientes/ }).click();
    await expect(page).toHaveURL(management ? /\/vacaciones\?vista=gestion$/ : /\/vacaciones$/);
    await expect(page.getByRole('heading', { name: management ? 'Gestión de vacaciones' : 'Mis vacaciones', exact: true })).toBeVisible();
  });
  }
}
