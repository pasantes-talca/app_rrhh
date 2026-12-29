import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { downloadVacationsExcel, getCurrentUser, getVacationCalendar, getVacationSummary, getVacationPeople, getVacationRequests, requestVacation, resolveLeave, resolveVacation } from '../api/rrhh';
import { VacationsPage } from './vacations-page';
import {getVacationPlan,registerVacation} from '../api/vacations-registration';
vi.mock('../api/vacations-registration',()=>({getVacationPlan:vi.fn(),registerVacation:vi.fn()}));

vi.mock('../api/rrhh', () => ({downloadVacationsExcel:vi.fn(),getCurrentUser:vi.fn(),getVacationCalendar:vi.fn(),getVacationSummary:vi.fn(),getVacationPeople:vi.fn(),getVacationRequests:vi.fn(),requestVacation:vi.fn(),resolveVacation:vi.fn(),resolveLeave:vi.fn()}));
vi.mock('../components/common/company-filter', () => ({CompanyFilter:() => <div data-testid="vacation-filters">Empresa y plaza</div>}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getVacationPlan).mockImplementation((from,to)=>Promise.resolve({version:'test',date_from:from,requested_date_to:to,date_to:to,return_date:'2027-01-13',days:3,holiday_days:0,balance_year:Number(from.slice(0,4)),holidays:[],sources:[],source_url:'https://www.argentina.gob.ar/feriados'}));
  vi.mocked(downloadVacationsExcel).mockResolvedValue(undefined);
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

test.each(['recursos_humanos', 'gerencia', 'administrador'])('%s descarga el Excel desde Gestión del personal', async role => {
  const user = await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user, role, roles: [role], can_export_vacations: true});
  show('/vacaciones?vista=gestion&year=2027');
  fireEvent.click(await screen.findByRole('button', {name: 'Descargar Excel'}));
  await waitFor(() => { expect(downloadVacationsExcel).toHaveBeenCalledWith(2027, undefined); });
  fireEvent.click(screen.getByRole('button', {name: 'Mis vacaciones'}));
  expect(screen.queryByRole('button', {name: 'Descargar Excel'})).not.toBeInTheDocument();
});

test.each(['empleado', 'supervisor'])('%s no obtiene la descarga aunque fuerce la vista de gestión', async role => {
  const user = await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user, role, roles: [role], can_supervise: true, can_export_vacations: false});
  show('/vacaciones?vista=gestion');
  await screen.findByRole('heading', {name: 'Gestión de vacaciones'});
  expect(screen.queryByRole('button', {name: 'Descargar Excel'})).not.toBeInTheDocument();
});

test('respeta la restricción de exportación recibida del servidor', async () => {
  const user = await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user, can_export_vacations: false});
  show('/vacaciones?vista=gestion');
  await screen.findByRole('heading', {name: 'Gestión de vacaciones'});
  expect(screen.queryByRole('button', {name: 'Descargar Excel'})).not.toBeInTheDocument();
});

test('el Excel usa el empleado seleccionado y muestra errores sin abandonar la pantalla', async () => {
  vi.mocked(getVacationPeople).mockResolvedValue([{id: 15, name: 'Persona del filtro', employee_number: '02044'}]);
  vi.mocked(downloadVacationsExcel).mockRejectedValue(new Error('No tenés permiso para descargar.'));
  show('/vacaciones?vista=gestion&year=2027');
  await screen.findByRole('option', {name: 'Persona del filtro · 02044'});
  fireEvent.change(screen.getByRole('combobox', {name: /Consultar saldo/}), {target: {value: '15'}});
  fireEvent.click(screen.getByRole('button', {name: 'Descargar Excel'}));
  await waitFor(() => { expect(downloadVacationsExcel).toHaveBeenCalledWith(2027, 15); });
  expect(await screen.findByRole('alert')).toHaveTextContent('No tenés permiso para descargar.');
  expect(screen.getByRole('heading', {name: 'Gestión de vacaciones'})).toBeVisible();
});

