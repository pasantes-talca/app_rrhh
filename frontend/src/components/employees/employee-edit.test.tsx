import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {getCurrentUser} from '../../api/rrhh';
import {getEmployeeEditor,saveEmployee,setEmployeeSupervisor,type EmployeeEditor} from '../../api/employees';
import {EmployeeEdit} from './employee-edit';
import {SupervisorAssignment} from './supervisor-assignment';

vi.mock('../../api/rrhh',()=>({getCurrentUser:vi.fn()}));
vi.mock('../../api/employees',()=>({getEmployeeEditor:vi.fn(),saveEmployee:vi.fn(),setEmployeeSupervisor:vi.fn()}));
const snapshot:EmployeeEditor={
  id:1,version:'1'.repeat(64),can_edit:true,supervisor_id:null,supervisor_name:null,supervisor_has_account:false,estado:'Activo',
  values:{nombre_apellido:'Persona de prueba',dni:'TEST-1',legajo:'1',cuil:null,empresa_id:1,sector_id:1,puesto_id:null,jornada_id:null,
    jornada_horas:8,correo:'persona@example.invalid',telefono:'Teléfono anterior',domicilio:'Domicilio anterior',provincia:'Mendoza',
    codigo_postal:null,licencia_conducir:null,genero:'Femenino',fecha_nacimiento:'1990-01-01',fecha_ingreso:'2020-01-01',employee_data:{banco:'Banco anterior',id:'1'}},
  catalogs:{companies:[{id:1,name:'Oeste'}],sectors:[{id:1,name:'Administración'},{id:2,name:'Sistemas'}],positions:[],schedules:[],
    supervisors:[{id:2,name:'Supervisora de prueba'},{id:3,name:'Otro supervisor'}],employee_fields:[
      {column:'banco',label:'Banco',group:'Datos bancarios',type:'text',read_only:false},
      {column:'id',label:'ID de ficha',group:'Información del sistema',type:'number',read_only:true},
    ]},
};
beforeEach(()=>{
  vi.clearAllMocks();
  vi.spyOn(window,'confirm').mockReturnValue(true);
  vi.mocked(getCurrentUser).mockResolvedValue({id:8,username:'rrhh',display_name:'RRHH',role:'recursos_humanos',employee_id:null,employee2_id:null,must_change_password:false,permissions:[]});
  vi.mocked(getEmployeeEditor).mockResolvedValue(structuredClone(snapshot));
});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function mount(supervisor=false){render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}>{supervisor?<SupervisorAssignment employeeId={1}/>:<EmployeeEdit employeeId={1}/>}</QueryClientProvider></MemoryRouter>);}
async function open(){const button=await screen.findByRole('button',{name:'Editar datos'});await waitFor(()=>{expect(button).toBeEnabled();});fireEvent.click(button);return within(screen.getByRole('form',{name:'Editar datos del empleado'}));}

test('RRHH edita datos cargados y adicionales, guardando sólo los cambios',async()=>{
  vi.mocked(saveEmployee).mockResolvedValue({...snapshot,version:'2'.repeat(64)});
  mount();const form=await open();
  expect(form.getByLabelText('Teléfono')).not.toHaveAttribute('readonly');
  expect(form.getByRole('button',{name:'Guardar datos'})).toBeDisabled();
  fireEvent.change(form.getByLabelText('Teléfono'),{target:{value:'Teléfono nuevo'}});
  fireEvent.click(form.getByText('Datos bancarios',{exact:true}));
  fireEvent.change(form.getByLabelText('Banco',{exact:true}),{target:{value:'Banco nuevo'}});
  fireEvent.click(form.getByText('Información del sistema',{exact:true}));
  expect(form.getByLabelText('ID de ficha',{exact:true})).toHaveAttribute('readonly');
  fireEvent.click(form.getByRole('button',{name:'Guardar datos'}));
  await waitFor(()=>{expect(saveEmployee).toHaveBeenCalledWith(1,snapshot.version,{telefono:'Teléfono nuevo',employee_data:{banco:'Banco nuevo'}},undefined);});
  expect(await screen.findByRole('status')).toHaveTextContent('Datos del empleado guardados correctamente');
});

