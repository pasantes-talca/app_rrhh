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
  const dialogs:string[]=[];
  for(const person of [supervisor,hr]) person.on('dialog',dialog=>{dialogs.push(dialog.message());void dialog.dismiss();});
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
    await hr.goto('/notificaciones');
    await hr.getByRole('link').filter({hasText:'Nueva licencia: pendiente de supervisión'}).click();
    await expect(hr).toHaveURL(/\/licencias\?/);
    const hrRow=hr.locator(`[data-notification-record="${String(item.id)}"]`);
    await expect(hrRow.getByRole('button',{name:'Aprobar',exact:true})).toHaveCount(0);
    await login(supervisor,'synthetic-manager');
    await supervisor.goto('/notificaciones');
    await supervisor.getByRole('link').filter({hasText:'Nueva solicitud de licencia'}).click();
    await expect(supervisor).toHaveURL(/\/licencias\?/);
    const row=supervisor.locator(`[data-notification-record="${String(item.id)}"]`);
    await row.getByRole('button',{name:'Aprobar',exact:true}).click();
    await expect(row).toContainText('Pendiente RR. HH.');
    await hr.goto('/notificaciones');
    await hr.getByRole('link').filter({hasText:'Licencia aprobada por supervisión'}).click();
    await hrRow.getByRole('button',{name:'Aprobar',exact:true}).click();
    await expect(hrRow).toContainText('Aprobada');
    expect(dialogs).toEqual([]);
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

test('RRHH solicita sus propias licencias y vacaciones sin autoaprobarse y aparecen en ambos calendarios',async({browser})=>{
  test.setTimeout(90000);
  const contexts=await Promise.all(Array.from({length:4},()=>browser.newContext()));
  const [own,supervisor,reviewer,admin]=await Promise.all(contexts.map(context=>context.newPage()));
  let original:unknown;
  let originalAccount:{id:number;username:string;display_name:string;employee_id:number|null;role_id:number;active:boolean}|undefined;
  const headers=async(page:Page)=>{
    const csrf=await (await page.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
    return {'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'};
  };
  try {
    // Solo SQLite efímero de Playwright: se usa la ficha sintética existente
    // y se restaura la cuenta al finalizar, sin altas en bases corporativas.
    await login(admin,'synthetic-admin');
    const accounts=await (await admin.request.get('/api/v1/administration/users?q=synthetic-hr')).json() as Array<NonNullable<typeof originalAccount>>;
    originalAccount=accounts.find(account=>account.username==='synthetic-hr');
    if(!originalAccount) throw new Error('Falta cuenta sintética de RRHH');
    const linked=await admin.request.put(`/api/v1/administration/users/${String(originalAccount.id)}`,{data:{...originalAccount,employee_id:1},headers:await headers(admin)});
    expect(linked.status(),await linked.text()).toBe(200);
    await login(own,'synthetic-hr');
    original=await (await own.request.get('/api/v1/profile')).json();
    await profile(own,{...(original as Record<string,unknown>),supervisor_id:2});
    await login(supervisor,'synthetic-manager');
    await login(reviewer,'synthetic-admin');
    for(const vacation of [false,true]) {
      await own.goto(vacation?'/vacaciones':'/licencias');
      await own.getByRole('button',{name:vacation?'Solicitar mis vacaciones':'Solicitar licencia',exact:true}).click();
      if(!vacation) await own.getByRole('combobox',{name:'Tipo',exact:true}).selectOption({label:'Licencia sintética'});
      await own.getByLabel('Desde',{exact:true}).fill('2027-02-10');
      await own.getByLabel('Hasta',{exact:true}).fill('2027-02-11');
      const created=own.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith(vacation?'/api/v1/vacations/requests':'/api/v1/licenses/upload'));
      await own.getByRole('button',{name:'Enviar solicitud',exact:true}).click();
      const response=await created;
      expect(response.status(),await response.text()).toBe(201);
      const item=await response.json() as {id:number};
      const path=vacation?'/vacaciones':'/licencias';
      await own.goto(`${path}?vista=gestion&referencia=${String(item.id)}`);
      await expect(own.getByRole('button',{name:'Aprobar',exact:true})).toHaveCount(0);
      await reviewer.goto(`${path}?vista=gestion&referencia=${String(item.id)}`);
      await expect(reviewer.getByRole('button',{name:'Aprobar',exact:true})).toHaveCount(0);
      await supervisor.goto(`${path}?vista=gestion&referencia=${String(item.id)}`);
      if(vacation) supervisor.once('dialog',dialog=>{void dialog.accept('Primera aprobación');});
      await supervisor.getByRole('button',{name:'Aprobar',exact:true}).click();
      await reviewer.reload();
      if(vacation) reviewer.once('dialog',dialog=>{void dialog.accept('Resolución final');});
      await reviewer.getByRole('button',{name:'Aprobar',exact:true}).click();
      await expect(reviewer.locator(`[data-notification-record="${String(item.id)}"]`)).toContainText('Aprobada');
      await own.goto(`${path}?vista=personal&referencia=${String(item.id)}`);
      await expect(own.locator(`[data-notification-record="${String(item.id)}"]`)).toContainText('Aprobada');
      for(const person of [own,reviewer]) {
        const dashboard=await (await person.request.get('/api/v1/dashboard?year=2027&month=2')).json() as {calendar_events:Array<{date:string;url:string}>};
        expect(dashboard.calendar_events.filter(event=>event.url.includes(`${path}?`)&&event.url.includes(`referencia=${String(item.id)}&`))).toHaveLength(2);
      }
    }
  } finally {
    if(original) await profile(own,original);
    if(originalAccount) {
      const restored=await admin.request.put(`/api/v1/administration/users/${String(originalAccount.id)}`,{data:originalAccount,headers:await headers(admin)});
      expect(restored.status(),await restored.text()).toBe(200);
    }
    await Promise.all(contexts.map(context=>context.close()));
  }
});
