import { expect, test } from "@playwright/test";

test("las tarjetas largas desplazan su lista sin mover el título ni desbordar en celular", async ({ page }) => {
  await page.route("**/api/v1/dashboard?*", async route => {
    const response = await route.fetch();
    const data = await response.json() as Record<string, unknown>;
    const people = Array.from({ length: 60 }, (_, index) => ({ employee_id: index + 10000,
      employee_name: `Persona de prueba ${String(index + 1)}`, date: "2026-12-10", days: 7, years: 8, age: 38 }));
    await route.fulfill({ response, json: { ...data, birthdays: people, work_anniversaries: people,
      missing_birth_dates: 145, review_birth_dates: 67, missing_start_dates: 29 } });
  });
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill("synthetic-hr");
  await page.getByLabel("Contraseña", { exact: true }).fill("Synthetic!2026");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".people-dates-panel")).toHaveCount(2);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const panels = await page.locator(".people-dates-panel").evaluateAll(elements => elements.map(element => element.getBoundingClientRect().height));
    expect(panels).toHaveLength(2);
    expect(Math.abs((panels[0] ?? 0) - (panels[1] ?? 0))).toBeLessThan(1);
    expect(panels[0]).toBeLessThanOrEqual(580);
    for (const name of ["Lista de cumpleaños personales", "Lista de aniversarios laborales"]) {
      const list = page.getByRole("region", { name, exact: true });
      await expect(list.locator(".activity-row")).toHaveCount(60);
      const dimensions = await list.evaluate(element => ({ height: element.clientHeight, content: element.scrollHeight, overflow: getComputedStyle(element).overflowY }));
      expect(dimensions.overflow).toBe("auto");
      expect(dimensions.height).toBeLessThan(580);
      expect(dimensions.content).toBeGreaterThan(dimensions.height);
      const bottomGap = await list.evaluate(element => {
        const panel = element.closest(".people-dates-panel");
        if (!panel) throw new Error("Falta la tarjeta");
        return panel.getBoundingClientRect().bottom - element.getBoundingClientRect().bottom;
      });
      expect(bottomGap).toBeLessThanOrEqual(2);
      await list.scrollIntoViewIfNeeded();
      await list.evaluate(element => { element.scrollTop = 0; });
      await list.focus();
      const position = await page.evaluate(() => window.scrollY);
      await list.press("End");
      await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(position);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBeFalsy();
    await page.screenshot({ path: `test-results/card-scroll-${String(width)}.png`, fullPage: false, animations: "disabled" });
  }
});
