import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getCurrentUser, getVacationCalendar, getVacationSummary, getVacationPeople, getVacationRequests } from '../api/rrhh';
import { VacationsPage } from './vacations-page';

vi.mock('../api/rrhh', () => ({getCurrentUser:vi.fn(),getVacationCalendar:vi.fn(),getVacationSummary:vi.fn(),getVacationPeople:vi.fn(),getVacationRequests:vi.fn(),requestVacation:vi.fn(),resolveVacation:vi.fn()}));
vi.mock('../components/common/company-filter', () => ({CompanyFilter:() => <div data-testid="vacation-filters">Empresa y plaza</div>}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue({id:1,username:'synthetic',display_name:'Persona',role:'gerencia',roles:['gerencia'],employee_id:1,employee2_id:1,must_change_password:false,permissions:[]});
  vi.mocked(getVacationPeople).mockResolvedValue([]);
  vi.mocked(getVacationRequests).mockResolvedValue([]);
  vi.mocked(getVacationCalendar).mockResolvedValue({year:2026,month:12,management_view:false,people_count:0,events:[]});
  vi.mocked(getVacationSummary).mockResolvedValue({year:2026,employee_name:'Persona',employee_number:'1',start_date:'2020-01-01',seniority_months:72,entitled_days:21,used_days:0,reserved_days:0,current_balance:21,available_to_request:21,source:'Sintético'});
});
afterEach(cleanup);

function show(path='/vacaciones') {
  render(<MemoryRouter initialEntries={[path]}><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><VacationsPage/></QueryClientProvider></MemoryRouter>);
}

test('Mis vacaciones no muestra filtros ni consulta el listado del personal', async () => {
  show();
  await screen.findByRole('button',{name:'Gestión del personal'});
  expect(screen.queryByTestId('vacation-filters')).not.toBeInTheDocument();
  expect(getVacationPeople).not.toHaveBeenCalled();
  await waitFor(() => { expect(getVacationRequests).toHaveBeenCalledWith('mine',undefined); });
  expect(getVacationSummary).toHaveBeenCalledWith(expect.any(Number),undefined);
});

test('los filtros están debajo de las pestañas solo en Gestión del personal y se ocultan al volver', async () => {
  show();
  fireEvent.click(await screen.findByRole('button',{name:'Gestión del personal'}));
  const filter=await screen.findByTestId('vacation-filters');
  const tabs=screen.getByRole('navigation',{name:'Vistas de vacaciones'});
  expect(tabs.compareDocumentPosition(filter) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await waitFor(() => { expect(getVacationPeople).toHaveBeenCalledTimes(1); });
  fireEvent.click(screen.getByRole('button',{name:'Mis vacaciones'}));
  expect(screen.queryByTestId('vacation-filters')).not.toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'Mis vacaciones'})).toBeVisible();
});

test('el enlace directo a gestión muestra los filtros y solicitar vacaciones vuelve a la vista personal', async () => {
  show('/vacaciones?vista=gestion');
  expect(await screen.findByTestId('vacation-filters')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Solicitar mis vacaciones'}));
  expect(screen.queryByTestId('vacation-filters')).not.toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'Mis vacaciones'})).toBeVisible();
});

test.each(['recursos_humanos','administrador','empleado'])('%s sin Gerencia no obtiene filtros nuevos', async role => {
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role,roles:[role]});
  show('/vacaciones?vista=gestion');
  await screen.findByRole('heading',{name:role==='empleado'?'Mis vacaciones':'Gestión de vacaciones'});
  expect(screen.queryByTestId('vacation-filters')).not.toBeInTheDocument();
});
