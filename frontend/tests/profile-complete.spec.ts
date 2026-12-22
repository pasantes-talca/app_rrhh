import { expect, test, type Page } from '@playwright/test';

async function login(page:Page,username:string) {
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(username);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test('perfil completa vacíos y solicita correcciones a RRHH sin desbloquear datos, también en móvil',async({browser})=>{
  test.setTimeout(90000);
  const ownContext=await browser.newContext();
  const hrContext=await browser.newContext();
  const own=await ownContext.newPage();
  const hr=await hrContext.newPage();
  try {
    await login(own,'synthetic');
    await own.goto('/perfil');
    const form=own.getByRole('form',{name:'Datos del empleado'});
    await expect(form.getByLabel('Banco',{exact:true})).toBeVisible();
    await expect(form.locator('input, select, textarea')).toHaveCount(86);
    await expect(form.getByLabel('Número de tarjeta',{exact:true})).toHaveCount(0);
    await expect(form.getByLabel('ID de ficha',{exact:true})).toHaveAttribute('readonly','');
    await expect(form.getByLabel('Supervisor',{exact:true})).toHaveAttribute('readonly','');
    await expect(form.getByLabel('Supervisor (texto de origen)',{exact:true})).toHaveAttribute('readonly','');
    await expect(form.getByRole('combobox',{name:'Supervisor',exact:true})).toHaveCount(0);
    await form.getByLabel('Banco',{exact:true}).fill('Banco de prueba completo');
    await form.getByLabel('Nombre del contacto de emergencia',{exact:true}).fill('Contacto de prueba');
    await expect(form.getByLabel('Plaza / ciudad',{exact:true})).toHaveValue('Mendoza');
    await expect(form.getByLabel('Plaza / ciudad',{exact:true})).toHaveAttribute('readonly','');
    const saved=own.waitForResponse(r=>r.url().endsWith('/api/v1/profile') && r.request().method()==='PUT');
    await form.getByRole('button',{name:'Guardar cambios',exact:true}).click();
    expect((await saved).status()).toBe(200);
    await own.reload();
    await expect(form.getByLabel('Banco',{exact:true})).toHaveValue('Banco de prueba completo');
    await expect(form.getByLabel('Plaza / ciudad',{exact:true})).toHaveValue('Mendoza');
    await expect(form.getByLabel('Banco',{exact:true})).toHaveAttribute('readonly','');
    await expect(form.getByLabel('Nombre y apellido',{exact:true})).toHaveAttribute('readonly','');
    await own.getByText('Solicitar cambio a RRHH',{exact:true}).click();
    const correction=own.getByRole('form',{name:'Solicitud de corrección de datos'});
    await correction.getByLabel('Dato a corregir').selectOption('employee_data.banco');
    await correction.getByLabel('Nuevo valor propuesto').fill('Banco de prueba actualizado');
    await correction.getByLabel('Motivo del cambio').fill('Actualización de cuenta bancaria');
    const sent=own.waitForResponse(r=>r.url().endsWith('/api/v1/profile/change-request'));
    await correction.getByRole('button',{name:'Enviar solicitud de cambio'}).click();
    const response=await sent;
    expect(response.status()).toBe(201);
    const item=await response.json() as {id:number};
    await expect(correction.getByRole('status')).toContainText('Tu dato actual sigue sin cambios');
    await expect(form.getByLabel('Banco',{exact:true})).toHaveValue('Banco de prueba completo');
    await own.setViewportSize({width:390,height:844});
    await form.getByLabel('Banco',{exact:true}).scrollIntoViewIfNeeded();
    expect(await own.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await own.screenshot({path:'test-results/profile-complete-mobile.png',fullPage:true});
    await login(hr,'synthetic-hr');
    await hr.goto('/notificaciones');
    const notice=hr.getByRole('link').filter({hasText:'Solicitud de corrección de datos'});
    await expect(notice).toBeVisible();
    await notice.click();
    await expect(hr).toHaveURL(new RegExp('tramite='+String(item.id)));
    const detail=hr.getByRole('article',{name:'Detalle del trámite'});
    await expect(detail).toContainText('Banco de prueba completo');
    await expect(detail).toContainText('Banco de prueba actualizado');
    await expect(detail).toContainText('Actualización de cuenta bancaria');
    await hr.getByRole('button',{name:'Aprobar',exact:true}).click();
    await expect(detail).toContainText('Aprobada');
    await own.reload();
    await expect(form.getByLabel('Banco',{exact:true})).toHaveValue('Banco de prueba actualizado');
    await expect(form.getByLabel('Banco',{exact:true})).toHaveAttribute('readonly','');
    await own.goto('/notificaciones');
    await expect(own.getByText('Cambio de datos de un empleado',{exact:true})).toHaveCount(0);
  } finally {
    await ownContext.close();
    await hrContext.close();
  }
});
