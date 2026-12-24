import {expect,test,type Page} from '@playwright/test';

async function login(page:Page,user='synthetic-hr'){
  await page.goto('/login');
  await page.getByLabel('Usuario',{exact:true}).fill(user);
  await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
  await page.getByRole('button',{name:'Ingresar',exact:true}).click();
  await expect(page).toHaveURL(/\/$/);
}

test('menú usable con hover, clic y teclado; volver y cerrar sesión',async({page})=>{
  await login(page);
  await page.getByRole('link',{name:'Nómina',exact:true}).click();
  await expect(page).toHaveURL(/\/nomina$/);
  const trigger=page.getByRole('button',{name:'Menú de usuario'});
  await trigger.hover();
  const profile=page.locator('#account-actions').getByRole('link',{name:'Mi perfil',exact:true});
  await expect(profile).toBeVisible();
  await profile.hover();
  const hover=await profile.evaluate(element=>({color:getComputedStyle(element).color,cursor:getComputedStyle(element).cursor,outline:getComputedStyle(element).outlineStyle}));
  expect(hover.cursor).toBe('pointer');
  expect(hover.outline).toBe('solid');
  await page.screenshot({path:'test-results/account-menu-hover.png',animations:'disabled'});
  await profile.click();
  await expect(page).toHaveURL(/\/perfil$/);
  await expect(page.locator('#account-actions')).toHaveCount(0);
  await page.getByRole('button',{name:'Volver a la pantalla anterior'}).click();
  await expect(page).toHaveURL(/\/nomina$/);
  await trigger.click();
  await expect(page.locator('#account-actions')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded','false');
  await page.keyboard.press('Enter');
  await expect(profile).toBeVisible();
  await page.locator('#account-actions').getByRole('button',{name:'Cerrar sesión',exact:true}).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('cuenta de RRHH sin ficha no ve los avisos de vinculación en licencias ni vacaciones',async({page})=>{
  await login(page);
  for(const [url,title] of [['/licencias','Mis licencias'],['/vacaciones','Mis vacaciones']]){
    await page.goto(url);
    await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
    await expect(page.getByText(/RRHH debe vincular tu cuenta/)).toHaveCount(0);
  }
  await page.setViewportSize({width:390,height:844});
  await expect(page.getByRole('button',{name:'Volver a la pantalla anterior'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
});

test('fechas de noviembre y diciembre bloqueadas visualmente y en el servidor',async({page})=>{
  await login(page,'synthetic');
  await page.goto('/vacaciones');
  await page.getByRole('button',{name:'Solicitar mis vacaciones',exact:true}).click();
  await page.getByLabel('Desde',{exact:true}).fill('2027-10-31');
  await page.getByLabel('Hasta',{exact:true}).fill('2027-11-02');
  await expect(page.getByRole('alert')).toContainText('El período incluye días de noviembre o diciembre');
  await expect(page.getByRole('button',{name:'Enviar solicitud',exact:true})).toBeDisabled();
  await page.screenshot({path:'test-results/vacation-closed-months.png',fullPage:true,animations:'disabled'});
  const denied=await page.evaluate(async()=>{
    const csrf=await (await fetch('/api/v1/auth/csrf')).json() as {csrf_token:string};
    const response=await fetch('/api/v1/vacations/requests',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf.csrf_token},body:JSON.stringify({date_from:'2027-11-01',date_to:'2027-11-02'})});
    return {status:response.status,body:await response.text()};
  });
  expect(denied.status).toBe(400);
  expect(denied.body).toContain('noviembre o diciembre');
  await page.getByLabel('Desde',{exact:true}).fill('2028-01-01');
  await page.getByLabel('Hasta',{exact:true}).fill('2028-01-02');
  await expect(page.getByRole('button',{name:'Enviar solicitud',exact:true})).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
