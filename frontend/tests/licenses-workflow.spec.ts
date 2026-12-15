import { expect,test,type Page } from '@playwright/test';

async function login(page:Page,user:string) {
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(user);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

async function profile(page:Page,data:unknown) {
  const csrf=await (await page.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
  const body=Object.fromEntries(Object.entries(data as Record<string,unknown>).filter(([key])=>!['username','has_photo','employee_id','source_employee2'].includes(key)));
  body.employee_data=Object.fromEntries(Object.entries(body.employee_data as Record<string,unknown>).filter(([key])=>!['id','id_empleado','usuario_trilay','creado_en','actualizado_en'].includes(key)));
  const result=await page.request.put('/api/v1/profile',{data:body,headers:{'X-CSRF-Token':csrf.csrf_token,'Origin':'http://localhost:4173'}});
  expect(result.status(),await result.text()).toBe(200);
}

test('licencia pasa del empleado al supervisor y a RRHH, con aviso final a ambos',async({browser})=>{
  test.setTimeout(60000);
  const employeeContext=await browser.newContext();
  const supervisorContext=await browser.newContext();
  const hrContext=await browser.newContext();
  const employee=await employeeContext.newPage();
  const supervisor=await supervisorContext.newPage();
  const hr=await hrContext.newPage();
  let original:unknown;
  try {
    await login(employee,'synthetic');
    original=await (await employee.request.get('/api/v1/profile')).json();
    await profile(employee,{...(original as Record<string,unknown>),supervisor_id:2});
    await employee.goto('/licencias');
    await employee.getByRole('button',{name:'Solicitar licencia',exact:true}).click();
    await employee.getByRole('combobox',{name:'Tipo',exact:true}).selectOption({label:'Licencia sintética'});
    await employee.getByLabel('Desde',{exact:true}).fill('2027-01-10');
    await employee.getByLabel('Hasta',{exact:true}).fill('2027-01-11');
    const created=employee.waitForResponse(response=>response.url().endsWith('/api/v1/licenses/upload')&&response.request().method()==='POST');
    await employee.getByRole('button',{name:'Enviar solicitud',exact:true}).click();
    const response=await created;
    expect(response.status()).toBe(201);
    const item=await response.json() as {id:number};
    await expect(employee.getByText('Supervisor pendiente',{exact:true})).toBeVisible();
    await login(hr,'synthetic-hr');
    await hr.goto('/licencias');
    const hrRow=hr.locator(`[data-notification-record="${String(item.id)}"]`);
    await expect(hrRow.getByRole('button',{name:'Aprobar',exact:true})).toHaveCount(0);
    await login(supervisor,'synthetic-manager');
    await supervisor.goto('/notificaciones');
    await supervisor.getByRole('link').filter({hasText:'Nueva solicitud de licencia'}).click();
    await expect(supervisor).toHaveURL(/\/licencias\?/);
    const row=supervisor.locator(`[data-notification-record="${String(item.id)}"]`);
    supervisor.once('dialog',dialog=>{void dialog.accept('Revisado por supervisión');});
    await row.getByRole('button',{name:'Aprobar',exact:true}).click();
    await expect(row).toContainText('Pendiente RR. HH.');
    await hr.goto('/notificaciones');
    await hr.getByRole('link').filter({hasText:'Licencia aprobada por supervisión'}).click();
    hr.once('dialog',dialog=>{void dialog.accept('Revisado por RRHH');});
    await hrRow.getByRole('button',{name:'Aprobar',exact:true}).click();
    await expect(hrRow).toContainText('Aprobada');
    for (const person of [employee,supervisor]) {
      await person.goto('/notificaciones');
      await expect(person.getByRole('link').filter({hasText:'Licencia aprobada'})).toBeVisible();
    }
  } finally {
    if(original) await profile(employee,original);
    await employeeContext.close();
    await supervisorContext.close();
    await hrContext.close();
  }
});
