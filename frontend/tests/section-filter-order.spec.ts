import { expect, test } from '@playwright/test';

test('cada sección muestra primero su título y luego un único selector de empresa y plaza', async ({page}) => {
  test.setTimeout(60000);
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic-dual');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  const paths=['/empleados','/licencias?vista=gestion','/vacaciones?vista=gestion','/ausentismo','/indicadores','/horas-extra','/sanciones','/documentos'];
  for (const width of [1280,390]) {
    await page.setViewportSize({width,height:900});
    for (const path of paths) {
      await page.goto(path);
      const title=page.getByRole('heading',{level:1});
      const companies=page.getByLabel('Filtrar por empresas',{exact:true});
      await expect(title).toBeVisible();
      await expect(companies).toHaveCount(1);
      await expect(companies).toBeVisible();
      await expect(page.getByLabel('Filtrar por plazas',{exact:true})).toBeVisible();
      const filter=page.locator('.company-filter');
      await expect(filter).toHaveClass(/company-filter-simple/);
      await expect(filter.locator('.company-filter-caption strong')).toHaveText('Empleados');
      for(const [trigger,options] of [['Filtrar por empresas','Empresas de los empleados'],['Filtrar por plazas','Plazas de los empleados']]) {
        await page.getByLabel(trigger,{exact:true}).click();
        const menu=filter.getByRole('group',{name:options,exact:true});
        await expect(menu).toBeVisible();
        await expect(menu.locator('.company-option-avatar, footer')).toHaveCount(0);
        await expect(menu.getByText(/Elegí una o varias|Los cambios se aplican/)).toHaveCount(0);
        await expect(menu.getByRole('button',{name:/Listo/})).toHaveCount(0);
        await page.keyboard.press('Escape');
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
      await expect(page.locator('main > .company-filter')).toHaveCount(0);
      const headingBox=await title.boundingBox();
      const filterBox=await companies.boundingBox();
      expect(headingBox,`${path}: título`).not.toBeNull();
      expect(filterBox,`${path}: selector`).not.toBeNull();
      if(headingBox && filterBox) expect(filterBox.y,`${path} en ${String(width)}px`).toBeGreaterThan(headingBox.y+headingBox.height);
    }
  }
  await page.screenshot({path:'test-results/section-filter-order-mobile.png',fullPage:false});
});
