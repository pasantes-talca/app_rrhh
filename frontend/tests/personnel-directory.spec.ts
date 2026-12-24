import {expect,test} from '@playwright/test';

for(const mobile of [false,true]){
  for(const dark of [false,true]){
    test(`Nómina: consulta, filtros y ficha lateral ${mobile?'celular':'escritorio'} ${dark?'oscuro':'claro'}`,async({page})=>{
      await page.setViewportSize({width:mobile?390:1440,height:960});
      const errors:string[]=[];page.on('pageerror',error=>{errors.push(error.message);});
      await page.goto('/login');
      await page.evaluate(value=>{localStorage.setItem('talca-theme',value?'dark':'light');},dark);
      await page.getByLabel('Usuario',{exact:true}).fill('synthetic-hr');
      await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
      await page.getByRole('button',{name:'Ingresar',exact:true}).click();
      await expect(page).toHaveURL(/\/$/);
      await page.goto('/nomina');
      await expect(page.locator('.original-portal')).toHaveAttribute('data-theme',dark?'dark':'light');
      const search=page.getByRole('searchbox',{name:'Buscar empleados',exact:true});
      await expect(page.getByRole('link',{name:'Ver ficha de Persona Sintética',exact:true})).toBeVisible();
      await expect(page.getByRole('button',{name:'Todos',exact:true})).toHaveAttribute('aria-pressed','true');
      const filter=page.locator('summary[aria-label="Filtrar por empresas"]');
      await filter.click();
      await expect(page.getByRole('searchbox',{name:'Buscar empresas',exact:true})).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await page.keyboard.press('Escape');
      await page.screenshot({path:`test-results/roster-${mobile?'mobile':'desktop'}-${dark?'dark':'light'}.png`,fullPage:true,animations:'disabled'});
      await search.fill('Persona Sintética');
      const trigger=page.getByRole('link',{name:'Ver ficha de Persona Sintética',exact:true});
      await trigger.click();
      const dialog=page.getByRole('dialog',{name:'Persona Sintética',exact:true});
      await expect(dialog.getByRole('heading',{name:'Información laboral',exact:true})).toBeVisible();
      await expect(dialog.getByRole('heading',{name:'Datos personales',exact:true})).toBeVisible();
      await page.screenshot({path:`test-results/roster-detail-${mobile?'mobile':'desktop'}-${dark?'dark':'light'}.png`,animations:'disabled'});
      await dialog.getByRole('button',{name:'Datos',exact:true}).click();
      await dialog.getByRole('textbox',{name:'Teléfono',exact:true}).fill('Borrador sin guardar');
      await Promise.all([page.waitForEvent('dialog').then(confirmation=>confirmation.dismiss()),dialog.getByRole('button',{name:'Cerrar ficha',exact:true}).click()]);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('textbox',{name:'Teléfono',exact:true})).toHaveValue('Borrador sin guardar');
      await Promise.all([page.waitForEvent('dialog').then(confirmation=>confirmation.accept()),page.keyboard.press('Escape')]);
      await expect(dialog).not.toBeVisible();
      await expect(search).toHaveValue('Persona Sintética');
      await expect(trigger).toBeFocused();
      await page.getByRole('button',{name:'Agregar empleado',exact:true}).click();
      const creation=page.getByRole('dialog',{name:'Agregar empleado',exact:true});
      await expect(creation.getByRole('form',{name:'Registrar empleado',exact:true})).toBeVisible();
      await creation.getByLabel('Nombre y apellido',{exact:false}).fill(`Alta sintética ${String(Date.now())}`);
      await creation.getByLabel('DNI',{exact:false}).fill(`ALTA-${String(Date.now())}`);
      await creation.getByRole('button',{name:'Guardar empleado',exact:true}).click();
      await expect(page.getByRole('dialog').getByRole('heading',{name:'Información laboral',exact:true})).toBeVisible();
      await page.getByRole('button',{name:'Cerrar ficha',exact:true}).click();
      await expect(search).toHaveValue('Persona Sintética');
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      expect(errors).toEqual([]);
    });
  }
}
