import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Usuario", {exact:true}).fill(username);
  await page.getByLabel("Contraseña", {exact:true}).fill("Synthetic!2026");
  await page.getByRole("button", {name:"Ingresar",exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", {name:/Buen día,/})).toBeVisible();
}

test("las secciones de administración mantienen el formato compartido y responden sin errores", async ({page}) => {
  await page.setViewportSize({width:1440,height:1000});
  await login(page,"synthetic-admin");
  const failures: string[] = [];
  page.on("response",response=>{if(response.status()>=500)failures.push(response.url());});
  for (const path of ["estructura","empleados","vacaciones","licencias","ausentismo","indicadores","noticias","fechas-importantes","sanciones","horas-extra","documentos","recibos","notificaciones","perfil","administracion"]) {
    await page.goto("/"+path);
    await expect(page.locator(".portal-module h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".portal-module h1")).toHaveCSS("font-size","26px");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),path).toBeFalsy();
    if (["estructura","licencias","perfil"].includes(path)) await page.screenshot({path:`test-results/${path}-desktop.png`,fullPage:true,animations:"disabled"});
  }
  expect(failures).toEqual([]);
});

test("el empleado conserva cada sección y el diseño móvil sin desbordamiento", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await login(page,"synthetic");
  const failures: string[] = [];
  page.on("response",response=>{if(response.status()>=400 && response.url().includes("/api/"))failures.push(response.url());});
  for (const path of ["estructura","vacaciones","licencias","horas-extra","noticias","documentos","recibos","perfil"]) {
    await page.goto("/"+path);
    await expect(page.locator(".portal-module h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth),path).toBeFalsy();
  }
  await page.goto("/estructura");
  await expect(page.locator(".org-area").first()).toBeVisible();
  await page.getByRole("button", {name:"Activar modo oscuro",exact:true}).click();
  await expect(page.locator(".original-portal")).toHaveAttribute("data-theme","dark");
  await page.screenshot({path:"test-results/estructura-mobile-dark.png",fullPage:true,animations:"disabled"});
  expect(failures).toEqual([]);
});
