import { expect, test, type Page } from '@playwright/test';

async function login(page:Page,username:string) {
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(username);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test('perfil completo guarda y avisa a RRHH antes/después, sin desbordes móviles',async({browser})=>{
  const ownContext=await browser.newContext();
  const hrContext=await browser.newContext();
  const own=await ownContext.newPage();
  const hr=await hrContext.newPage();
  try {
    await login(own,'synthetic');
    await own.goto('/perfil');
    const form=own.getByRole('form',{name:'Datos del empleado'});
    await expect(form.getByLabel('Banco',{exact:true})).toBeVisible();
    await expect(form.locator('input, select, textarea')).toHaveCount(87);
    await expect(form.getByLabel('ID de ficha',{exact:true})).toHaveAttribute('readonly','');
    await form.getByLabel('Banco',{exact:true}).fill('Banco de prueba completo');
    await form.getByLabel('Nombre del contacto de emergencia',{exact:true}).fill('Contacto de prueba');
    await form.getByLabel('Plaza / ciudad',{exact:true}).fill('Salta');
    const saved=own.waitForResponse(r=>r.url().endsWith('/api/v1/profile') && r.request().method()==='PUT');
    await form.getByRole('button',{name:'Guardar cambios',exact:true}).click();
    expect((await saved).status()).toBe(200);
    await own.reload();
    await expect(form.getByLabel('Banco',{exact:true})).toHaveValue('Banco de prueba completo');
    await expect(form.getByLabel('Plaza / ciudad',{exact:true})).toHaveValue('Salta');
    await form.getByLabel('Banco',{exact:true}).fill('Banco de prueba actualizado');
    await form.getByRole('button',{name:'Guardar cambios',exact:true}).click();
    await expect(form.getByRole('status')).toContainText('Datos guardados correctamente');
    await own.setViewportSize({width:390,height:844});
    await form.getByLabel('Banco',{exact:true}).scrollIntoViewIfNeeded();
    expect(await own.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await own.screenshot({path:'test-results/profile-complete-mobile.png',fullPage:true});
    await login(hr,'synthetic-hr');
    await hr.goto('/notificaciones');
    const notice=hr.getByRole('link').filter({hasText:'Banco [banco]: «Banco de prueba completo» → «Banco de prueba actualizado»'});
    await expect(notice).toContainText('Persona Sintética');
    await expect(notice).not.toContainText('Contraseña');
    await notice.click();
    await expect(hr).toHaveURL(/\/empleados\/1$/);
    await own.goto('/notificaciones');
    await expect(own.getByText('Cambio de datos de un empleado',{exact:true})).toHaveCount(0);
  } finally {
    await ownContext.close();
    await hrContext.close();
  }
});
