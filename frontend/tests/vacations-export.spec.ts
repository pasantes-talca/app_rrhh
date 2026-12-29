import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

for (const username of ['synthetic-hr', 'synthetic-manager']) test(`${username}: descarga Excel con el empleado y año seleccionados`, async ({page}) => {
  await page.setViewportSize({width: username === 'synthetic-hr' ? 390 : 1440, height: 900});
  await page.goto('/login');
  await page.getByLabel('Usuario', {exact: true}).fill(username);
  await page.getByLabel('Contraseña', {exact: true}).fill('Synthetic!2026');
  await page.getByRole('button', {name: 'Ingresar', exact: true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/vacaciones');
  await expect(page.getByRole('heading', {name: 'Mis vacaciones', exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Descargar Excel'})).toHaveCount(0);
  await page.goto('/vacaciones?vista=gestion&year=2027&month=1');
  const employee = page.getByLabel(/^Consultar saldo de un empleado/);
  await employee.selectOption({label: 'Persona Sintética · SYNTHETIC-1'});
  const id = await employee.inputValue();
  await expect(page.getByRole('region', {name: 'Saldo de vacaciones'})).toBeVisible();
  const responsePromise = page.waitForResponse(response => response.url().includes('/api/v1/vacations/export?'));
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Descargar Excel'}).click();
  const [response, download] = await Promise.all([responsePromise, downloadPromise]);
  expect(response.status()).toBe(200);
  expect(new URL(response.url()).searchParams.get('year')).toBe('2027');
  expect(new URL(response.url()).searchParams.get('employee_id')).toBe(id);
  expect(response.headers()['cache-control']).toBe('private, no-store');
  expect(download.suggestedFilename()).toBe('vacaciones-2027.xlsx');
  expect(await download.failure()).toBeNull();
  const path = await download.path();
  if (!path) throw new Error('No se generó el archivo Excel.');
  const file = await readFile(path);
  expect(file.subarray(0, 2).toString()).toBe('PK');
  expect(file.includes(Buffer.from('xl/worksheets/sheet1.xml'))).toBe(true);
  expect(file.includes(Buffer.from('xl/worksheets/sheet2.xml'))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  await page.screenshot({path: `test-results/vacaciones-excel-${username}.png`, fullPage: true, animations: 'disabled'});
});

test('empleado no ve la opción ni puede descargar directamente', async ({page}) => {
  await page.goto('/login');
  await page.getByLabel('Usuario', {exact: true}).fill('synthetic');
  await page.getByLabel('Contraseña', {exact: true}).fill('Synthetic!2026');
  await page.getByRole('button', {name: 'Ingresar', exact: true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/vacaciones?vista=gestion');
  await expect(page.getByRole('heading', {name: 'Mis vacaciones', exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Descargar Excel'})).toHaveCount(0);
  expect((await page.request.get('/api/v1/vacations/export?year=2027')).status()).toBe(403);
});
