import { expect, test } from '@playwright/test';

test('cada sección muestra primero su título y luego un único selector de empresa y plaza', async ({page}) => {
  test.setTimeout(60000);
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic-dual');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  const paths=['/empleados','/licencias','/ausentismo','/indicadores','/horas-extra','/sanciones','/documentos'];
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