test('cancelar descarta el borrador sin guardar ni sobrescribir datos',async()=>{
  mount();let form=await open();
  fireEvent.change(form.getByLabelText('Teléfono'),{target:{value:'No guardar'}});
  fireEvent.click(form.getByRole('button',{name:'Cancelar edición'}));
  expect(saveEmployee).not.toHaveBeenCalled();
  form=await open();expect(form.getByLabelText('Teléfono')).toHaveValue('Teléfono anterior');
});

test('error concurrente mantiene el borrador y ofrece recargar',async()=>{
  vi.mocked(saveEmployee).mockRejectedValue(new Error('La ficha cambió mientras la editabas'));
  mount();const form=await open();
  fireEvent.change(form.getByLabelText('Teléfono'),{target:{value:'Borrador'}});
  fireEvent.click(form.getByRole('button',{name:'Guardar datos'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('La ficha cambió');
  expect(form.getByLabelText('Teléfono')).toHaveValue('Borrador');
  expect(form.getByRole('button',{name:'Recargar datos vigentes'})).toBeEnabled();
});

test('la asignación del supervisor es visible, se busca y guarda por ID',async()=>{
  vi.mocked(setEmployeeSupervisor).mockResolvedValue({...snapshot,supervisor_id:2,supervisor_name:'Supervisora de prueba',supervisor_has_account:true});
  mount(true);
  const button=await screen.findByRole('button',{name:'Asignar supervisor'});
  await waitFor(()=>{expect(button).toBeEnabled();});fireEvent.click(button);
  fireEvent.click(screen.getByRole('combobox',{name:'Asignar supervisor'}));
  fireEvent.change(screen.getByRole('combobox',{name:'Buscar opciones de Asignar supervisor'}),{target:{value:'Supervisora de prueba'}});
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option',{name:'Supervisora de prueba'}));
  fireEvent.click(screen.getByRole('button',{name:'Guardar supervisor'}));
  await waitFor(()=>{expect(setEmployeeSupervisor).toHaveBeenCalledWith(1,2,undefined);});
  expect(await screen.findByRole('status')).toHaveTextContent('Supervisor guardado');
  expect(screen.getByText('Supervisora de prueba',{selector:'strong'})).toBeVisible();
});

test('sin permiso de editar no habilita los botones administrativos',async()=>{
  vi.mocked(getEmployeeEditor).mockResolvedValue({...snapshot,can_edit:false});
  mount();
  expect(await screen.findByRole('button',{name:'Editar datos'})).toBeDisabled();
  expect(saveEmployee).not.toHaveBeenCalled();
});

test('la ficha muestra la supervisión compartida y exige elegir una persona antes de reemplazarla',async()=>{
  vi.mocked(getEmployeeEditor).mockResolvedValue({...snapshot,shared_supervisors:[{id:2,name:'Supervisora de prueba'},{id:3,name:'Otro supervisor'}]});
  mount(true);
  expect(await screen.findByText('Supervisión compartida')).toBeVisible();
  expect(screen.queryByText(/Este empleado aún no tiene supervisor/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Cambiar supervisor'}));
  expect(screen.getByRole('combobox',{name:'Asignar supervisor'})).toHaveValue('shared');
  expect(screen.getByRole('button',{name:'Guardar supervisor'})).toBeDisabled();
  expect(screen.getByText(/Cualquiera de estos supervisores puede realizar la primera revisión/)).toBeVisible();
  expect(setEmployeeSupervisor).not.toHaveBeenCalled();
});

test.each(['empleado','gerencia'])('el rol %s no consulta datos privados del editor',async role=>{
  const session=await getCurrentUser();vi.mocked(getCurrentUser).mockResolvedValue({...session,role});
  mount();await waitFor(()=>{expect(getCurrentUser).toHaveBeenCalled();});
  expect(screen.queryByRole('button',{name:'Editar datos'})).not.toBeInTheDocument();
  expect(getEmployeeEditor).not.toHaveBeenCalled();
});
