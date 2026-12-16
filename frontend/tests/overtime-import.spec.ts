import { expect,test } from '@playwright/test';

test('RRHH importa Veotime y recibe automáticamente las planillas sin duplicar la reimportación',async({page})=>{
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic-hr');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/horas-extra');
  await page.getByRole('button',{name:'Importación Veotime',exact:true}).click();
  const html='<table id="encabezado_print"><tr><td>Apellido y Nombre: Persona Sintética</td><td>CUIL:</td></tr><tr><td>Legajo: SYNTHETIC-1</td></tr></table>'+
    '<table id="result_table"><tr><td>Día</td><td>Fecha</td><td>Entradas</td><td>Salidas</td><td>Carga Hra.</td><td>Total Hs</td></tr>'+
    '<tr><td>Jue</td><td>26/11/26</td><td>08:00</td><td>19:00</td><td>09:00</td><td>11:00</td></tr></table>';
  const file={name:'veotime.xls',mimeType:'application/vnd.ms-excel',buffer:Buffer.from(html)};
  const downloaded=page.waitForEvent('download');
  await page.getByLabel('Importar Veotime',{exact:true}).setInputFiles(file);
  expect((await downloaded).suggestedFilename()).toBe('Planillas_horas_extra.zip');
  await expect(page.getByText('1 registros creados · 0 omitidos.')).toBeVisible();
  await expect(page.getByText('Importado',{exact:true})).toBeVisible();
  await expect(page.getByText(/Planillas generadas/)).toBeVisible();
  await page.getByLabel('Importar Veotime',{exact:true}).setInputFiles(file);
  await expect(page.getByText('0 registros creados · 1 omitidos.')).toBeVisible();
  const rows=await (await page.request.get('/api/v1/overtime')).json() as {items:unknown[]};
  expect(rows.items).toHaveLength(1);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
  await page.screenshot({path:'test-results/overtime-veotime-mobile.png',fullPage:true,animations:'disabled'});
});
