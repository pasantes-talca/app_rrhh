import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill(username);
  await page.getByLabel("Contraseña", { exact: true }).fill("Synthetic!2026");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
}

test("RRHH da de baja, bloquea una sesión existente y reactiva sin borrar la ficha", async ({ browser, page }) => {
  const employeeContext = await browser.newContext();
  const employee = await employeeContext.newPage();
  await login(employee, "synthetic");
  await expect(employee).toHaveURL(/\/$/);
  await login(page, "synthetic-hr");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/empleados/1");
  await expect(page.getByRole("heading", { name: "Persona Sintética", exact: true })).toBeVisible();
  page.once("dialog", async dialog => { await dialog.accept(); });
  await page.getByRole("button", { name: "Dar de baja", exact: true }).click();
  await expect(page.getByRole("button", { name: "Dar de alta nuevamente", exact: true })).toBeVisible();
  await employee.goto("/perfil");
  await expect(employee.getByRole("heading", { name: "Acceso bloqueado", exact: true })).toBeVisible();
  await expect(employee.getByRole("alert")).toContainText("Fuiste dado de baja");
  await expect(employee.locator(".sidebar")).toHaveCount(0);
  await employee.getByRole("button", { name: "Volver al ingreso", exact: true }).click();
  await employee.getByLabel("Usuario", { exact: true }).fill("synthetic");
  await employee.getByLabel("Contraseña", { exact: true }).fill("Synthetic!2026");
  await employee.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(employee.getByRole("alert")).toContainText("Fuiste dado de baja");
  await expect(employee).toHaveURL(/\/login$/);
  page.once("dialog", async dialog => { await dialog.accept(); });
  await page.getByRole("button", { name: "Dar de alta nuevamente", exact: true }).click();
  await expect(page.getByRole("button", { name: "Dar de baja", exact: true })).toBeVisible();
  await employee.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(employee).toHaveURL(/\/$/);
  await expect(employee.getByRole("heading", { name: /Buen día,/ })).toBeVisible();
  await employeeContext.close();
});
