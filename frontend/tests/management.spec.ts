import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill(username);
  await page.getByLabel("Contraseña", { exact: true }).fill("Synthetic!2026");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /Buen día,/ })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
}

test("operario informa horas, supervisor y RRHH aprueban antes de generar planillas", async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "synthetic");
  const original=await (await page.request.get('/api/v1/profile')).json() as Record<string,unknown>;
  const saveSupervisor=async(supervisor:unknown)=>{
    const csrf=await (await page.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
    const body=Object.fromEntries(Object.entries(original).filter(([key])=>!['username','has_photo','employee_id','source_employee2'].includes(key)));
    body.employee_data=Object.fromEntries(Object.entries(body.employee_data as Record<string,unknown>).filter(([key])=>!['id','id_empleado','usuario_trilay','creado_en','actualizado_en'].includes(key)));
    body.supervisor_id=supervisor;
    const response=await page.request.put('/api/v1/profile',{data:body,headers:{'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'}});
    expect(response.status()).toBe(200);
  };
  await saveSupervisor(2);
  await page.goto("/horas-extra");
  await page.getByRole("button", { name: "Cargar horas", exact: true }).click();
  await page.getByLabel("Cantidad de horas", { exact: true }).fill("1.25");
  await page.getByLabel("Motivo", { exact: true }).fill("Trabajo sintético de prueba");
  await page.getByRole("button", { name: "Enviar al supervisor", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: "Trabajo sintético de prueba" });
  await expect(row).toContainText("Pendiente");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const hr = await context.newPage();
  await login(hr, "synthetic-hr");
  await hr.goto("/horas-extra");
  await expect(hr.getByRole('button',{name:'Aprobar horas extra'})).toHaveCount(0);
  expect((await hr.request.get('/api/v1/overtime/export?source=manual')).status()).toBe(404);
  const supervisorContext=await browser.newContext();
  const supervisor=await supervisorContext.newPage();
  await login(supervisor,'synthetic-manager');
  await supervisor.goto('/notificaciones');
  await supervisor.getByRole('link').filter({hasText:'Nueva solicitud de horas extra para supervisión'}).click();
  await expect(supervisor).toHaveURL(/horas-extra\?referencia=/);
  await expect(supervisor.getByRole('button',{name:'Cargar horas',exact:true})).toHaveCount(0);
  await supervisor.getByRole('button',{name:'Aprobar como supervisor',exact:true}).click();
  await hr.reload();
  await expect(hr.getByText('Pendiente de aprobación final de RRHH',{exact:true})).toBeVisible();
  expect((await hr.request.get('/api/v1/overtime/export?source=manual')).status()).toBe(404);
  await hr.getByRole("row").filter({ hasText: "Trabajo sintético de prueba" }).getByRole("button", { name: "Aprobar horas extra" }).click();
  await expect(hr.getByRole("row").filter({ hasText: "Trabajo sintético de prueba" })).toContainText("Aprobado");
  await page.reload();
  await expect(page.getByRole("row").filter({ hasText: "Trabajo sintético de prueba" })).toContainText("Aprobado");
  const downloadEvent=hr.waitForEvent('download');
  await hr.getByRole('button',{name:'Generar planillas',exact:true}).click();
  expect((await downloadEvent).suggestedFilename()).toBe('Planillas_horas_extra.zip');
  await expect(hr.getByText(/Planillas generadas/)).toBeVisible();
  await hr.goto("/sanciones");
  await hr.getByRole("button", { name: "Nueva medida", exact: true }).click();
  await hr.getByRole("combobox", { name: /^Empleado/ }).selectOption({ label: "SYNTHETIC-1 · Persona Sintética" });
  await hr.getByRole("combobox", { name: /^Estado/ }).selectOption("Notificada");
  await hr.getByLabel("Motivo", { exact: true }).fill("Notificación sintética");
  await hr.getByRole("button", { name: "Guardar medida", exact: true }).click();
  await expect(hr.getByText("Apercibimiento · Notificación sintética")).toBeVisible();
  await page.goto("/sanciones");
  await expect(page.getByText("Apercibimiento · Notificación sintética")).toBeVisible();
  for (const target of [page, hr]) {
    const overflow = await target.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBeFalsy();
  }
  await context.close();
  await supervisorContext.close();
  await saveSupervisor((original.employee_data as Record<string,unknown>).supervisor_id??original.supervisor_id??null);
});

