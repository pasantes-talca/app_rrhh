import {expect,test} from '@playwright/test';

for(const width of [1280,390]){
  test(`Nómina combina estado, empresa y plaza en ${width.toString()}px`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill('synthetic-hr');
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/nomina');
    const filters=page.getByRole('group',{name:'Filtros de nómina',exact:true});
    await expect(filters.getByText('Estado',{exact:true})).toBeVisible();
    await expect(filters.getByText('Empresa',{exact:true})).toBeVisible();
    await expect(filters.getByText('Plaza',{exact:true})).toBeVisible();
    const person=page.getByRole('link',{name:'Persona Sintética',exact:true});
    await expect(person).toBeVisible();
    await filters.getByLabel('Filtrar por empresas',{exact:true}).click();
    await filters.getByRole('checkbox',{name:'Oeste',exact:true}).check();
    await filters.getByRole('button',{name:'Listo',exact:true}).click();
    await filters.getByLabel('Filtrar por plazas',{exact:true}).click();
    await filters.getByRole('checkbox',{name:'Salta',exact:true}).check();
    await expect(person).toHaveCount(0);
    await expect(page.getByText('No encontramos empleados',{exact:true})).toBeVisible();
    await filters.getByRole('checkbox',{name:'Mendoza',exact:true}).check();
    await filters.getByRole('button',{name:'Listo, plazas',exact:true}).click();
    await expect(person).toBeVisible();
    await filters.getByRole('combobox',{name:'Estado laboral',exact:true}).selectOption('Activo');
    await expect(person).toBeVisible();
    await filters.getByRole('combobox',{name:'Estado laboral',exact:true}).selectOption('Inactivo');
    await expect(person).toHaveCount(0);
    await expect(page.getByText('No encontramos empleados',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Limpiar filtros',exact:true}).click();
    await expect(person).toBeVisible();
    await expect(filters.getByRole('combobox',{name:'Estado laboral',exact:true})).toHaveValue('');
    await expect(filters.getByLabel('Filtrar por empresas',{exact:true})).toContainText('Todas las empresas');
    await expect(filters.getByLabel('Filtrar por plazas',{exact:true})).toContainText('Todas las plazas');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await page.screenshot({path:`test-results/roster-filters-${width.toString()}.png`,fullPage:true});
  });
}
