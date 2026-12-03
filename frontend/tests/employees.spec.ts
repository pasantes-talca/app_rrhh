import { expect, test } from "@playwright/test";

test("RRHH da de alta una ficha operativa desde el celular y conserva los datos al recargar", async ({ page }) => {
  const errors: string[] = [];
  page.on("response", response => { if (response.status() >= 500) errors.push(response.url()); });
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill("synthetic-hr");
  await page.getByLabel("Contraseña", { exact: true }).fill("Synthetic!2026");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/empleados");
  // Un alta puede pertenecer a otra empresa que la selección de consulta actual.
  await page.getByLabel("Filtrar por empresa").selectOption("pcm");
  await expect(page.getByText("No encontramos empleados", { exact: true })).toBeVisible();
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
  await page.getByLabel("Filtrar por empresa").selectOption("oeste");
  await expect(page.getByRole("link", { name: "Alta Sintética de RRHH", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