test("inicio conserva identidad corporativa y menú móvil sin desbordamiento", async ({ page }) => {
  await login(page, "synthetic-admin");
  await expect(page.getByRole("heading", { name: "Novedades", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Estructura organizacional", exact: true })).toBeVisible();
  const font = await page.locator(".original-portal").evaluate(node => getComputedStyle(node).fontFamily);
  expect(font).toContain("Inter");
  await expect(page.getByRole("heading", { name: "Mi checklist" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Accesos rápidos" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Archivo privado", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Activar modo oscuro", exact: true }).click();
  await expect(page.locator(".original-dashboard")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".original-dashboard .dashboard-stat").first()).toHaveCSS("background-color", "rgb(33, 27, 28)");
  await page.getByRole("button", { name: "Activar modo claro", exact: true }).click();
  await page.getByRole("link", { name: "Archivo privado", exact: true }).click();
  await expect(page).toHaveURL(/\/documentos\?vista=privado$/);
  await expect(page.getByRole("heading", { name: "Documentos de empleados", exact: true })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Buen día,/ })).toBeVisible();
  await expect(page.locator(".original-dashboard .dashboard-stat")).toHaveCount(4);
  const sidebarBox = await page.locator(".sidebar").boundingBox();
  const mainBox = await page.locator("main").boundingBox();
  if (!mainBox || !sidebarBox) throw new Error("El inicio no tiene estructura visible");
  expect(mainBox.x).toBeGreaterThanOrEqual(sidebarBox.width);
  await page.screenshot({ path: "test-results/dashboard-desktop.png", fullPage: true, animations: "disabled" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
  await page.getByRole("link", { name: "Estructura organizacional", exact: true }).click();
  await expect(page).toHaveURL(/\/estructura$/);
  await expect(page.getByRole("button", { name: "Abrir menú", exact: true })).toHaveAttribute("aria-expanded", "false");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Buen día,/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBeFalsy();
  await page.screenshot({ path: "test-results/dashboard-mobile.png", fullPage: true, animations: "disabled" });
});

test("administración consulta sus secciones y crea una cuenta sin conceder administración", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "synthetic-admin");
  await page.goto("/administracion");
  for (const tab of ["Usuarios", "Auditoría", "Reportes", "Errores", "Seguridad", "Sistema"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Usuarios", exact: true }).click();
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await page.getByLabel("Usuario", { exact: true }).fill("synthetic-created");
  await page.getByLabel("Nombre visible", { exact: true }).fill("Cuenta de prueba");
  await page.getByRole("combobox", { name: /^Rol/ }).selectOption({ label: "empleado" });
  await expect(page.getByRole("combobox", { name: /^Rol/ }).getByRole("option", { name: "administrador", exact: true })).toHaveCount(0);
  await page.getByLabel("Contraseña inicial", { exact: true }).fill("Synthetic!NEW");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByLabel("Buscar usuarios", { exact: true }).fill("synthetic-created");
  await expect(page.getByText("@synthetic-created · empleado · Activo")).toBeVisible();
  await page.getByRole("button", { name: "Restablecer contraseña", exact: true }).click();
  await expect(page.getByLabel("Nueva contraseña temporal")).toBeFocused();
  await page.getByLabel("Nueva contraseña temporal").fill("Synthetic!RESET");
  page.once("dialog", dialog => { void dialog.accept(); });
  await page.getByRole("button", { name: "Restablecer", exact: true }).click();
  await expect(page.getByText("Contraseña restablecida y sesiones cerradas.")).toBeVisible();
  await expect(page.getByLabel("Nueva contraseña temporal")).toBeEmpty();
  const response = await page.request.get("/api/v1/administration/audit.csv");
  expect(response.ok()).toBeTruthy();
  expect((await response.text()).includes("crear_usuario")).toBeTruthy();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBeFalsy();
});