test('ofrece el formulario a toda cuenta sin permitir elegir la ficha de otra persona',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,employee_id:null,employee2_id:null});
  show();
  await screen.findByRole('button',{name:'Gestión del personal'});
  expect(screen.queryByText(/RRHH debe vincular tu cuenta/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Solicitar mis vacaciones'}));
  expect(screen.getByLabelText('Desde')).toBeVisible();
  expect(screen.queryByRole('combobox',{name:/empleado/i})).not.toBeInTheDocument();
});

test.each(['empleado','supervisor','recursos_humanos','gerencia','administrador'])('el rol %s siempre puede abrir su formulario de vacaciones',async role=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role,roles:[role],employee_id:null});
  show();
  fireEvent.click(await screen.findByRole('button',{name:'Solicitar mis vacaciones'}));
  expect(screen.getByLabelText('Desde')).toBeVisible();
  expect(screen.getByLabelText('Hasta')).toBeVisible();
});

test.each([['2027-11-01','2027-11-02'],['2027-12-01','2027-12-02'],['2027-10-31','2027-11-01']])('bloquea el envío de %s a %s para sectores restringidos',async(from,to)=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,vacation_blocked_months:[11,12]});
  show();
  fireEvent.click(await screen.findByRole('button',{name:'Solicitar mis vacaciones'}));
  fireEvent.change(screen.getByLabelText('Desde'),{target:{value:from}});
  fireEvent.change(screen.getByLabelText('Hasta'),{target:{value:to}});
  expect(screen.getByRole('alert')).toHaveTextContent('El período incluye días de noviembre o diciembre');
  expect(screen.getByText(/Están exceptuados Administración, Sistemas, Compras, Ventas, Finanzas, Contabilidad y Gerencia/)).toBeVisible();
  expect(screen.getByRole('button',{name:'Enviar solicitud'})).toBeDisabled();
  const form=screen.getByRole('button',{name:'Enviar solicitud'}).closest('form');
  if(!form)throw new Error('Falta el formulario');
  fireEvent.submit(form);
  expect(requestVacation).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Desde'),{target:{value:'2028-01-01'}});
  fireEvent.change(screen.getByLabelText('Hasta'),{target:{value:'2028-01-02'}});
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Enviar solicitud'})).toBeEnabled();});
});

test.each([11,12])('los sectores administrativos pueden enviar vacaciones en el mes %s según la política recibida del servidor',async month=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,vacation_blocked_months:[]});
  show();
  fireEvent.click(await screen.findByRole('button',{name:'Solicitar mis vacaciones'}));
  fireEvent.change(screen.getByLabelText('Desde'),{target:{value:`2027-${String(month)}-01`}});
  fireEvent.change(screen.getByLabelText('Hasta'),{target:{value:`2027-${String(month)}-02`}});
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Enviar solicitud'})).toBeEnabled();});
});

test('Mis vacaciones no muestra filtros ni consulta el listado del personal', async () => {
  show();
  await screen.findByRole('button',{name:'Gestión del personal'});
  expect(screen.queryByTestId('vacation-filters')).not.toBeInTheDocument();
  expect(getVacationPeople).not.toHaveBeenCalled();
  await waitFor(() => { expect(getVacationRequests).toHaveBeenCalledWith('mine',undefined); });
  expect(getVacationSummary).toHaveBeenCalledWith(expect.any(Number),undefined);
});

