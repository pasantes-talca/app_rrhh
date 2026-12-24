import {expect,test} from '@playwright/test';

for(const theme of ['light','dark']){
  for(const count of [1,12,100]){
    test(`contador ${String(count)} en modo ${theme}`,async({page})=>{
      await page.setViewportSize({width:count===12?390:1366,height:844});
      await page.addInitScript(value=>{localStorage.setItem('talca-theme',value);},theme);
      await page.route('**/api/v1/**',async route=>{
        const path=new URL(route.request().url()).pathname;
        await route.fulfill({json:path==='/api/v1/auth/me'?{
          id:1,username:'synthetic-badge',display_name:'Persona de prueba',role:'empleado',roles:['empleado'],
          employee_id:1,employee2_id:null,must_change_password:false,permissions:[],can_publish_news:false,
        }:path==='/api/v1/notifications'?Array.from({length:count},(_,index)=>({
          id:index+1,title:'Aviso',message:'Mensaje de prueba',kind:'general',read:false,created_at:'2026-12-23T12:00:00Z',
        })):[]});
      });
      await page.goto('/noticias');
      const button=page.getByRole('button',{name:`Notificaciones: ${String(count)} sin leer`,exact:true});
      const badge=button.locator('.notification-badge');
      await expect(badge).toHaveText(count<100?String(count):'99+');
      await expect(badge).toHaveCSS('font-size','11px');
      await expect(badge).toHaveCSS('line-height','11px');
      const box=await badge.boundingBox();
      const target=await button.boundingBox();
      const avatar=await page.locator('.user-avatar').boundingBox();
      expect(box).not.toBeNull();
      expect(target?.width).toBe(44);
      expect(box?.height).toBe(20);
      expect(box?.width).toBeGreaterThanOrEqual(20);
      expect((box?.x??0)+(box?.width??0)).toBeLessThan(avatar?.x??0);
      // El texto debe quedar centrado dentro de la insignia, sin recortarse.
      const geometry=await badge.evaluate(element=>{
        const range=document.createRange();range.selectNodeContents(element);
        const text=range.getBoundingClientRect(),rect=element.getBoundingClientRect();
        return {dx:Math.abs(text.x+text.width/2-rect.x-rect.width/2),fits:text.width<=rect.width-4};
      });
      expect(geometry.dx).toBeLessThan(1);
      expect(geometry.fits).toBe(true);
      await page.screenshot({path:`test-results/notification-badge-${theme}-${String(count)}.png`,animations:'disabled'});
      await button.click();
      await expect(button).toHaveAttribute('aria-expanded','true');
      await expect(page.locator('.notification-dropdown')).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    });
  }
}
