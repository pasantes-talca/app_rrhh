import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {expect,test} from '@playwright/test';

const execute=promisify(execFile);
const python=fileURLToPath(new URL(process.platform==='win32'?'../../backend/.venv/Scripts/python.exe':'../../backend/.venv/bin/python',import.meta.url));

for(const [username,width,manual] of [['synthetic-hr',390,true],['synthetic-admin',1280,false]] as const){
  test(`${username} elige empleados y columnas antes de descargar Nómina`,async({page})=>{
    await page.setViewportSize({width,height:900});
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill(username);
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/nomina');
    await page.getByRole('button',{name:'Descargar Excel',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Descargar nómina en Excel'});
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('checkbox',{name:'CBU',exact:true})).not.toBeChecked();
    await expect(dialog.getByRole('checkbox',{name:'Estado de salud',exact:true})).not.toBeChecked();
    await dialog.getByRole('button',{name:'Desmarcar todos',exact:true}).click();
    await expect(dialog.getByRole('button',{name:'Descargar Excel',exact:true})).toBeDisabled();
    await dialog.getByRole('checkbox',{name:'Nombre y apellido',exact:true}).check();
    await dialog.getByRole('checkbox',{name:'Legajo',exact:true}).check();
    if(manual){
      await dialog.getByRole('radio',{name:/Elegir empleados/}).check();
      await expect(dialog.getByRole('button',{name:'Descargar Excel',exact:true})).toBeDisabled();
      await dialog.getByRole('checkbox',{name:/^Persona Sintética/}).check();
      await expect(dialog.getByText('1 seleccionados',{exact:true})).toBeVisible();
    }
    expect(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);
    await dialog.getByRole('radio',{name:/Todos los empleados filtrados/}).scrollIntoViewIfNeeded();
    await page.screenshot({path:`test-results/roster-export-${username}.png`,fullPage:true});
    const downloadPromise=page.waitForEvent('download');
    const responsePromise=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/v1/employees/export');
    await dialog.getByRole('button',{name:'Descargar Excel',exact:true}).click();
    const [download,response]=await Promise.all([downloadPromise,responsePromise]);
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('private, no-store');
    expect(download.suggestedFilename()).toBe('nomina.xlsx');
    const path=await download.path();
    if(!path)throw new Error('No se generó el Excel de nómina');
    const script='import json,sys; from io import BytesIO; from pathlib import Path; from openpyxl import load_workbook; w=load_workbook(BytesIO(Path(sys.argv[1]).read_bytes())); print(json.dumps(list(w.active.values),ensure_ascii=True)); w.close()';
    const output=await execute(python,['-c',script,path],{windowsHide:true});
    const rows=JSON.parse(output.stdout) as (string|null)[][];
    expect(rows[0]).toEqual(['Nombre y apellido','Legajo']);
    expect(rows).toHaveLength(manual?2:3);
    if(manual)expect(rows[1]).toEqual(['Persona Sintética','SYNTHETIC-1']);
    await expect(dialog.getByText('Excel descargado.',{exact:true})).toBeVisible();
    await dialog.getByRole('button',{name:'Cerrar',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Descargar Excel',exact:true})).toBeFocused();
  });
}

test('un empleado no puede descargar nómina ni consultar sus campos de exportación',async({page})=>{
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill('synthetic');
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/nomina');
  await expect(page.getByRole('button',{name:'Descargar Excel',exact:true})).toHaveCount(0);
  expect((await page.request.get('/api/v1/employees/export/options')).status()).toBe(403);
});
