import {expect,test} from '@playwright/test';

for(const theme of ['light','dark'])for(const mobile of [false,true]){
  test(`campana e historial ${theme} ${mobile?'celular':'escritorio'}`,async({page})=>{
    await page.setViewportSize({width:mobile?390:1440,height:900});
    await page.addInitScript(value=>{localStorage.setItem('talca-theme',value);},theme);
    let rows=Array.from({length:25},(_,index)=>({id:index+1,title:index===0?'Vacaciones aprobadas':index===1?'Nuevo documento disponible':index===2?'Nueva noticia de la empresa':`Aviso anterior ${String(index+1)}`,
      message:index===0?'Tu solicitud de vacaciones fue aprobada por RRHH. Podés consultar las fechas y el estado de la solicitud.':index===1?'RRHH compartió un documento en tu legajo. Ingresá para verlo.':'Consultá las novedades y comunicaciones de Talca.',
      kind:index===0?'vacaciones':index===1?'documento':'noticia',read:index>=3,hidden_in_bell:false,
      created_at:'2026-12-23T12:00:00Z',target_url:'/noticias',target_label:'Ver detalle'}));
    const deleted:string[]=[];
    await page.route('**/api/v1/**',async route=>{
      const request=route.request(),url=new URL(request.url()),path=url.pathname;
      if(path==='/api/v1/auth/csrf'){await route.fulfill({json:{csrf_token:'synthetic-only'}});return;}
      if(request.method()==='DELETE')deleted.push(path);
      if(path==='/api/v1/auth/me'){
        await route.fulfill({json:{id:1,username:'synthetic-notices',display_name:'Persona de prueba',role:'empleado',roles:['empleado'],
          employee_id:1,employee2_id:null,must_change_password:false,permissions:[],can_publish_news:false}});return;
      }
      if(path==='/api/v1/notifications/history'){
        const state=url.searchParams.get('state')??'all',pageNumber=Number(url.searchParams.get('page')??1);
        const selected=rows.filter(item=>state==='all'||item.read===(state==='read'));
        await route.fulfill({json:{items:selected.slice((pageNumber-1)*20,pageNumber*20),page:pageNumber,page_size:20,count:selected.length,unread_count:rows.filter(item=>!item.read).length}});return;
      }
      if(path==='/api/v1/notifications'){
        await route.fulfill({json:rows.filter(item=>!item.hidden_in_bell)});return;
      }
      const action=/\/notifications\/(\d+)\/(read|dismiss|restore)$/.exec(path);
      if(action&&request.method()==='POST'){
        rows=rows.map(item=>item.id===Number(action[1])?{...item,...(action[2]==='read'?{read:true}:{hidden_in_bell:action[2]==='dismiss'})}:item);
        await route.fulfill({status:204});return;
      }
      if(path==='/api/v1/notifications/read-all'){
        rows=rows.map(item=>({...item,read:true}));await route.fulfill({status:204});return;
      }
      await route.fulfill({json:[]});
    });
    await page.goto('/noticias');
    const bell=page.getByRole('button',{name:'Notificaciones: 3 sin leer',exact:true});
    await bell.click();
    const panel=page.getByRole('region',{name:'Notificaciones recientes'});
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('article',{name:'Vacaciones aprobadas',exact:true})).toBeVisible();
    const box=await panel.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x??0)+(box?.width??0)).toBeLessThanOrEqual(mobile?390:1440);
    expect((box?.y??0)+(box?.height??0)).toBeLessThanOrEqual(900);
    if(mobile){
      const footer=await panel.locator('.notice-footer').boundingBox();
      const install=await page.getByRole('button',{name:'Instalar aplicación',exact:true}).boundingBox();
      if(footer&&install)expect(footer.y+footer.height).toBeLessThanOrEqual(install.y);
    }
    await page.screenshot({path:`test-results/notifications-bell-${theme}-${mobile?'mobile':'desktop'}.png`,animations:'disabled'});
    await panel.getByRole('button',{name:'Marcar como leída: Vacaciones aprobadas',exact:true}).click();
    await expect(page.getByRole('button',{name:'Notificaciones: 2 sin leer',exact:true})).toBeVisible();
    await expect(panel.getByRole('article',{name:'Vacaciones aprobadas',exact:true})).toContainText('Leída');
    await panel.getByRole('button',{name:'Quitar de la campanita: Vacaciones aprobadas',exact:true}).click();
    await expect(panel.getByRole('article',{name:'Vacaciones aprobadas',exact:true})).toHaveCount(0);
    await expect(panel.getByRole('status')).toContainText('Sigue en tu historial');
    await page.reload();
    await page.getByRole('button',{name:'Notificaciones: 2 sin leer',exact:true}).click();
    await expect(panel.getByRole('article',{name:'Vacaciones aprobadas',exact:true})).toHaveCount(0);
    await panel.getByRole('link',{name:'Ver historial completo',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Historial de notificaciones',exact:true})).toBeVisible();
    const history=page.getByRole('article',{name:'Vacaciones aprobadas',exact:true});
    await expect(history).toContainText('Quitada de la campanita');
    await expect(history).toContainText('Tu solicitud de vacaciones fue aprobada');
    await page.screenshot({path:`test-results/notifications-history-${theme}-${mobile?'mobile':'desktop'}.png`,animations:'disabled'});
    await page.getByRole('button',{name:'Siguiente',exact:true}).click();
    await expect(page.getByText('Página 2 de 2',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Sin leer',exact:true}).click();
    await expect(page.getByRole('article',{name:'Vacaciones aprobadas',exact:true})).toHaveCount(0);
    await expect(page.getByText('Página 1 de 1',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Todas',exact:true}).click();
    await history.getByRole('button',{name:'Volver a mostrar en la campanita: Vacaciones aprobadas',exact:true}).click();
    await expect(history.getByText('Quitada de la campanita',{exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'Notificaciones: 2 sin leer',exact:true}).click();
    await expect(panel.getByRole('article',{name:'Vacaciones aprobadas',exact:true})).toBeVisible();
    await panel.getByRole('button',{name:'Marcar todas como leídas',exact:true}).click();
    await expect(page.getByRole('button',{name:'Notificaciones: 0 sin leer',exact:true})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(deleted).toEqual([]);
    expect(rows).toHaveLength(25);
  });
}
