import { expect, test, type Page } from "@playwright/test";

async function login(page:Page,username:string) {
  await page.goto("/login");
  await page.getByLabel("Usuario",{exact:true}).fill(username);
  await page.getByLabel("Contraseña",{exact:true}).fill("Synthetic!2026");
  await page.getByRole("button",{name:"Ingresar",exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test("notificación de documento abre la ficha concreta con su empleado, incluso si ya está leída",async({browser})=>{
  const employeeContext=await browser.newContext();
  const hrContext=await browser.newContext({viewport:{width:390,height:844}});
  const employee=await employeeContext.newPage();
  const hr=await hrContext.newPage();
  try {
    await login(employee,"synthetic");
    await employee.goto("/documentos");
    await employee.getByLabel(/^Tipo/).selectOption({label:"Constancia sintética"});
    await employee.getByLabel("Nombre",{exact:true}).fill("Documento para notificación sintética");
    await employee.getByLabel("Archivo",{exact:true}).setInputFiles({name:"synthetic.txt",mimeType:"text/plain",buffer:Buffer.from("Documento sintetico - sin datos reales")});
    const uploaded=employee.waitForResponse(response=>response.url().includes("/api/v1/documents")&&response.request().method()==="POST");
    await employee.getByRole("button",{name:"Guardar documento",exact:true}).click();
    const response=await uploaded;
    expect(response.status()).toBe(201);
    const uploadedDoc=await response.json() as {id:number;employee_id:number};
    await login(hr,"synthetic-hr");
    await hr.goto("/notificaciones");
    const notice=hr.getByRole("link").filter({hasText:"Documento: Documento para notificación sintética"});
    await expect(notice).toContainText("Persona Sintética");
    await notice.click();
    await expect(hr).toHaveURL(new RegExp("/documentos\\?referencia="+String(uploadedDoc.id)));
    const record=hr.locator('[data-notification-record="'+String(uploadedDoc.id)+'"]');
    await expect(record).toBeVisible();
    await expect(record).toContainText("Documento para notificación sintética");
    await expect(record).toContainText("Persona Sintética");
    await expect(record.getByRole("link",{name:"Abrir",exact:true})).toHaveAttribute("href","/api/v1/documents/files/"+String(uploadedDoc.id)+"?download=true");
    expect(await hr.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBeFalsy();
    await hr.goto("/notificaciones");
    await notice.click();
    await expect(record).toBeVisible();
    await hr.goto("/documentos?referencia=999999&empleado="+String(uploadedDoc.employee_id));
    await expect(hr.getByRole("status")).toContainText("El registro ya no está disponible");
  } finally {
    await employeeContext.close();
    await hrContext.close();
  }
});
