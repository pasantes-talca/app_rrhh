import { expect, test, type Page } from '@playwright/test';

async function login(page:Page, username:string) {
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(username);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

for(const username of ['synthetic','synthetic-hr','synthetic-admin','synthetic-manager','synthetic-dual']) {
  test(`${username}: checklist y calendario juntos, sin accesos rápidos`,async({page})=>{
    await login(page,username);
    const tools=page.locator('.dashboard-tools-grid');
    await expect(tools.getByRole('heading',{name:'Mi checklist',exact:true})).toBeVisible();
    await expect(tools.getByRole('heading',{name:'Calendario',exact:true})).toBeVisible();
    await expect(page.locator('.dashboard-calendar')).toHaveCount(1);
    await expect(page.getByRole('heading',{name:'Accesos rápidos',exact:true})).toHaveCount(0);
    await expect(page.locator('.quick-actions')).toHaveCount(0);
    const list=tools.locator('.rrhh-checklist');
    const calendar=tools.locator('.dashboard-calendar');
    const left=await list.boundingBox();
    const right=await calendar.boundingBox();
    if(!left||!right) throw new Error('Faltan las tarjetas del inicio');
    expect(right.x).toBeGreaterThanOrEqual(left.x+left.width);
    expect(Math.abs(left.y-right.y)).toBeLessThan(2);
    await list.getByLabel('Nueva tarea',{exact:true}).fill(`Recordatorio sintético ${username}`);
    await list.getByRole('button',{name:'Agregar',exact:true}).click();
    const row=list.locator('.checklist-item').filter({hasText:`Recordatorio sintético ${username}`});
    await expect(row).toBeVisible();
    await row.getByRole('button',{name:'Alternar tarea',exact:true}).click();
    await expect(row).toContainText('Completada');
    await page.reload();
    await expect(row).toContainText('Completada');
    await page.setViewportSize({width:390,height:844});
    await list.scrollIntoViewIfNeeded();
    const narrowLeft=await list.boundingBox();
    const narrowRight=await calendar.boundingBox();
    if(!narrowLeft||!narrowRight) throw new Error('Faltan las tarjetas en celular');
    expect(narrowRight.y).toBeGreaterThanOrEqual(narrowLeft.y+narrowLeft.height);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await page.getByRole('button',{name:'Activar modo oscuro',exact:true}).click();
    await expect(page.locator('.original-dashboard')).toHaveAttribute('data-theme','dark');
    await expect(page.getByRole('alert')).toHaveCount(0);
    page.once('dialog',dialog=>{void dialog.accept();});
    await row.getByRole('button',{name:'Eliminar tarea',exact:true}).click();
    await expect(row).toHaveCount(0);
  });
}

test('cada empleado mantiene su checklist privado',async({browser})=>{
  const ownerContext=await browser.newContext();
  const otherContext=await browser.newContext();
  try {
    const owner=await ownerContext.newPage();
    const other=await otherContext.newPage();
    await login(owner,'synthetic');
    await owner.getByLabel('Nueva tarea',{exact:true}).fill('Recordatorio privado del empleado');
    await owner.locator('.rrhh-checklist').getByRole('button',{name:'Agregar',exact:true}).click();
    await expect(owner.getByText('Recordatorio privado del empleado',{exact:true})).toBeVisible();
    await login(other,'synthetic-hr');
    await expect(other.getByRole('heading',{name:'Mi checklist',exact:true})).toBeVisible();
    await expect(other.getByText('Recordatorio privado del empleado',{exact:true})).toHaveCount(0);
    const response=await other.request.get('/api/v1/checklist');
    expect(response.status()).toBe(200);
    expect(await response.text()).not.toContain('Recordatorio privado del empleado');
  } finally {
    await ownerContext.close();
    await otherContext.close();
  }
});
