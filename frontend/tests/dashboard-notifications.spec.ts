import { expect, test } from '@playwright/test';

for (const width of [1280, 390]) {
  test(`Inicio sin widget de notificaciones conserva la campana y el historial en ${String(width)}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let notices = [
      { id: 9001, title: 'Vacaciones aprobadas', message: 'Tu solicitud fue aprobada.', kind: 'vacaciones', read: false, created_at: '2026-12-30T12:00:00Z', target_url: '/vacaciones?vista=personal', target_label: 'Ver vacaciones' },
      { id: 9002, title: 'Aviso de Recursos Humanos', message: 'Información para tu cuenta.', kind: 'aviso', read: true, created_at: '2026-12-29T12:00:00Z', target_url: null, target_label: null },
    ];
    await page.route('**/api/v1/notifications?view=bell', route => route.fulfill({ json: notices }));
    await page.route('**/api/v1/notifications/9001/read', route => {
      notices = notices.map(item => ({ ...item, read: true }));
      return route.fulfill({ status: 204 });
    });
    await page.goto('/login');
    await page.getByLabel('Usuario', { exact: true }).fill('synthetic');
    await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
    await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('region', { name: 'Notificaciones', exact: true })).toHaveCount(0);
    await expect(page.locator('.dashboard-notifications')).toHaveCount(0);
    expect(await page.locator('.dashboard-news-card').evaluate(element => element.nextElementSibling?.classList.contains('dashboard-tools-grid'))).toBe(true);
    await expect(page.getByRole('button', { name: 'Notificaciones: 1 sin leer', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Notificaciones: 1 sin leer', exact: true }).click();
    const bell = page.getByRole('region', { name: 'Notificaciones recientes', exact: true });
    await expect(bell.getByRole('article')).toHaveCount(2);
    await bell.getByRole('button', { name: 'Marcar como leída: Vacaciones aprobadas', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Notificaciones: 0 sin leer', exact: true })).toBeVisible();
    await expect(bell.getByRole('article', { name: 'Vacaciones aprobadas' })).toContainText('Leída');
    await expect(bell.getByRole('article')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await bell.getByRole('link', { name: /Ver historial completo/ }).click();
    await expect(page).toHaveURL(/\/notificaciones$/);
    await expect(page.getByRole('heading', { name: 'Historial de notificaciones', exact: true })).toBeVisible();
  });
}
