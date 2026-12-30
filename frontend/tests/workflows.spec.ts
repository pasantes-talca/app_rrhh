import { expect, test, type Page } from '@playwright/test';

async function login(page:Page,user:string) {
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(user);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test('cambios de perfil requieren revisión, conservan historial y funcionan en móvil',async({browser})=>{
  test.setTimeout(120000);
  const ownContext=await browser.newContext();
  const hrContext=await browser.newContext();
  const own=await ownContext.newPage();
  const hr=await hrContext.newPage();
  try {
    await login(hr,'synthetic-hr');
    await login(own,'synthetic');

    await own.goto('/perfil');
    const form=own.getByRole('form',{name:'Datos del empleado'});
    await form.getByLabel('Teléfono',{exact:true}).fill('555-SINTETICO');
    await form.getByLabel('Banco',{exact:true}).fill('Banco sintético aprobado');
    const submitted=own.waitForResponse(r=>r.url().endsWith('/api/v1/profile')&&r.request().method()==='PUT');
    await form.getByRole('button',{name:'Guardar cambios',exact:true}).click();
    expect((await submitted).status()).toBe(202);
    await form.getByRole('link',{name:'Ver solicitud y adjuntar respaldo',exact:true}).click();
    const profileId=new URL(own.url()).searchParams.get('tramite');
    await own.goto('/perfil');
    await expect(form.getByLabel('Teléfono',{exact:true})).not.toHaveValue('555-SINTETICO');
    await hr.goto('/notificaciones');
    await hr.getByRole('link').filter({hasText:'Actualización de datos personales'}).click();
    await expect(hr).toHaveURL(new RegExp('tramite='+String(profileId)));
    await expect(hr.getByRole('article',{name:'Detalle del trámite'})).toContainText('Banco sintético aprobado');
    const download=hr.waitForEvent('download');
    await hr.getByRole('link',{name:'Descargar constancia PDF',exact:true}).click();
    expect((await download).suggestedFilename()).toContain('.pdf');
    await hr.getByRole('button',{name:'Aprobar',exact:true}).click();
    await expect(hr.getByRole('article',{name:'Detalle del trámite'})).toContainText('Aprobada');
    await own.reload();
    await expect(form.getByLabel('Teléfono',{exact:true})).toHaveValue('555-SINTETICO');
    await expect(form.getByLabel('Banco',{exact:true})).toHaveValue('Banco sintético aprobado');
    await own.goto('/mis-solicitudes?tramite='+String(profileId));
    await expect(own.getByRole('article',{name:'Detalle del trámite'})).toContainText('Aprobada');
    await own.setViewportSize({width:390,height:844});
    await expect(own.locator('#appSidebar')).toHaveCSS('visibility','hidden');
    expect(await own.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await own.screenshot({path:'test-results/workflows-mobile.png',fullPage:true,animations:'disabled'});
    await own.getByRole('button',{name:'Activar modo oscuro',exact:true}).click();
    await own.screenshot({path:'test-results/workflows-mobile-dark.png',fullPage:true,animations:'disabled'});

    await own.goto('/manual-del-trabajador');
    await expect(own.getByRole('region',{name:'Lectura del manual'})).toBeVisible();
    await expect(own.getByRole('region',{name:'Acuse de lectura'})).toHaveCount(0);
    await hr.goto('/manual-del-trabajador');
    await expect(hr.getByRole('region',{name:'Acuse de lectura'})).toHaveCount(0);
  } finally {
    await ownContext.close();
    await hrContext.close();
  }
});

test('vacaciones conserva y descarga una constancia sin saltar la aprobación del supervisor',async({page})=>{
  await login(page,'synthetic');
  const csrf=await (await page.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
  const response=await page.request.post('/api/v1/vacations/requests',{data:{date_from:'2027-01-10',date_to:'2027-01-11'},headers:{'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'}});
  expect(response.status(),await response.text()).toBe(201);
  const item=await response.json() as {id:number};
  await page.goto('/vacaciones?vista=personal&referencia='+String(item.id));
  const row=page.locator(`[data-notification-record="${String(item.id)}"]`);
  const download=page.waitForEvent('download');
  await row.getByRole('button',{name:'Constancia PDF',exact:true}).click();
  expect((await download).suggestedFilename()).toBe(`vacaciones-${String(item.id)}.pdf`);
});

test('módulos retirados para todos, también por URL y desde Documentos',async({browser})=>{
  test.setTimeout(90000);
  for(const username of ['synthetic','synthetic-manager','synthetic-hr','synthetic-admin','synthetic-dual']) {
    const context=await browser.newContext();
    const page=await context.newPage();
    const moduleCalls:string[]=[];
    page.on('request',request=>{if(/\/api\/v1\/workflows\/(onboarding|requirements|project)/.test(request.url()))moduleCalls.push(request.url());});
    try {
      await login(page,username);
      await expect(page.locator('#appSidebar nav').getByRole('link',{name:'Legajo de ingreso',exact:true})).toHaveCount(0);
      await expect(page.locator('#appSidebar nav').getByRole('link',{name:'Indicadores del proyecto',exact:true})).toHaveCount(0);
      for(const path of ['/legajo-ingreso','/legajo-ingreso?vista=gestion&empleado=1','/requisitos-legajo','/indicadores-proyecto']) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByRole('heading',{name:/Buen día,/})).toBeVisible();
      }
      await page.goto('/documentos');
      await expect(page.getByRole('link',{name:'Seguimiento de requisitos de ingreso'})).toHaveCount(0);
      await expect(page.getByRole('link',{name:'Ver mis solicitudes'})).toHaveAttribute('href','/mis-solicitudes');
      if(['synthetic-hr','synthetic-admin','synthetic-dual'].includes(username)) {
        await page.goto('/empleados/1');
        await expect(page.getByRole('heading',{name:'Persona Sintética',exact:true})).toBeVisible();
        await expect(page.getByRole('link',{name:'Revisar legajo de ingreso'})).toHaveCount(0);
      }
      expect(moduleCalls).toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test('noticias y períodos del personal en calendario, con detalle privado y enlaces en móvil',async({browser})=>{
  test.setTimeout(90000);
  const hrContext=await browser.newContext();
  const ownContext=await browser.newContext();
  const hr=await hrContext.newPage();
  const own=await ownContext.newPage();
  try {
    const today=new Date();
    const next=new Date(today.getFullYear(),today.getMonth()+1,5);
    const first=`${String(next.getFullYear())}-${String(next.getMonth()+1).padStart(2,'0')}-05`;
    const last=first.slice(0,-2)+'06';
    await login(hr,'synthetic-hr');
    await hr.goto('/noticias');
    await hr.getByRole('button',{name:'Publicar noticia',exact:true}).click();
    await hr.getByLabel('Título',{exact:true}).fill('Noticia sintética en calendario');
    await hr.getByLabel('Contenido',{exact:true}).fill('Comunicado de prueba para todas las cuentas habilitadas.');
    await hr.getByRole('checkbox',{name:'Vincular a fecha importante',exact:true}).check();
    await hr.locator('input[type="date"]').fill(first);
    const published=hr.waitForResponse(r=>r.url().endsWith('/api/v1/news')&&r.request().method()==='POST');
    await hr.getByRole('button',{name:'Publicar',exact:true}).click();
    const publication=await published;
    expect(publication.status(),await publication.text()).toBe(201);
    const news=await publication.json() as {id:number};

    await login(own,'synthetic');
    const csrf=await (await own.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
    const headers={'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'};
    const vacationResponse=await own.request.post('/api/v1/vacations/requests',{data:{date_from:first,date_to:last},headers});
    expect(vacationResponse.status(),await vacationResponse.text()).toBe(201);
    const vacation=await vacationResponse.json() as {id:number};
    const types=await (await own.request.get('/api/v1/licenses/types')).json() as Array<{id:number;name:string}>;
    const type=types.find(item=>item.name==='Licencia sintética');
    if(!type)throw new Error('Falta tipo sintético de licencia');
    const leaveResponse=await own.request.post('/api/v1/licenses/upload',{multipart:{type_id:type.id,date_from:first,date_to:last,days:2,reason:'Motivo reservado que no debe estar en calendario'},headers});
    expect(leaveResponse.status(),await leaveResponse.text()).toBe(201);
    const leave=await leaveResponse.json() as {id:number};

    await hr.goto('/');
    await hr.getByRole('button',{name:new RegExp(`^${String(today.getDate())} de .+: \\d+ eventos$`)}).click();
    let detail=hr.getByRole('region',{name:'Eventos del día'});
    await detail.getByRole('link',{name:'Noticia sintética en calendario',exact:true}).click();
    await expect(hr).toHaveURL(new RegExp('/noticias\\?referencia='+String(news.id)));
    await expect(hr.locator(`[data-notification-record="${String(news.id)}"]`)).toContainText('Noticia sintética en calendario');

    await hr.goto('/');
    await hr.getByRole('button',{name:'Mes siguiente',exact:true}).click();
    await hr.getByRole('button',{name:/^5 de .+: \d+ eventos$/}).click();
    detail=hr.getByRole('region',{name:'Eventos del día'});
    await expect(detail).toContainText('Vacaciones · Pendiente');
    await expect(detail).toContainText('Licencia · Pendiente');
    await expect(detail).not.toContainText('Motivo reservado');
    await expect(hr.locator('.calendar-day[aria-pressed="true"] .vacation-dot')).toHaveCount(1);
    await expect(hr.locator('.calendar-day[aria-pressed="true"] .leave-dot')).toHaveCount(1);
    await hr.setViewportSize({width:390,height:844});
    await detail.scrollIntoViewIfNeeded();
    expect(await hr.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await hr.screenshot({path:'test-results/calendar-personnel-mobile.png',fullPage:true,animations:'disabled'});
    await hr.getByRole('button',{name:'Activar modo oscuro',exact:true}).click();
    await hr.screenshot({path:'test-results/calendar-personnel-mobile-dark.png',fullPage:true,animations:'disabled'});
    await detail.getByRole('link').filter({hasText:'Licencia · Pendiente'}).click();
    await expect(hr).toHaveURL(new RegExp('/licencias\\?referencia='+String(leave.id)));
    await expect(hr.locator(`[data-notification-record="${String(leave.id)}"]`)).toContainText('Persona Sintética');

    await hr.goto('/');
    await hr.getByRole('button',{name:'Mes siguiente',exact:true}).click();
    await hr.getByRole('button',{name:/^5 de .+: \d+ eventos$/}).click();
    await hr.getByRole('region',{name:'Eventos del día'}).getByRole('link').filter({hasText:'Vacaciones · Pendiente'}).click();
    await expect(hr).toHaveURL(new RegExp('/vacaciones\\?vista=gestion&referencia='+String(vacation.id)));
    await expect(hr.locator(`[data-notification-record="${String(vacation.id)}"]`)).toContainText('Persona Sintética');

    await own.goto('/');
    await own.getByRole('button',{name:'Mes siguiente',exact:true}).click();
    await own.getByRole('button',{name:/^5 de .+: \d+ eventos$/}).click();
    const publicDetail=own.getByRole('region',{name:'Eventos del día'});
    await expect(publicDetail).toContainText('Noticia sintética en calendario');
    await expect(publicDetail).not.toContainText('Vacaciones · Pendiente');
    await expect(publicDetail).not.toContainText('Licencia · Pendiente');
  } finally {
    await hrContext.close();
    await ownContext.close();
  }
});
