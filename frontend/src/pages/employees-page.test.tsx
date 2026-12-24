import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {afterEach,expect,test,vi} from 'vitest';
import {getCurrentUser,listEmployees,type RosterFilters,type SessionUser} from '../api/rrhh';
import {EmployeesPage} from './employees-page';

vi.mock('../api/rrhh',()=>({getCurrentUser:vi.fn(),listEmployees:vi.fn()}));
vi.mock('../api/employees',()=>({getEmployeeEditor:vi.fn(),saveEmployee:vi.fn(),setEmployeeSupervisor:vi.fn()}));
vi.mock('../components/common/company-filter',()=>({CompanyFilter:({roster}:{roster:{value:RosterFilters;onChange:(value:RosterFilters)=>void}})=><div>
  <button onClick={()=>{roster.onChange({companies:['1'],plazas:[]});}}>Elegir Oeste</button>
  <button onClick={()=>{roster.onChange({companies:['unassigned'],plazas:[]});}}>Elegir Sin empresa</button>
</div>}));
vi.mock('../components/common/section-company-filter',()=>({SectionCompanyFilter:()=>null}));
vi.mock('../components/employees/employee-create',()=>({EmployeeCreate:()=>null}));
afterEach(()=>{cleanup();vi.clearAllMocks();});

async function show(role='recursos_humanos') {
  const user:SessionUser={id:1,username:'synthetic-hr',display_name:'Persona sintética',role,employee_id:null,employee2_id:null,must_change_password:false,permissions:[]};
  vi.mocked(getCurrentUser).mockResolvedValue(user);
  vi.mocked(listEmployees).mockImplementation((_query,_page,_state,filters)=>Promise.resolve({
    total:filters?.companies[0]==='1'||role!=='recursos_humanos'?0:1,page:1,page_size:25,
    includes_unassigned:filters?.companies[0]!=='1'&&role==='recursos_humanos',
    items:filters?.companies[0]==='1'||role!=='recursos_humanos'?[]:[{id:11,display_name:'prueba 1 sintética',employee_number:null,company:null,sector:null,position:null,estado:'Activo'}],
  }));
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><EmployeesPage title="Nómina"/></QueryClientProvider></MemoryRouter>);
  await screen.findByRole('button',{name:'Agregar empleado'});
}

test('RRHH encuentra la ficha sin empresa en la nómina completa y al buscar por nombre',async()=>{
  await show();
  expect(await screen.findByRole('link',{name:'prueba 1 sintética'})).toHaveAttribute('href','/empleados/11');
  expect(screen.getByText(/Esta nómina incluye las fichas sin empresa asignada/)).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox',{name:'Buscar empleados'}),{target:{value:'prueba 1'}});
  await waitFor(()=>{expect(listEmployees).toHaveBeenCalledWith('prueba 1',1,'',{companies:[],plazas:[]});});
  expect(screen.getByText('Sin empresa',{exact:true})).toBeVisible();
  expect(screen.queryByRole('checkbox',{name:/sin empresa/i})).not.toBeInTheDocument();
});

test('elegir una empresa concreta filtra y Sin empresa permite volver a la ficha',async()=>{
  await show();
  await screen.findByRole('link',{name:'prueba 1 sintética'});
  fireEvent.click(screen.getByRole('button',{name:'Elegir Oeste'}));
  expect(await screen.findByText('No encontramos empleados')).toBeVisible();
  expect(screen.queryByRole('link',{name:'prueba 1 sintética'})).not.toBeInTheDocument();
  expect(screen.queryByText(/Esta nómina incluye las fichas sin empresa asignada/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Elegir Sin empresa'}));
  expect(await screen.findByRole('link',{name:'prueba 1 sintética'})).toBeVisible();
  expect(listEmployees).toHaveBeenLastCalledWith('',1,'',{companies:['unassigned'],plazas:[]});
});

test('Administración sin rol RRHH no anuncia ni muestra fichas sin empresa',async()=>{
  await show('administrador');
  expect(await screen.findByText('No encontramos empleados')).toBeVisible();
  expect(screen.queryByRole('link',{name:'prueba 1 sintética'})).not.toBeInTheDocument();
  expect(screen.queryByText(/Esta nómina incluye las fichas sin empresa asignada/)).not.toBeInTheDocument();
});
