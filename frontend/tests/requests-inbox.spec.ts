import { expect, test, type Page } from '@playwright/test';

async function login(page:Page,username:string) {
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(username);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test('al retirar los paneles de Inicio se conserva el historial y las revisiones en sus módulos',async({browser})=>{
  test.setTimeout(60000);
  const ownContext=await browser.newContext({viewport:{width:390,height:844}});
  const supervisorContext=await browser.newContext();
  const hrContext=await browser.newContext();
  const own=await ownContext.newPage();
  const supervisor=await supervisorContext.newPage();
  const hr=await hrContext.newPage();
  try {
    await login(own,'synthetic');
    const csrf=await (await own.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
    const headers={'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'};
    const types=await (await own.request.get('/api/v1/licenses/types')).json() as Array<{id:number;name:string}>;
    const kind=types.find(item=>item.name==='Licencia sintética');
    if(!kind) throw new Error('Falta tipo sintético');
    const response=await own.request.post('/api/v1/licenses/upload',{data:{type_id:kind.id,date_from:'2027-03-10',date_to:'2027-03-11',days:2},headers});
    expect(response.status()).toBe(201);
    const item=await response.json() as {id:number};
    await own.reload();
    await expect(own.locator('#appSidebar nav').getByRole('link',{name:'Mis solicitudes',exact:true})).toHaveCount(0);
    await expect(own.getByRole('region',{name:'Mis solicitudes',exact:true})).toHaveCount(0);
    await own.goto('/mis-solicitudes');
    const ownRequest=own.getByRole('row').filter({has:own.locator(`a[href="/licencias?referencia=${String(item.id)}"]`)});
    await expect(ownRequest).toBeVisible();
    await expect(own.getByRole('button',{name:'Aprobar',exact:true})).toHaveCount(0);
    expect(await own.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await login(supervisor,'synthetic-manager');
    await expect(supervisor.getByRole('region',{name:'Pendientes de mi aprobación',exact:true})).toHaveCount(0);
    const supervisorInbox=await (await supervisor.request.get('/api/v1/workflows/inbox')).json() as {items:Array<{url:string}>};
    const supervisorRequest=supervisorInbox.items.find(row=>row.url===`/licencias?vista=gestion&referencia=${String(item.id)}`);
    expect(supervisorRequest).toBeDefined();
    await supervisor.goto(`/licencias?vista=gestion&referencia=${String(item.id)}`);
    await expect(supervisor).toHaveURL(new RegExp('/licencias\\?.*referencia='+String(item.id)));
    supervisor.once('dialog',dialog=>{void dialog.accept('Primera revisión');});
    await supervisor.getByRole('button',{name:'Aprobar',exact:true}).click();
    await login(hr,'synthetic-hr');
    await expect(hr.getByRole('region',{name:'Pendientes de mi aprobación',exact:true})).toHaveCount(0);
    const hrInbox=await (await hr.request.get('/api/v1/workflows/inbox')).json() as {items:Array<{url:string;stage:string}>};
    expect(hrInbox.items.find(row=>row.url===`/licencias?vista=gestion&referencia=${String(item.id)}`)?.stage).toBe('Revisión de RRHH');
    await hr.goto(`/licencias?vista=gestion&referencia=${String(item.id)}`);
    hr.once('dialog',dialog=>{void dialog.accept('Segunda revisión');});
    await hr.getByRole('button',{name:'Aprobar',exact:true}).click();
    await hr.goto('/');
    const resolvedInbox=await (await hr.request.get('/api/v1/workflows/inbox')).json() as {items:Array<{url:string}>};
    expect(resolvedInbox.items.some(row=>row.url===`/licencias?vista=gestion&referencia=${String(item.id)}`)).toBe(false);
    await own.reload();
    await expect(ownRequest).toContainText('Aprobada');
  } finally {
    await Promise.all([ownContext.close(),supervisorContext.close(),hrContext.close()]);
  }
});
