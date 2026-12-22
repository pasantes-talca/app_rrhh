import { expect, test } from '@playwright/test';

for (const mobile of [false,true]) test.describe(mobile?'Selectores en celular':'Selectores en escritorio',()=>{
  test.use({viewport:mobile?{width:390,height:844}:{width:1280,height:900},hasTouch:mobile,isMobile:mobile});
  test('busca, selecciona valores existentes y conserva los campos del formulario',async({page})=>{
    const failures:string[]=[];
    page.on('pageerror',error=>failures.push(error.message));
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill('synthetic-hr');
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/empleados');
    await page.getByRole('button',{name:'Agregar empleado',exact:true}).click();
    const form=page.getByRole('article',{name:'Agregar empleado',exact:true});
    const company=form.getByLabel('Empresa',{exact:true});
    await expect(company).toBeEnabled();
    if(mobile)await company.tap();else await company.click();
    const search=page.getByRole('combobox',{name:'Buscar opciones de Empresa'});
    await expect(search).toBeFocused();
    await search.fill('oEs');
    await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
    await expect(page.getByRole('listbox').getByRole('option',{name:'Oeste',exact:true})).toBeVisible();
    const popup=page.locator('.searchable-select-popup');
    const bounds=await popup.boundingBox();
    if(!bounds)throw new Error('No se abrió el buscador');
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x+bounds.width).toBeLessThanOrEqual(mobile?390:1280);
    await page.screenshot({path:`test-results/searchable-select-${mobile?'mobile':'desktop'}.png`,fullPage:false});
    if(mobile)await page.getByRole('option',{name:'Oeste',exact:true}).tap();
    else await search.press('Enter');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(company.locator('option:checked')).toHaveText('Oeste');
    await expect(company).toBeFocused();

    // Typing a new name never replaces the saved option without a selection.
    await company.press('g');
    await expect(search).toHaveValue('g');
    await expect(page.getByText('No hay opciones que coincidan.')).toBeVisible();
    await search.press('Escape');
    await expect(company.locator('option:checked')).toHaveText('Oeste');
    await company.press('ArrowDown');
    await search.fill('oels');
    await search.press('Tab');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await expect(form.getByLabel('Sector',{exact:true})).toBeFocused();
    await expect(company.locator('option:checked')).toHaveText('Oeste');
    const value=await company.evaluate(select=>{
      if(!(select instanceof HTMLSelectElement)||!select.form)throw new Error('Falta el selector nativo');
      return {value:select.value,submitted:new FormData(select.form).get('empresa_id')};
    });
    expect(value.submitted).toBe(value.value);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    expect(failures).toEqual([]);
  });
});
