import {expect,test,type Page} from '@playwright/test';

async function login(page:Page,username:string){
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(username);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test('programa una noticia para personas seleccionadas, edita su vigencia y confirma lectura',async({browser})=>{
  const title=`Comunicación programada de prueba ${String(Date.now())}`;
  const hr=await browser.newContext();
  const employee=await browser.newContext();
  const manager=await browser.newContext();
  try{
    const page=await hr.newPage();
    await login(page,'synthetic-hr');
    await page.goto('/noticias');
    await page.getByRole('button',{name:'Publicar noticia',exact:true}).click();
    await page.getByLabel('Tipo de noticia', { exact: true }).selectOption('comunicado');
    await page.getByLabel('Título',{exact:true}).fill(title);
    await page.getByLabel('Contenido',{exact:true}).fill('Solo la persona elegida puede leer esta comunicación.');
    await page.getByLabel('Solo empleados seleccionados',{exact:true}).check();
    await page.getByLabel('Buscar destinatarios',{exact:true}).fill('Persona Sintética');
    await page.getByRole('checkbox',{name:'Permitir a Persona Sintética',exact:true}).check();
    await page.getByLabel('Pedir que confirmen que leyeron la noticia',{exact:true}).check();
    await page.getByLabel('Programar fecha y hora',{exact:true}).check();
    await expect(page.getByRole('button',{name:'Guardar programación',exact:true})).toBeDisabled();
    await page.getByLabel('Fecha y hora de publicación',{exact:true}).fill('2030-02-10T09:00');
    await page.getByLabel('Definir fecha y hora de finalización',{exact:true}).check();
    await page.getByLabel('Visible hasta',{exact:true}).fill('2030-02-12T18:00');
    await page.screenshot({path:'test-results/news-publication-desktop.png',fullPage:true,animations:'disabled'});
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await page.screenshot({path:'test-results/news-publication-mobile.png',fullPage:true,animations:'disabled'});
    const saving=page.waitForResponse(r=>r.url().endsWith('/api/v1/news')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Guardar programación',exact:true}).click();
    const response=await saving;
    expect(response.status()).toBe(201);
    const item=await response.json() as {id:number;publication_status:string;publish_from:string;included_employee_ids:number[]};
    expect(item.publication_status).toBe('scheduled');
    expect(item.publish_from).toBe('2030-02-10T12:00:00Z');
    expect(item.included_employee_ids).toHaveLength(1);
    await expect(page.getByText(/Programación guardada.*09:00.*No necesitás volver a entrar/)).toBeVisible();
    await page.reload();
    const personal=await employee.newPage();
    await login(personal,'synthetic');
    await personal.goto('/noticias');
    expect((await (await employee.request.get('/api/v1/news')).json() as {id:number}[]).map(row=>row.id)).not.toContain(item.id);
    await expect(personal.getByRole('heading',{name:title,exact:true})).toHaveCount(0);
    await page.setViewportSize({width:1440,height:1000});
    const card=page.locator(`[data-notification-record="${String(item.id)}"]`);
    await card.getByRole('button',{name:'Editar',exact:true}).click();
    await expect(page.getByLabel('Programar fecha y hora',{exact:true})).toBeChecked();
    await expect(page.getByLabel('Fecha y hora de publicación',{exact:true})).toHaveValue('2030-02-10T09:00');
    await expect(page.getByLabel('Visible hasta',{exact:true})).toHaveValue('2030-02-12T18:00');
    await page.getByLabel('Publicar ahora',{exact:true}).check();
    const editing=page.waitForResponse(r=>r.url().endsWith(`/api/v1/news/${String(item.id)}`)&&r.request().method()==='PUT');
    await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
    expect((await editing).status()).toBe(200);
    await personal.reload();
    await expect(personal.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await personal.getByLabel('Declaro que leí la versión actual de esta comunicación.',{exact:true}).check();
    await personal.getByRole('button',{name:'Confirmar lectura',exact:true}).click();
    await expect(personal.getByText(/Confirmaste la lectura de esta versión/)).toBeVisible();
    await page.getByRole('button',{name:'Ver seguimiento de lectura',exact:true}).click();
    await expect(page.getByText(/1 confirmados/)).toBeVisible();
    const excluded=await manager.newPage();
    await login(excluded,'synthetic-manager');
    const visible=await manager.request.get('/api/v1/news');
    expect((await visible.json() as {id:number}[]).map(row=>row.id)).not.toContain(item.id);
  }finally{await hr.close();await employee.close();await manager.close();}
});
