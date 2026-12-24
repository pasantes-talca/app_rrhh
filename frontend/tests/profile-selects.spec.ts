import {expect,test} from '@playwright/test';

for(const mobile of [false,true]){
  test(`listas del perfil y correcciones ${mobile?'en celular':'en escritorio'}`,async({page})=>{
    await page.setViewportSize({width:mobile?390:1366,height:900});
    const profile={
      username:'synthetic-profile',display_name:'Persona de prueba',email:'persona@example.invalid',has_photo:false,
      employee_id:1,source_employee2:false,phone:null,birth_date:null,gender:'Femenino',address:null,province:null,
      postal_code:null,driver_license:null,document_number:'TEST-1',cuil:null,employee_number:'1',company_id:1,
      sector_id:1,position_id:null,supervisor_id:2,schedule_id:null,workday_hours:null,start_date:null,
      employee_state:'Activo',employee_data:{},
    };
    await page.route('**/api/v1/**',async route=>{
      const path=new URL(route.request().url()).pathname;
      const data=path==='/api/v1/auth/me'?{
        id:1,username:profile.username,display_name:profile.display_name,role:'empleado',roles:['empleado'],
        employee_id:1,employee2_id:null,must_change_password:false,permissions:[],can_publish_news:false,
      }:path==='/api/v1/profile'?profile:path==='/api/v1/profile/catalogs'?{
        companies:[{id:1,name:'Oeste'},{id:2,name:'Otra empresa'}],sectors:[{id:1,name:'Sector de prueba'},{id:2,name:'Compras'}],
        positions:[{id:1,name:'Operario'},{id:2,name:'Analista'}],schedules:[{id:1,name:'Jornada completa'},{id:2,name:'Media jornada'}],
        supervisors:[{id:2,name:'Supervisora de prueba'}],employee_fields:[],
      }:[];
      await route.fulfill({json:data});
    });
    await page.goto('/perfil');
    const form=page.getByRole('form',{name:'Datos del empleado'});
    const position=form.getByRole('combobox',{name:'Puesto',exact:true});
    await position.click();
    await page.getByRole('combobox',{name:'Buscar opciones de Puesto',exact:true}).fill('anali');
    await page.getByRole('listbox').getByRole('option',{name:'Analista',exact:true}).click();
    await expect(position).toHaveValue('2');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    const schedule=form.getByRole('combobox',{name:'Jornada',exact:true});
    await schedule.click();
    const search=page.getByRole('combobox',{name:'Buscar opciones de Jornada',exact:true});
    await search.fill('media');
    await search.press('Enter');
    await expect(schedule).toHaveValue('2');
    const sector=form.getByRole('combobox',{name:'Sector',exact:true});
    await sector.click();
    await page.getByRole('combobox',{name:'Buscar opciones de Sector',exact:true}).fill('compr');
    await page.getByRole('listbox').getByRole('option',{name:'Compras',exact:true}).click();
    const sectorCorrection=page.getByRole('form',{name:'Solicitud de corrección de datos'});
    await expect(sectorCorrection).toBeVisible();
    await expect(sectorCorrection.getByRole('combobox',{name:'Dato a corregir',exact:true})).toHaveValue('sector_id');
    await expect(sectorCorrection.getByRole('combobox',{name:'Nuevo valor propuesto',exact:true})).toHaveValue('2');
    await expect(sector).toHaveValue('1');
    await expect(sectorCorrection.getByLabel('Motivo del cambio')).toBeFocused();
    await form.getByRole('link',{name:'Solicitar corrección de Empresa',exact:true}).click();
    const correction=page.getByRole('form',{name:'Solicitud de corrección de datos'});
    await expect(correction).toBeVisible();
    await expect(correction.getByRole('combobox',{name:'Dato a corregir',exact:true})).toBeFocused();
    await correction.getByRole('combobox',{name:'Dato a corregir',exact:true}).click();
    await page.getByRole('combobox',{name:'Buscar opciones de Dato a corregir',exact:true}).fill('empresa');
    await page.getByRole('listbox').getByRole('option',{name:'Empresa',exact:true}).click();
    await correction.getByRole('combobox',{name:'Nuevo valor propuesto',exact:true}).click();
    await page.getByRole('listbox').getByRole('option',{name:'Otra empresa',exact:true}).click();
    await expect(correction.getByRole('combobox',{name:'Nuevo valor propuesto',exact:true})).toHaveValue('2');
    await expect(form.getByRole('textbox',{name:'Empresa',exact:true})).toHaveValue('Oeste');
    await expect(form.getByRole('textbox',{name:'Empresa',exact:true})).toHaveAttribute('readonly','');
    await expect(form.getByRole('combobox',{name:'Empresa',exact:true})).toHaveCount(0);
    await expect(form.getByRole('textbox',{name:'Género',exact:true})).toHaveValue('Femenino');
    await page.screenshot({path:`test-results/profile-selects-${mobile?'mobile':'desktop'}.png`,animations:'disabled'});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}
