import {expect,test} from '@playwright/test';

for(const mobile of [false,true]){
  test(`RRHH edita ficha y asigna supervisor ${mobile?'en celular':'en escritorio'}`,async({page})=>{
    await page.setViewportSize({width:mobile?390:1440,height:900});
    const failures:string[]=[];page.on('pageerror',error=>{failures.push(error.message);});
    page.on('console',message=>{if(message.type()==='error'&&message.text().includes('same key'))failures.push(message.text());});
    await page.goto('/login');
    await page.getByLabel('Usuario',{exact:true}).fill('synthetic-hr');
    await page.getByLabel('Contraseña',{exact:true}).fill('Synthetic!2026');
    await page.getByRole('button',{name:'Ingresar',exact:true}).click();
    await expect(page).toHaveURL(/\/$/);
    const csrf=await(await page.request.get('/api/v1/auth/csrf')).json() as {csrf_token:string};
    const headers={'X-CSRF-Token':csrf.csrf_token,Origin:'http://localhost:4173'};
    const stamp=String(Date.now());
    const created=[] as {id:number}[];
    for(const [label,document] of [['Empleado editable','EDIT'],['Supervisora elegida','SUPER']]){
      const response=await page.request.post('/api/v1/employees',{headers,data:{nombre_apellido:`${label} ${stamp}`,dni:`${document}-${stamp}`,empresa_id:1,telefono:'Teléfono anterior'}});
      expect(response.status()).toBe(201);created.push(await response.json() as {id:number});
    }
    const employee=created[0],supervisor=created[1];
    await page.goto('/nomina');
    await page.getByRole('searchbox',{name:'Buscar empleados',exact:true}).fill(`Empleado editable ${stamp}`);
    await page.getByRole('link',{name:`Ver ficha de Empleado editable ${stamp}`,exact:true}).click();
    await expect(page.getByRole('heading',{name:`Empleado editable ${stamp}`,exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Datos',exact:true}).click();
    const form=page.getByRole('form',{name:'Editar datos del empleado'});
    await form.getByLabel('Teléfono',{exact:true}).fill('Teléfono corregido');
    await form.getByText('Datos bancarios',{exact:true}).click();
    await form.getByLabel('Banco',{exact:true}).fill('Banco sintético corregido');
    await form.getByText('Datos laborales',{exact:true}).click();
    await form.getByLabel('Plaza / ciudad',{exact:true}).fill('Salta');
    await page.screenshot({path:`test-results/employee-edit-${mobile?'mobile':'desktop'}.png`,animations:'disabled'});
    await form.getByRole('button',{name:'Guardar datos',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'Datos del empleado guardados correctamente'})).toBeVisible();
    await page.reload();
    await expect(page.getByRole('form',{name:'Editar datos del empleado'})).toBeVisible();
    await expect(form.getByLabel('Teléfono',{exact:true})).toHaveValue('Teléfono corregido');
    await form.getByText('Datos bancarios',{exact:true}).click();
    await expect(form.getByLabel('Banco',{exact:true})).toHaveValue('Banco sintético corregido');
    await form.getByText('Datos laborales',{exact:true}).click();
    await expect(form.getByLabel('Plaza / ciudad',{exact:true})).toHaveValue('Salta');
    await form.getByRole('button',{name:'Cancelar edición',exact:true}).click();
    await page.getByRole('button',{name:'Supervisor',exact:true}).click();
    await page.getByRole('combobox',{name:'Asignar supervisor',exact:true}).click();
    await page.getByRole('combobox',{name:'Buscar opciones de Asignar supervisor',exact:true}).fill(`Supervisora elegida ${stamp}`);
    await page.getByRole('listbox').getByRole('option',{name:`Supervisora elegida ${stamp}`,exact:true}).click();
    page.once('dialog',dialog=>{void dialog.accept();});
    await page.getByRole('button',{name:'Guardar supervisor',exact:true}).click();
    await expect(page.getByRole('status').filter({hasText:'Supervisor guardado'})).toBeVisible();
    await page.reload();
    const section=page.getByRole('article',{name:'Supervisor para solicitudes',exact:true});
    await expect(section.locator('strong')).toHaveText(`Supervisora elegida ${stamp}`);
    await expect(section.getByRole('combobox',{name:'Asignar supervisor',exact:true})).toBeEnabled();
    const stored=await(await page.request.get(`/api/v1/employees/${String(employee.id)}/edit?company=`)).json() as {supervisor_id:number;values:{telefono:string;employee_data:{banco:string;plaza:string}}};
    expect(stored.supervisor_id).toBe(supervisor.id);
    expect(stored.values.telefono).toBe('Teléfono corregido');
    expect(stored.values.employee_data.banco).toBe('Banco sintético corregido');
    expect(stored.values.employee_data.plaza).toBe('Salta');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:`test-results/employee-supervisor-${mobile?'mobile':'desktop'}.png`,animations:'disabled'});
    expect(failures).toEqual([]);
  });
}
