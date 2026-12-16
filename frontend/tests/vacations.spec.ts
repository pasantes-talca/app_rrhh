import { expect, test, type Page } from "@playwright/test";

async function login(page:Page,username:string) {
  await page.goto("/login");
  await page.getByLabel("Usuario",{exact:true}).fill(username);
  await page.getByLabel("Contraseña",{exact:true}).fill("Synthetic!2026");
  await page.getByRole("button",{name:"Ingresar",exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/vacaciones");
}

test("empleado solicita vacaciones y Gerencia las gestiona sin perder su vista personal",async({browser})=>{
  const employeeContext=await browser.newContext({viewport:{width:390,height:844}});
  const managerContext=await browser.newContext();
  const employee=await employeeContext.newPage();
  const manager=await managerContext.newPage();
  try {
    await login(employee,"synthetic");
    const original=await (await employee.request.get('/api/v1/profile')).json() as Record<string,unknown>;
    const csrf=await (await employee.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
    const body=Object.fromEntries(Object.entries(original).filter(([key])=>!['username','has_photo','employee_id','source_employee2'].includes(key)));
    body.employee_data=Object.fromEntries(Object.entries(body.employee_data as Record<string,unknown>).filter(([key])=>!['id','id_empleado','usuario_trilay','creado_en','actualizado_en'].includes(key)));
    const assigned=await employee.request.put('/api/v1/profile',{data:{...body,supervisor_id:2},headers:{'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'}});
    expect(assigned.status(),await assigned.text()).toBe(200);
    await expect(employee.getByRole("heading",{name:"Mis vacaciones",exact:true})).toBeVisible();
    await expect(employee.getByRole("button",{name:"Gestión del personal",exact:true})).toHaveCount(0);
    await employee.getByRole("button",{name:"Solicitar mis vacaciones",exact:true}).click();
    const year=new Date().getFullYear()+1;
    await employee.getByLabel("Desde",{exact:true}).fill(String(year)+"-01-10");
    await employee.getByLabel("Hasta",{exact:true}).fill(String(year)+"-01-12");
    const created=employee.waitForResponse(response=>response.request().method()==='POST'&&response.url().endsWith('/api/v1/vacations/requests'));
    await employee.getByRole("button",{name:"Enviar solicitud",exact:true}).click();
    const response=await created;
    expect(response.status()).toBe(201);
    const item=await response.json() as {id:number};
    const employeeRow=employee.locator(`[data-notification-record="${String(item.id)}"]`);
    const managerRow=manager.locator(`[data-notification-record="${String(item.id)}"]`);
    await expect(employeeRow.getByRole("cell",{name:/^Pendiente Pendiente de supervisión$/})).toBeVisible();
    const reserved=employee.getByRole("region",{name:"Saldo de vacaciones"}).locator("article").filter({hasText:"Días reservados"});
    await expect(reserved.locator("p").last()).toHaveText("3");
    expect(await employee.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBeFalsy();
    await login(manager,"synthetic-manager");
    await expect(manager.getByLabel('Filtrar por empresas',{exact:true})).toHaveCount(0);
    await expect(manager.getByLabel('Filtrar por plazas',{exact:true})).toHaveCount(0);
    await expect(manager.getByRole("button",{name:"Solicitar mis vacaciones",exact:true})).toBeVisible();
    await manager.getByRole("button",{name:"Gestión del personal",exact:true}).click();
    await expect(manager.getByRole("heading",{name:"Gestión de vacaciones",exact:true})).toBeVisible();
    await expect(manager.locator('.company-filter')).toHaveCount(1);
    await expect(manager.locator('main > .company-filter')).toHaveCount(0);
    await expect(manager.getByLabel('Filtrar por empresas',{exact:true})).toBeVisible();
    await expect(manager.getByLabel('Filtrar por plazas',{exact:true})).toBeVisible();
    await manager.getByLabel(/^Consultar saldo de un empleado/).selectOption({label:"Persona Sintética · SYNTHETIC-1"});
    await expect(manager.getByRole("region",{name:"Saldo de vacaciones"})).toBeVisible();
    manager.once("dialog",dialog=>dialog.accept("Aprobación sintética"));
    await managerRow.getByRole("button",{name:"Aprobar",exact:true}).click();
    await expect(managerRow.getByText('Revisión de RRHH',{exact:true})).toBeVisible();
    manager.once("dialog",dialog=>dialog.accept("Segunda aprobación: delegación validada por RRHH"));
    await managerRow.getByRole("button",{name:"Aprobar",exact:true}).click();
    await expect(managerRow.getByRole("cell",{name:"Aprobada",exact:true})).toBeVisible();
    await employee.reload();
    await expect(employeeRow.getByRole("cell",{name:"Aprobada",exact:true})).toBeVisible();
    await manager.getByRole("button",{name:"Mis vacaciones",exact:true}).click();
    await expect(manager.getByRole("heading",{name:"Mis vacaciones",exact:true})).toBeVisible();
    await expect(manager.getByLabel('Filtrar por empresas',{exact:true})).toHaveCount(0);
    await expect(manager.getByLabel('Filtrar por plazas',{exact:true})).toHaveCount(0);
    await expect(manager.getByRole("cell",{name:"Persona Sintética",exact:true})).toHaveCount(0);
  } finally {
    await employeeContext.close();
    await managerContext.close();
  }
});
