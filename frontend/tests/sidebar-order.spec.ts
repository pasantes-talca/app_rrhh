import { expect, test } from '@playwright/test';

const firstSections=['Inicio','Estructura organizacional','Manual del trabajador','Nómina','Licencias','Vacaciones'];
for(const [username,management] of [['synthetic',false],['synthetic-manager',false],['synthetic-hr',true],['synthetic-admin',true],['synthetic-dual',true]] as const) {
  test(`${username}: menú común ordenado y nómina con su alcance`,async({page})=>{
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill(username);
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    const menu=page.locator('#appSidebar nav');
    await expect(page.getByRole('heading',{name:'Mis solicitudes',exact:true})).toBeVisible();
    await expect(menu.getByRole('link',{name:'Mis solicitudes',exact:true})).toHaveCount(0);
    await expect(menu.getByRole('link').first()).toBeVisible();
    expect((await menu.getByRole('link').allTextContents()).slice(0,6)).toEqual(firstSections);
    for(const name of firstSections) await expect(menu.getByRole('link',{name,exact:true})).toHaveCount(1);
    await menu.getByRole('link',{name:'Nómina',exact:true}).click();
    await expect(page).toHaveURL(/\/nomina$/);
    await expect(page.getByRole('heading',{name:'Nómina',exact:true})).toBeVisible();
    if(management){
      await expect(page.getByRole('button',{name:'Agregar empleado',exact:true})).toBeVisible();
      await expect(page.getByRole('textbox',{name:'Buscar empleados',exact:true})).toBeVisible();
    }else{
      await expect(page.getByRole('heading',{name:'Mis datos laborales',exact:true})).toBeVisible();
      await expect(page.getByRole('button',{name:'Agregar empleado',exact:true})).toHaveCount(0);
      await expect(page.getByRole('textbox',{name:'Buscar empleados',exact:true})).toHaveCount(0);
      const ownName=username==='synthetic'?'Persona Sintética':'Otra Persona Sintética';
      await expect(page.getByRole('heading',{name:ownName,exact:true})).toBeVisible();
      // No se acepta una identidad ajena indicada en la URL de la vista personal.
      await page.goto('/nomina?employee_id=999999');
      await expect(page.getByRole('heading',{name:ownName,exact:true})).toBeVisible();
      if(username==='synthetic') expect((await page.request.get('/api/v1/employees')).status()).toBe(403);
    }
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
    await expect(menu.getByRole('link',{name:'Nómina',exact:true})).toBeVisible();
    expect((await menu.getByRole('link').allTextContents()).slice(0,6)).toEqual(firstSections);
    await menu.getByRole('link',{name:'Nómina',exact:true}).click();
    await expect(page.getByRole('button',{name:'Abrir menú',exact:true})).toHaveAttribute('aria-expanded','false');
    await expect(page.locator('#appSidebar')).toHaveCSS('visibility','hidden');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    if(username==='synthetic') await page.screenshot({path:'test-results/nomina-employee-mobile.png',fullPage:true,animations:'disabled'});
  });
}
