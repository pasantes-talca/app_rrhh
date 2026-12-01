import { expect, test, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Usuario", { exact: true }).fill("synthetic");
  await page.getByLabel("Contraseña", { exact: true }).fill("Synthetic!2026");
  await page.getByRole("button", { name: "Ingresar", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

test("registra passkey, firma sin vista previa y descarga el PDF firmado", async ({ page, context }) => {
  const session = await context.newCDPSession(page);
  await session.send("WebAuthn.enable");
  await session.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "internal", hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
  await login(page);
  await page.goto("/perfil");
  const panel = page.getByRole("heading", { name: "Face ID y firma de recibos" }).locator("..");
  await panel.getByLabel("Contraseña actual", { exact: true }).fill("Synthetic!2026");
  await panel.getByRole("button", { name: "Registrar Face ID / huella", exact: true }).click();
  await expect(panel.getByText(/Ya tenés una passkey registrada/)).toBeVisible();
  await page.goto("/recibos");
  await expect(page.getByText("PDF bloqueado hasta firmar")).toBeVisible();
  await expect(page.getByRole("link", { name: /Descargar/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Firmar recibo", exact: true }).click();
  await expect(page.getByText(/Vas a firmar sin vista previa/)).toBeVisible();
  page.once("dialog", async dialog => { await dialog.accept(); });
  await page.getByRole("button", { name: "Verificar identidad y firmar", exact: true }).click();
  await expect(page.getByText(/Recibo firmado correctamente/)).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Descargar firmado", exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("recibo-2026-11-firmado.pdf");
  expect(await download.failure()).toBeNull();
});

test("perfil y recibos se mantienen dentro del ancho de un celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  for (const path of ("/perfil /recibos").split(" ")) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth,
      content: document.documentElement.scrollWidth }));
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.width);
  }
});
