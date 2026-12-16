import { expect, test } from '@playwright/test';

test('Gerencia no operaria no recibe el módulo ni puede solicitar por API',async({page})=>{
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic-manager');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#appSidebar nav').getByRole('link',{name:/Mis horas extra|^Horas extra$/})).toHaveCount(0);
  await page.goto('/horas-extra');
  await expect(page.getByText(/disponible únicamente para los operarios/)).toBeVisible();
  await expect(page.getByRole('button',{name:'Cargar horas',exact:true})).toHaveCount(0);
  await expect(page.getByRole('table')).toHaveCount(0);
  const session=await (await page.request.get('/api/v1/auth/me')).json() as {can_request_overtime:boolean};
  expect(session.can_request_overtime).toBe(false);
  expect((await page.request.get('/api/v1/overtime')).status()).toBe(403);
  const csrf=await (await page.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
  const response=await page.request.post('/api/v1/overtime',{
    headers:{'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'},
    data:{date:'2026-12-01',hours:1,employee_id:1},
  });
  expect(response.status()).toBe(403);
});
