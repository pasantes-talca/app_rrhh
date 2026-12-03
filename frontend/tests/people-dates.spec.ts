import { expect, test } from "@playwright/test";

test("inicio distingue cumpleaños personales y aniversarios de ingreso también en celular", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill("synthetic-hr");
  await page.getByLabel("Contraseña", { exact: true }).fill("Synthetic!2026");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  const birthday = page.getByRole("region", { name: "Cumpleaños personales", exact: true });
  const anniversary = page.getByRole("region", { name: "Aniversarios laborales", exact: true });
  await expect(birthday.getByText("Persona Sintética", { exact: true })).toBeVisible();
  await expect(birthday).toContainText(/Cumple \d+ años/);
  await expect(anniversary.getByText("Persona Sintética", { exact: true })).toBeVisible();
  await expect(anniversary).toContainText(/Cumple \d+ años en la empresa/);
  await expect(page.locator(".calendar-legend")).toContainText("Aniversario laboral");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await birthday.scrollIntoViewIfNeeded();
    await expect(birthday).toBeVisible();
    await anniversary.scrollIntoViewIfNeeded();
    await expect(anniversary).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBeFalsy();
    await page.screenshot({ path: `test-results/people-dates-${String(width)}.png`, fullPage: true, animations: "disabled" });
  }
});
