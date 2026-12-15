import { expect, test } from "@playwright/test";

test("los filtros son exclusivos de Gerencia y el alcance nominal incluye Oeste y Oelsas", async ({ page }) => {
  for (const username of ['synthetic-hr','synthetic-admin']) {
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill(username);
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByLabel('Filtrar por empresas')).toHaveCount(0);
    await page.goto('/empleados');
    await expect(page.getByLabel('Filtrar por empresas')).toHaveCount(0);
    await expect(page.getByLabel('Filtrar por plazas')).toHaveCount(0);
    expect((await page.request.get('/api/v1/company-scope')).status()).toBe(403);
    await page.getByRole('button',{name:'Cerrar sesión',exact:true}).click();
    await expect(page).toHaveURL(/\/login$/);
  }
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic-west-only');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  const companies = page.getByLabel('Filtrar por empresas');
  await expect(companies).toContainText('Todas las empresas');
  await companies.click();
  await expect(page.getByRole('checkbox',{name:'Oeste',exact:true})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:'Oelsas',exact:true})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:'Consultora Officient',exact:true})).toHaveCount(0);
  await page.getByLabel('Filtrar por plazas').click();
  await expect(page.getByRole('checkbox',{name:'Mendoza',exact:true})).toBeVisible();
  await expect(page.getByRole('checkbox',{name:'Salta',exact:true})).toBeVisible();
  await page.goto('/empleados');
  await expect(page.getByRole('link',{name:'Persona Sintética',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Otra Persona Sintética',exact:true})).toBeVisible();
  const baseline = await (await page.request.get('/api/v1/employees')).json() as {total:number};
  const forged = await page.request.get('/api/v1/employees?company=oelsa');
  expect(forged.status()).toBe(200);
  expect((await forged.json() as {total:number}).total).toBe(1);
  const cleared = await (await page.request.get('/api/v1/employees?company=')).json() as {total:number;items:{company:string}[]};
  expect(cleared.total).toBe(baseline.total);
  expect(cleared.items.every(item => ['Oeste','Oelsas'].includes(item.company))).toBe(true);
});
