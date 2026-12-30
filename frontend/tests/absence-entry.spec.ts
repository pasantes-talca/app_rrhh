import { expect, test } from '@playwright/test';

for(const width of [1280,390])test(`RRHH carga ausentismo directo en ${String(width)}px`,async({page})=>{
  await page.setViewportSize({width,height:1000});
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic-hr');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/ausentismo');
  await page.getByRole('button',{name:'Cargar ausentismo',exact:true}).click();
  const form=page.getByRole('form',{name:'Cargar ausentismo',exact:true});
  await form.getByLabel('Empleado del ausentismo',{exact:true}).selectOption({label:'Persona Sintética · Legajo SYNTHETIC-1'});
  await form.getByLabel('Tipo de ausentismo',{exact:true}).selectOption('5');
  await form.getByLabel('Fecha de inicio',{exact:true}).fill('2026-12-30');
  await form.getByLabel('Cantidad de días',{exact:true}).fill('4');
  await expect(form).toContainText('2/1/2027');
  await form.screenshot({path:`test-results/absence-entry-${String(width)}.png`});
  const response=page.waitForResponse(response=>response.url().endsWith('/api/v1/absence')&&response.request().method()==='POST');
  await form.getByRole('button',{name:'Guardar ausentismo',exact:true}).click();
  expect((await response).status()).toBe(201);
  await expect(page.getByRole('status').filter({hasText:'Ausentismo guardado correctamente.'})).toBeVisible();
  const row=page.getByRole('row').filter({hasText:'Persona Sintética'}).filter({hasText:'FALTA SIN AVISO'}).first();
  await expect(row).toContainText('2027-01-02');
  await expect(row).toContainText('4');
  await page.reload();
  await expect(row).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
});

test('Gerencia consulta pero no puede cargar ausentismos',async({page})=>{
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic-manager');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/ausentismo');
  await expect(page.getByRole('heading',{name:'Ausentismo',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Cargar ausentismo',exact:true})).toHaveCount(0);
  expect((await page.request.post('/api/v1/absence',{data:{}})).status()).toBe(403);
});
