import { expect, test, type Page } from '@playwright/test';

async function login(page:Page,username:string) {
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(username);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test('Inicio separa seguimiento propio y aprobaciones del supervisor y RRHH',async({browser})=>{
  test.setTimeout(60000);
  const ownContext=await browser.newContext({viewport:{width:390,height:844}});
  const supervisorContext=await browser.newContext();
  const hrContext=await browser.newContext();
  const own=await ownContext.newPage();
  const supervisor=await supervisorContext.newPage();
  const hr=await hrContext.newPage();
  try {
    await login(own,'synthetic');
    const original=await (await own.request.get('/api/v1/profile')).json() as Record<string,unknown>;
    const csrf=await (await own.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
    const headers={'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'};
    const body=Object.fromEntries(Object.entries(original).filter(([key])=>!['username','has_photo','employee_id','source_employee2'].includes(key)));
    body.employee_data=Object.fromEntries(Object.entries(body.employee_data as Record<string,unknown>).filter(([key])=>!['id','id_empleado','usuario_trilay','creado_en','actualizado_en'].includes(key)));
    expect((await own.request.put('/api/v1/profile',{data:{...body,supervisor_id:2},headers})).status()).toBe(200);
    const types=await (await own.request.get('/api/v1/licenses/types')).json() as Array<{id:number;name:string}>;
    const kind=types.find(item=>item.name==='Licencia sintética');
    if(!kind) throw new Error('Falta tipo sintético');
    const response=await own.request.post('/api/v1/licenses/upload',{data:{type_id:kind.id,date_from:'2027-03-10',date_to:'2027-03-11',days:2},headers});
    expect(response.status()).toBe(201);
    const item=await response.json() as {id:number};
    await own.reload();
    await expect(own.locator('#appSidebar nav').getByRole('link',{name:'Mis solicitudes',exact:true})).toHaveCount(0);
    const ownPanel=own.getByRole('region',{name:'Mis solicitudes',exact:true});
    await expect(ownPanel.getByRole('link',{name:/Licencia sintética/})).toBeVisible();
    await expect(ownPanel.getByRole('button',{name:'Aprobar',exact:true})).toHaveCount(0);
    expect(await own.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await login(supervisor,'synthetic-manager');
    const supervisorPanel=supervisor.getByRole('region',{name:'Pendientes de mi aprobación',exact:true});
    await supervisorPanel.getByRole('link',{name:/Licencia/}).click();
    await expect(supervisor).toHaveURL(new RegExp('/licencias\\?.*referencia='+String(item.id)));
    supervisor.once('dialog',dialog=>{void dialog.accept('Primera revisión');});
    await supervisor.getByRole('button',{name:'Aprobar',exact:true}).click();
    await login(hr,'synthetic-hr');
    const hrPanel=hr.getByRole('region',{name:'Pendientes de mi aprobación',exact:true});
    await expect(hrPanel).toContainText('Revisión de RRHH');
    await hrPanel.getByRole('link',{name:/Licencia/}).click();
    hr.once('dialog',dialog=>{void dialog.accept('Segunda revisión');});
    await hr.getByRole('button',{name:'Aprobar',exact:true}).click();
    await hr.goto('/');
    await expect(hrPanel.getByText('No tenés solicitudes pendientes de aprobación.')).toBeVisible();
    await own.reload();
    await expect(ownPanel.getByRole('link',{name:/Licencia sintética/})).toContainText('Aprobada');
  } finally {
    await Promise.all([ownContext.close(),supervisorContext.close(),hrContext.close()]);
  }
});