test('permite enviar vacaciones sin seleccionar un adjunto', async () => {
  vi.mocked(requestVacation).mockResolvedValue({id:20,employee_id:1,employee_name:'Persona',type_id:1,type_name:'Vacaciones',date_from:'2027-01-10',date_to:'2027-01-12',days:3,reason:null,status:'Pendiente',supervisor_status:'Pendiente',hr_observation:null,supervisor_observation:null,has_attachment:false,created_at:'2026-12-18'});
  show();
  fireEvent.click(await screen.findByRole('button',{name:'Solicitar mis vacaciones'}));
  const attachment=screen.getByLabelText(/Adjunto \(opcional\)/);
  expect(attachment).not.toBeRequired();
  fireEvent.change(screen.getByLabelText('Desde'),{target:{value:'2027-01-10'}});
  fireEvent.change(screen.getByLabelText('Hasta'),{target:{value:'2027-01-12'}});
  const send=screen.getByRole('button',{name:'Enviar solicitud'});
  await waitFor(()=>{expect(send).toBeEnabled();});
  fireEvent.click(send);
  await waitFor(()=>{expect(requestVacation).toHaveBeenCalledWith('2027-01-10','2027-01-12','',undefined);});
  await waitFor(()=>{expect(screen.queryByRole('button',{name:'Enviar solicitud'})).not.toBeInTheDocument();});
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

test.each(['recursos_humanos','administrador'])('%s inicia con sus vacaciones y mantiene acceso a las del personal',async role=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role,roles:[role]});
  show();
  expect(await screen.findByRole('heading',{name:'Mis vacaciones'})).toBeVisible();
  expect(await screen.findByRole('button',{name:'Solicitar mis vacaciones'})).toBeVisible();
  await waitFor(()=>{expect(getVacationRequests).toHaveBeenCalledWith('mine',undefined);});
  fireEvent.click(screen.getByRole('button',{name:'Gestión del personal'}));
  await waitFor(()=>{expect(getVacationRequests).toHaveBeenCalledWith('all',undefined);});
});

test('supervisor aprueba solamente su etapa de vacaciones y no consulta saldos ajenos',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'empleado',roles:['empleado'],can_supervise:true});
  vi.mocked(getVacationRequests).mockResolvedValue([{id:10,employee_id:2,employee_name:'Equipo sintético',type_id:1,type_name:'Vacaciones',date_from:'2027-01-10',date_to:'2027-01-11',days:2,reason:null,status:'Pendiente',supervisor_status:'Pendiente',hr_observation:null,supervisor_observation:null,has_attachment:false,created_at:'2026-12-16',can_supervisor_resolve:true,can_hr_resolve:false}]);
  vi.spyOn(window,'prompt').mockReturnValue('Revisado');
  show('/vacaciones?vista=gestion');
  fireEvent.click(await screen.findByRole('button',{name:'Aprobar'}));
  await waitFor(()=>{expect(resolveLeave).toHaveBeenCalledWith(10,'supervisor','Aprobada','Revisado');});
  expect(resolveVacation).not.toHaveBeenCalled();
  expect(getVacationPeople).not.toHaveBeenCalled();
  expect(screen.queryByRole('button',{name:'Constancia PDF'})).not.toBeInTheDocument();
  vi.restoreAllMocks();
});

