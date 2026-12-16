import { expect, test } from "@playwright/test";

for (const [username, role] of [['synthetic-hr','RRHH'],['synthetic-admin','Administrador']] as const) {
  test(`${role} registra un empleado desde el directorio sin necesitar Gerencia`, async ({page}) => {
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill(username);
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/empleados');
    await expect(page.getByLabel('Filtrar por empresas',{exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'Agregar empleado',exact:true}).click();
    const form=page.getByRole('article',{name:'Agregar empleado',exact:true});
    const name=`Alta sintética ${role}`;
    const dni=role==='RRHH'?'SYNTH-RH-NEW':'SYNTH-ADM-NEW';
    await form.getByLabel('Nombre y apellido',{exact:false}).fill(name);
    await form.getByLabel('DNI',{exact:false}).fill(dni);
    await form.getByLabel('Empresa',{exact:true}).selectOption({label:'Oeste'});
    const created=page.waitForResponse(response=>response.url().endsWith('/api/v1/employees')&&response.request().method()==='POST');
    await form.getByRole('button',{name:'Guardar empleado',exact:true}).click();
    expect((await created).status()).toBe(201);
    await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
    await expect(page.getByText(dni,{exact:true})).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
    await page.goto('/empleados');
    await page.getByRole('textbox',{name:'Buscar empleados',exact:true}).fill(dni);
    await expect(page.getByRole('link',{name,exact:true})).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}

test("RRHH con Gerencia da de alta una ficha fuera del filtro y conserva los datos al recargar", async ({ page }) => {
  const errors: string[] = [];
  page.on("response", response => { if (response.status() >= 500) errors.push(response.url()); });
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill("synthetic-dual");
  await page.getByLabel("Contraseña", { exact: true }).fill("Synthetic!2026");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/empleados");
  // Un alta puede pertenecer a otra empresa que la selección de consulta actual.
  await page.getByLabel("Filtrar por empresas").click();
  await page.getByRole('checkbox', {name:'Oelsas'}).check();
  await expect(page.getByRole('link', {name:'Otra Persona Sintética',exact:true})).toBeVisible();
  await expect(page.getByRole('link', {name:'Persona Sintética',exact:true})).toHaveCount(0);
  await page.getByLabel("Filtrar por empresas").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Agregar empleado", exact: true }).click();
  await page.getByLabel("Nombre y apellido", { exact: false }).fill("Alta Sintética de RRHH");
  await page.getByLabel("DNI", { exact: false }).fill("SYNTH-E2E-NEW");
  await page.getByLabel("Legajo", { exact: true }).fill("SYNTH-NEW");
  await page.getByLabel("Empresa", { exact: true }).selectOption({ label: "Oeste" });
  await page.getByLabel("Correo", { exact: true }).fill("synthetic@example.invalid");
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBeFalsy();
  await page.screenshot({ path: "test-results/employee-create-mobile.png", fullPage: true, animations: "disabled" });
  const created = page.waitForResponse(response => response.url().includes("/api/v1/employees") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Guardar empleado", exact: true }).click();
  expect((await created).status()).toBe(201);
  await expect(page.getByRole("heading", { name: "Alta Sintética de RRHH", exact: true })).toBeVisible();
  await expect(page.getByText("SYNTH-E2E-NEW", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Alta Sintética de RRHH", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBeFalsy();
  await page.goto("/empleados");
  await page.getByLabel("Filtrar por empresas").click();
  await page.getByRole('button', {name:'Quitar filtro', exact:true}).click();
  await expect(page.getByRole('checkbox', {name:'Oeste',exact:true})).toBeEnabled();
  await page.getByRole('checkbox', {name:'Oeste',exact:true}).check();
  await expect(page.getByRole("link", { name: "Alta Sintética de RRHH", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
