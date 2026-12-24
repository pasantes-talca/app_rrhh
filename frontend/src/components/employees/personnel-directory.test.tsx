import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {createMemoryRouter,RouterProvider} from 'react-router-dom';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {getCurrentUser,listEmployees,type SessionUser} from '../../api/rrhh';
import {getEmployeeEditor,saveEmployee,type EmployeeEditor} from '../../api/employees';
import {EmployeesPage} from '../../pages/employees-page';

vi.mock('../../api/rrhh',()=>({getCurrentUser:vi.fn(),listEmployees:vi.fn(),getProfileCatalogs:vi.fn(),createEmployee:vi.fn(),setEmployeeStatus:vi.fn()}));
vi.mock('../../api/employees',()=>({getEmployeeEditor:vi.fn(),saveEmployee:vi.fn(),setEmployeeSupervisor:vi.fn()}));
vi.mock('../common/company-filter',()=>({CompanyFilter:()=>null}));
vi.mock('../common/section-company-filter',()=>({SectionCompanyFilter:()=>null}));
const user:SessionUser={id:2,username:'rrhh',display_name:'RRHH',role:'recursos_humanos',employee_id:null,employee2_id:null,must_change_password:false,permissions:[]};
const snapshot:EmployeeEditor={id:11,version:'a'.repeat(64),can_edit:true,supervisor_id:null,supervisor_name:null,supervisor_has_account:false,estado:'Activo',
  values:{nombre_apellido:'Persona sintética',dni:'TEST-11',legajo:'11',cuil:null,empresa_id:1,sector_id:1,puesto_id:null,jornada_id:null,jornada_horas:8,
    correo:'persona@example.invalid',telefono:'123',domicilio:null,provincia:'Mendoza',codigo_postal:null,licencia_conducir:null,genero:null,fecha_nacimiento:null,fecha_ingreso:'2020-01-01',employee_data:{plaza:'Salta'}},
  catalogs:{companies:[{id:1,name:'Oeste'}],sectors:[{id:1,name:'Sistemas'}],positions:[],schedules:[],supervisors:[{id:12,name:'Otra persona'}],employee_fields:[]}};
beforeEach(()=>{
  vi.mocked(getCurrentUser).mockResolvedValue(user);
  vi.mocked(getEmployeeEditor).mockResolvedValue(structuredClone(snapshot));
  vi.mocked(listEmployees).mockResolvedValue({page:1,page_size:25,total:1,items:[{id:11,display_name:'Persona sintética',employee_number:'11',company:'Oeste',sector:'Sistemas',position:null,estado:'Activo',plaza:'Salta'}]});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.clearAllMocks();});
function mount(){
  const router=createMemoryRouter([{path:'/nomina',element:<EmployeesPage title="Nómina"/>}],{initialEntries:['/nomina']});
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><RouterProvider router={router}/></QueryClientProvider>);
  return router;
}
test('la ficha lateral conserva búsqueda y permite asignar supervisor desde el resumen',async()=>{
  mount();
  const search=await screen.findByRole('searchbox',{name:'Buscar empleados'});
  fireEvent.change(search,{target:{value:'Persona'}});
  await waitFor(()=>{expect(listEmployees).toHaveBeenLastCalledWith('Persona',1,'',{companies:[],plazas:[]});});
  const trigger=screen.getByRole('link',{name:'Ver ficha de Persona sintética'});trigger.focus();fireEvent.click(trigger);
  const dialog=await screen.findByRole('dialog',{name:'Persona sintética'});
  expect(await within(dialog).findByText('Información laboral')).toBeVisible();
  expect(within(dialog).getByText('Salta')).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button',{name:'Asignar'}));
  expect(await within(dialog).findByRole('combobox',{name:'Asignar supervisor'})).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button',{name:'Cerrar ficha'}));
  await waitFor(()=>{expect(screen.queryByRole('dialog')).not.toBeInTheDocument();});
  expect(search).toHaveValue('Persona');expect(trigger).toHaveFocus();
});
test('edición directa protege el borrador al cerrar y al cambiar de sección',async()=>{
  const confirmation=vi.spyOn(window,'confirm').mockReturnValue(false);
  mount();fireEvent.click(await screen.findByRole('button',{name:'Editar datos de Persona sintética'}));
  const form=await screen.findByRole('form',{name:'Editar datos del empleado'});
  fireEvent.change(within(form).getByLabelText('Teléfono'),{target:{value:'Borrador'}});
  fireEvent.click(screen.getByRole('button',{name:'Cerrar ficha'}));
  await waitFor(()=>{expect(confirmation).toHaveBeenCalledTimes(1);});
  expect(form).toBeVisible();expect(within(form).getByLabelText('Teléfono')).toHaveValue('Borrador');
  confirmation.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button',{name:'Resumen'}));
  expect(await screen.findByText('Información laboral')).toBeVisible();
  expect(saveEmployee).not.toHaveBeenCalled();
});
test('guardar actualiza la ficha y no pide descartar datos ya guardados',async()=>{
  const confirmation=vi.spyOn(window,'confirm').mockReturnValue(false);
  const updated={...snapshot,version:'b'.repeat(64),values:{...snapshot.values,telefono:'Nuevo'}};
  vi.mocked(saveEmployee).mockImplementation(()=>{vi.mocked(getEmployeeEditor).mockResolvedValue(updated);return Promise.resolve(updated);});
  mount();fireEvent.click(await screen.findByRole('button',{name:'Editar datos de Persona sintética'}));
  const form=await screen.findByRole('form',{name:'Editar datos del empleado'});
  fireEvent.change(within(form).getByLabelText('Teléfono'),{target:{value:'Nuevo'}});
  fireEvent.click(within(form).getByRole('button',{name:'Guardar datos'}));
  await screen.findByText('Datos del empleado guardados correctamente.');
  fireEvent.click(screen.getByRole('button',{name:'Resumen'}));
  expect(await screen.findByText('Nuevo')).toBeVisible();
  expect(confirmation).not.toHaveBeenCalled();
  expect(saveEmployee).toHaveBeenCalledWith(11,snapshot.version,{telefono:'Nuevo'},'');
});
test('estados se filtran en el servidor y pueden restablecerse',async()=>{
  mount();fireEvent.click(await screen.findByRole('button',{name:'Dados de baja'}));
  await waitFor(()=>{expect(listEmployees).toHaveBeenLastCalledWith('',1,'Baja',{companies:[],plazas:[]});});
  expect(screen.getByRole('button',{name:'Dados de baja'})).toHaveAttribute('aria-pressed','true');
  fireEvent.click(screen.getByRole('button',{name:'Limpiar filtros'}));
  await waitFor(()=>{expect(listEmployees).toHaveBeenLastCalledWith('',1,'',{companies:[],plazas:[]});});
});
test('si la ficha falla permite reintentar sin abandonar la nómina',async()=>{
  vi.mocked(getEmployeeEditor).mockRejectedValueOnce(new Error('Error de prueba'));
  mount();fireEvent.click(await screen.findByRole('link',{name:'Ver ficha de Persona sintética'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos abrir la ficha');
  fireEvent.click(screen.getByRole('button',{name:'Reintentar'}));
  expect(await screen.findByText('Información laboral')).toBeVisible();
});