test.each(['recursos_humanos','administrador'])('%s registra vacaciones de otro empleado sin enviar al supervisor',async role=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role,roles:[role],can_register_vacations:true});
  vi.mocked(getVacationPeople).mockResolvedValue([{id:15,name:'Empleado sintético',employee_number:'02044'}]);
  vi.mocked(getVacationPlan).mockResolvedValue({version:'test',date_from:'2026-12-28',requested_date_to:'2027-01-05',date_to:'2027-01-06',return_date:'2027-01-07',days:9,holiday_days:1,balance_year:2026,holidays:[{date:'2027-01-01',name:'Año Nuevo'}],sources:[{year:2027,kind:'statutory',url:'https://www.argentina.gob.ar/feriados'}],source_url:'https://www.argentina.gob.ar/feriados'});
  vi.mocked(registerVacation).mockResolvedValue({id:30,employee_id:15,employee_name:'Empleado sintético',type_id:1,type_name:'Vacaciones',date_from:'2026-12-28',date_to:'2027-01-06',days:9,reason:null,status:'Aprobada',supervisor_status:'No requerido',hr_observation:null,supervisor_observation:null,has_attachment:false,created_at:'2026-12-29'});
  show('/vacaciones?vista=gestion');
  fireEvent.click(await screen.findByRole('button',{name:'Registrar vacaciones'}));
  fireEvent.change(await screen.findByRole('combobox',{name:'Empleado para registrar vacaciones'}),{target:{value:'15'}});
  fireEvent.change(screen.getByLabelText('Desde'),{target:{value:'2026-12-28'}});
  fireEvent.change(screen.getByLabelText('Hasta (sin adicionar feriados)'),{target:{value:'2027-01-05'}});
  expect(await screen.findByText('07/01/2027',{exact:true})).toBeVisible();
  expect(screen.getByText('06/01/2027',{exact:true})).toBeVisible();
  fireEvent.change(screen.getByLabelText('Observación (opcional)'),{target:{value:'Registrado por RRHH'}});
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Guardar vacaciones'})).toBeEnabled();});
  fireEvent.click(screen.getByRole('button',{name:'Guardar vacaciones'}));
  await waitFor(()=>{expect(registerVacation).toHaveBeenCalledWith(15,'2026-12-28','2027-01-05','Registrado por RRHH');});
  expect(await screen.findByText('Vacaciones registradas y aprobadas por RRHH, sin intervención del supervisor.')).toBeVisible();
  expect(screen.queryByRole('article',{name:'Registro manual de vacaciones'})).not.toBeInTheDocument();
  expect(requestVacation).not.toHaveBeenCalled();
  expect(resolveVacation).not.toHaveBeenCalled();
});

test.each(['gerencia','supervisor','empleado'])('%s no recibe registro manual aunque fuerce la gestión',async role=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role,roles:[role],can_register_vacations:false});
  show('/vacaciones?vista=gestion');
  await screen.findByRole('heading',{name:role==='gerencia'?'Gestión de vacaciones':'Mis vacaciones'});
  expect(screen.queryByRole('button',{name:'Registrar vacaciones'})).not.toBeInTheDocument();
});

test('RRHH con restricción explícita no recibe la opción manual',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'recursos_humanos',roles:['recursos_humanos'],can_register_vacations:false});
  show('/vacaciones?vista=gestion');
  await screen.findByRole('heading',{name:'Gestión de vacaciones'});
  expect(screen.queryByRole('button',{name:'Registrar vacaciones'})).not.toBeInTheDocument();
});

test('un error del cálculo impide guardar y no se oculta el formulario',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'recursos_humanos',roles:['recursos_humanos'],can_register_vacations:true});
  vi.mocked(getVacationPlan).mockRejectedValue(new Error('Período inválido'));
  show('/vacaciones?vista=gestion');
  fireEvent.click(await screen.findByRole('button',{name:'Registrar vacaciones'}));
  fireEvent.change(screen.getByLabelText('Desde'),{target:{value:'2027-01-01'}});
  fireEvent.change(screen.getByLabelText('Hasta (sin adicionar feriados)'),{target:{value:'2027-01-03'}});
  expect(await screen.findByRole('alert')).toHaveTextContent('Período inválido');
  expect(screen.getByRole('button',{name:'Guardar vacaciones'})).toBeDisabled();
  expect(registerVacation).not.toHaveBeenCalled();
});

test('RRHH no obtiene acciones finales hasta que apruebe supervisión',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'recursos_humanos',roles:['recursos_humanos']});
  vi.mocked(getVacationRequests).mockResolvedValue([{id:10,employee_id:2,employee_name:'Equipo sintético',type_id:1,type_name:'Vacaciones',date_from:'2027-01-10',date_to:'2027-01-11',days:2,reason:null,status:'Pendiente',supervisor_status:'Sin asignar',hr_observation:null,supervisor_observation:null,has_attachment:false,created_at:'2026-12-16',can_supervisor_resolve:false,can_hr_resolve:false}]);
  show('/vacaciones?vista=gestion');
  expect(await screen.findByText('Sin supervisor: RRHH debe asignarlo')).toBeVisible();
  expect(screen.queryByRole('button',{name:'Aprobar'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Rechazar'})).not.toBeInTheDocument();
});
