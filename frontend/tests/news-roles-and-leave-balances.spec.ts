import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Usuario', {exact:true}).fill(username);
  await page.getByLabel('Contraseña', {exact:true}).fill('Synthetic!2026');
  await page.getByRole('button', {name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test('RRHH, Gerencia y Administrador publican noticias; fechas permanece en Inicio',async({browser})=>{
  test.setTimeout(90000);
  for(const username of ['synthetic-hr','synthetic-manager','synthetic-admin']) {
    const context=await browser.newContext();
    const page=await context.newPage();
    try {
      await login(page,username);
      await expect(page.locator('#appSidebar nav').getByRole('link',{name:'Fechas importantes',exact:true})).toHaveCount(0);
      await page.goto('/fechas-importantes');
      await expect(page).toHaveURL(/\/#calendario$/);
      await expect(page.getByRole('heading',{name:'Calendario',exact:true})).toBeVisible();
      await page.goto('/noticias');
      await page.getByRole('button',{name:'Publicar noticia',exact:true}).click();
      const title='Noticia de prueba '+username;
      await page.getByLabel('Título', {exact:true}).fill(title);
      await page.getByLabel('Contenido', {exact:true}).fill('Contenido sintético de comprobación');
      const publication=page.waitForResponse(response=>response.url().endsWith('/api/v1/news')&&response.request().method()==='POST');
      await page.getByRole('button',{name:'Publicar',exact:true}).click();
      const response=await publication;
      expect(response.status()).toBe(201);
      const item=await response.json() as {id:number};
      await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
      page.once('dialog',dialog=>dialog.accept());
      await page.locator(`[data-notification-record="${String(item.id)}"]`).getByRole('button',{name:'Eliminar',exact:true}).click();
      await expect(page.getByRole('heading',{name:title,exact:true})).toHaveCount(0);
    } finally { await context.close(); }
  }
});

test('empleado consulta descripción, cupo y saldo personal de la licencia',async({page})=>{
  await login(page,'synthetic');
  await page.goto('/licencias');
  await page.getByRole('button',{name:'Solicitar licencia',exact:true}).click();
  await page.getByRole('combobox',{name:'Tipo',exact:true}).selectOption({label:'Licencia sintética'});
  const summary=page.getByRole('region',{name:'Cupo y saldo de la licencia'});
  await expect(summary).toContainText('Descripción sintética del catálogo');
  await expect(summary).toContainText('7 días');
  await expect(summary).toContainText('100 días');
  await page.getByLabel('Desde',{exact:true}).fill('2027-01-10');
  await page.getByLabel('Hasta',{exact:true}).fill('2027-01-17');
  await expect(page.getByRole('alert')).toContainText('máximo permitido por solicitud');
  await expect(page.getByRole('button',{name:'Enviar solicitud',exact:true})).toBeDisabled();
});
