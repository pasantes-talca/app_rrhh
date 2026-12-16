import { expect, test } from "@playwright/test";

test("todas las cuentas acceden al manual íntegro con índice y desplazamiento interno", async ({ page }) => {
  test.setTimeout(60_000);
  const acknowledgementRequests:string[]=[];
  page.on('request',request=>{if(request.url().includes('/communications/manual/'))acknowledgementRequests.push(request.url());});
  for (const username of ['synthetic','synthetic-hr','synthetic-manager','synthetic-admin','synthetic-dual']) {
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill(username);
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('link',{name:'Manual del trabajador',exact:true}).click();
    await expect(page).toHaveURL(/\/manual-del-trabajador$/);
    await expect(page.getByRole('heading',{name:'Manual del trabajador',exact:true})).toBeVisible();
    await expect(page.getByRole('region',{name:'Acuse de lectura'})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Confirmar lectura',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Ver seguimiento de lectura',exact:true})).toHaveCount(0);
    const reader = page.getByRole('region',{name:'Lectura del manual'});
    await expect(reader.getByRole('heading',{name:'1. OBJETIVO',exact:true})).toBeVisible();
    expect(await reader.locator('h2').count()).toBe(10);
    const api = await page.request.get('/api/v1/worker-handbook');
    expect(api.status()).toBe(200);
    const manual = await api.json() as {content:string;sha256:string};
    expect(manual.sha256).toBe('ed15509c8679c2a313ed9a38dc53f493924b14c8856c0429275b933579654eab');
    // Se eliminan solo marcas visuales Markdown; cada palabra debe permanecer.
    const expected = manual.content.replace(/^\d+\. /gm,'').replace(/^#{1,3} /gm,'').replace(/^- /gm,'').replace(/\*\*/g,'').replace(/\s+/g,' ').trim();
    expect((await reader.innerText()).replace(/\s+/g,' ').trim()).toBe(expected);
    expect(await reader.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
    await page.getByRole('link',{name:'10. SANCIONES',exact:true}).click();
    await expect(reader.getByRole('heading',{name:'10. SANCIONES',exact:true})).toBeFocused();
    expect(await reader.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await page.reload();
    await expect(reader.getByRole('heading',{name:'1. OBJETIVO',exact:true})).toBeVisible();
    if (username === 'synthetic') {
      await page.setViewportSize({width:390,height:844});
      expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
      await page.screenshot({path:'test-results/handbook-mobile-light.png',fullPage:true,animations:'disabled'});
      await page.getByRole('button',{name:'Activar modo oscuro',exact:true}).click();
      await page.screenshot({path:'test-results/handbook-mobile-dark.png',fullPage:true,animations:'disabled'});
      await page.setViewportSize({width:1280,height:900});
      await page.screenshot({path:'test-results/handbook-desktop-dark.png',fullPage:false,animations:'disabled'});
    }
    await page.getByRole('button',{name:'Cerrar sesión',exact:true}).click();
    await expect(page).toHaveURL(/\/login$/);
  }
  expect(acknowledgementRequests).toEqual([]);
});
