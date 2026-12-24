import {expect,test,type Page} from '@playwright/test';

async function show(page:Page,role='administrador',theme='dark'){
  await page.addInitScript(value=>{localStorage.setItem('talca-theme',value);},theme);
  await page.route('**/api/v1/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    await route.fulfill({json:path==='/api/v1/auth/me'?{
      id:1,username:'synthetic-sidebar',display_name:'Persona de prueba',role,roles:[role],
      employee_id:1,employee2_id:null,must_change_password:false,permissions:[],can_publish_news:false,
    }:[]});
  });
  await page.goto('/noticias');
  await expect(page.getByRole('heading',{name:'Noticias',exact:true})).toBeVisible();
  await expect(page.locator('#appSidebar').getByRole('link',{name:'Noticias',exact:true,includeHidden:true})).toHaveCount(1);
  // Contenido sintético largo, sin modificar datos ni depender de la BD.
  await page.locator('main').evaluate(element=>{element.style.minHeight='3200px';});
}

async function sidebarFillsViewport(page:Page){
  const box=await page.locator('#appSidebar').boundingBox();
  expect(box).not.toBeNull();
  expect(box?.y).toBeCloseTo(0,0);
  expect(box?.height).toBeCloseTo(page.viewportSize()?.height??0,0);
  const footer=await page.locator('.sidebar-footer').boundingBox();
  expect(footer).not.toBeNull();
  expect((footer?.y??-1)).toBeGreaterThanOrEqual(0);
  expect((footer?.y??0)+(footer?.height??0)).toBeLessThanOrEqual(page.viewportSize()?.height??0);
}

for(const theme of ['light','dark']){
  test(`barra lateral permanece completa al desplazar la página en modo ${theme}`,async({page})=>{
    await page.setViewportSize({width:1440,height:900});
    await show(page,'administrador',theme);
    for(const top of [0,900,2100,9999]){
      await page.evaluate(value=>{window.scrollTo({top:value,behavior:'instant'});},top);
      await sidebarFillsViewport(page);
      await expect(page.locator('.sidebar-footer').getByRole('link',{name:'Mi perfil',exact:true})).toBeInViewport();
      await expect(page.locator('.sidebar-footer').getByRole('button',{name:'Cerrar sesión',exact:true})).toBeInViewport();
    }
    await page.screenshot({path:`test-results/sidebar-scroll-${theme}.png`,animations:'disabled'});
  });
}

test('pantalla baja: solo se desplazan las opciones, con perfil y sesión siempre accesibles',async({page})=>{
  await page.setViewportSize({width:1366,height:520});
  await show(page);
  await page.evaluate(()=>{window.scrollTo({top:1200,behavior:'instant'});});
  await sidebarFillsViewport(page);
  const nav=page.locator('#appSidebar nav');
  expect(await nav.evaluate(element=>element.scrollHeight>element.clientHeight)).toBe(true);
  const footerBefore=await page.locator('.sidebar-footer').boundingBox();
  await nav.getByRole('link',{name:'Administración',exact:true}).focus();
  await expect(nav.getByRole('link',{name:'Administración',exact:true})).toBeInViewport();
  expect(await nav.evaluate(element=>element.scrollTop)).toBeGreaterThan(0);
  await sidebarFillsViewport(page);
  expect(await page.locator('.sidebar-footer').boundingBox()).toEqual(footerBefore);
  const scrollBefore=await page.evaluate(()=>scrollY);
  await nav.hover();
  await page.mouse.wheel(0,2000);
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(scrollBefore);
  await page.screenshot({path:'test-results/sidebar-short-height.png',animations:'disabled'});
});

test('celular: menú fijo al abrirlo con la página desplazada y opciones accesibles',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await show(page);
  await page.evaluate(()=>{window.scrollTo({top:1600,behavior:'instant'});});
  await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
  await expect(page.locator('#appSidebar')).toHaveCSS('transform','none');
  await sidebarFillsViewport(page);
  expect(await page.locator('#appSidebar').evaluate(element=>getComputedStyle(element).position)).toBe('fixed');
  await page.locator('#appSidebar nav').getByRole('link',{name:'Administración',exact:true}).focus();
  await sidebarFillsViewport(page);
  await page.screenshot({path:'test-results/sidebar-mobile-scroll.png',animations:'disabled'});
  await page.getByRole('button',{name:'Cerrar menú lateral',exact:true}).click();
  await expect(page.locator('#appSidebar')).not.toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
  await page.locator('.sidebar-footer').getByRole('link',{name:'Mi perfil',exact:true}).click();
  await expect(page).toHaveURL(/\/perfil$/);
  await expect(page.locator('#appSidebar')).not.toBeVisible();
});
