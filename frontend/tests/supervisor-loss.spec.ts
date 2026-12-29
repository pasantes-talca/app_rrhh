import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('inactivar un supervisor bloquea su acceso y notifica a la persona y a RRHH con destino a reasignación', async ({ page, browser }) => {
  test.setTimeout(60000);
  const managerContext = await browser.newContext();
  const personalContext = await browser.newContext();
  try {
    const manager = await managerContext.newPage(), personal = await personalContext.newPage();
    await login(manager, 'synthetic-manager');
    await login(personal, 'synthetic');
    await login(page, 'synthetic-hr');
    await page.goto('/nomina');
    await page.getByRole('link', { name: 'Ver ficha de Otra Persona Sintética', exact: true }).click();
    const panel = page.getByRole('dialog', { name: 'Otra Persona Sintética', exact: true });
    await panel.getByRole('button', { name: 'Estado laboral', exact: true }).click();
    await panel.getByLabel('Nuevo estado', { exact: true }).selectOption('Inactivo');
    await panel.getByLabel('Fecha de egreso', { exact: true }).fill('2026-12-28');
    await Promise.all([page.waitForEvent('dialog').then(dialog => dialog.accept()), panel.getByRole('button', { name: 'Desactivar empleado', exact: true }).click()]);
    await expect(panel.getByText('Estado y fecha de egreso guardados correctamente.', { exact: true })).toBeVisible();
    // La cookie anterior y un nuevo login quedan bloqueados, no solo la pantalla.
    const blocked = await manager.request.get('/api/v1/dashboard');
    expect(blocked.status()).toBe(403);
    expect(await blocked.json()).toMatchObject({ detail: 'employee_inactive' });
    await manager.goto('/login');
    await manager.getByLabel('Usuario', { exact: true }).fill('synthetic-manager');
    await manager.getByLabel('Contraseña', { exact: true }).fill('Synthetic!2026');
    const loginResponse = manager.waitForResponse(response => response.url().endsWith('/api/v1/auth/login') && response.request().method() === 'POST');
    await manager.getByRole('button', { name: 'Ingresar', exact: true }).click();
    expect((await loginResponse).status()).toBe(403);
    const personalNotices = await personal.request.get('/api/v1/notifications?view=bell');
    const own = await personalNotices.json() as { kind: string; message: string; target_url: string }[];
    const warning = own.find(item => item.kind === 'sin_supervisor');
    expect(warning?.message).toContain('no tenés un supervisor disponible');
    expect(warning?.target_url).toBe('/perfil');
    const hrNotices = await (await page.request.get('/api/v1/notifications?view=bell')).json() as { kind: string; message: string; target_url: string }[];
    const hrWarning = hrNotices.find(item => item.kind === 'sin_supervisor_rrhh');
    expect(hrWarning?.message).toContain('Persona Sintética');
    expect(hrWarning?.target_url).toContain('employee_view=supervisor');
    if (!hrWarning) throw new Error('Falta el aviso a RRHH');
    await panel.getByRole('button', { name: 'Cerrar ficha', exact: true }).click();
    await page.goto(hrWarning.target_url);
    await expect(page.getByRole('dialog', { name: 'Persona Sintética', exact: true }).getByText('El supervisor asignado no está disponible:', { exact: false })).toBeVisible();
    // Registrar el reingreso en la misma ficha, sin revivir sesiones cerradas.
    const csrf = await (await page.request.get('/api/v1/auth/csrf')).json() as { csrf_token: string };
    const reentry = await page.request.patch('/api/v1/employees/2/employment-status', { data: { estado: 'Activo', fecha_reingreso: '2026-12-29' }, headers: { 'X-CSRF-Token': csrf.csrf_token, Origin: 'http://localhost:4173' } });
    expect(reentry.status()).toBe(200);
    expect(await reentry.json()).toMatchObject({ estado: 'Activo', fecha_reingreso: '2026-12-29', fecha_egreso: null });
  } finally {
    await managerContext.close();
    await personalContext.close();
  }
});
