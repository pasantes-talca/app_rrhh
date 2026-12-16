import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getCurrentUser, getOvertime, importOvertime, downloadOvertimeSheets, decideOvertime } from '../api/rrhh';
import { OvertimePage } from './overtime-page';

vi.mock('../api/rrhh', () => ({getCurrentUser:vi.fn(),getOvertime:vi.fn(),importOvertime:vi.fn(),downloadOvertimeSheets:vi.fn(),clearOvertime:vi.fn(),createOvertime:vi.fn(),deleteOvertime:vi.fn(),decideOvertime:vi.fn()}));
const scroll=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'scrollIntoView');
beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(HTMLElement.prototype,'scrollIntoView',{configurable:true,value:vi.fn()});
  vi.mocked(getCurrentUser).mockResolvedValue({id:1,username:'rrhh',display_name:'Sintética',role:'recursos_humanos',employee_id:null,employee2_id:null,must_change_password:false,permissions:[]});
  vi.mocked(getOvertime).mockResolvedValue({items:[],pending_manual:0});
});
afterEach(()=>{cleanup();if(scroll)Object.defineProperty(HTMLElement.prototype,'scrollIntoView',scroll);else Reflect.deleteProperty(HTMLElement.prototype,'scrollIntoView');});
async function upload() {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><OvertimePage/></QueryClientProvider></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button',{name:'Importación Veotime'}));
  const input = await screen.findByLabelText('Importar Veotime');
  fireEvent.change(input,{target:{files:[new File(['synthetic'],'veotime.xls')]}});
}

test('un empleado no operario no recibe formulario ni consulta el módulo por URL',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'empleado',employee_id:1,can_request_overtime:false});
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><OvertimePage/></QueryClientProvider></MemoryRouter>);
  expect(await screen.findByText(/disponible únicamente para los operarios/)).toBeVisible();
  expect(screen.queryByRole('button',{name:'Cargar horas'})).not.toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(getOvertime).not.toHaveBeenCalled();
});

test('un operario verificado puede abrir la solicitud de horas extra',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'empleado',employee_id:1,can_request_overtime:true});
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><OvertimePage/></QueryClientProvider></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button',{name:'Cargar horas'}));
  expect(screen.getByRole('heading',{name:'Informar horas extra'})).toBeVisible();
  expect(screen.getByLabelText('Cantidad de horas')).toBeVisible();
});

test('cero registros muestra advertencia y agrupa empleados sin ocultar jornadas pendientes', async () => {
  vi.mocked(importOvertime).mockResolvedValue({created:0,skipped:61,errors:['Fila 2: empleado no encontrado'],issues:[
    {employee_name:'Persona sin ficha',reason:'empleado no encontrado en la tabla empleados.',count:60,rows:[2,3]},
    {employee_name:'Persona sin jornada',reason:'falta configurar la jornada del empleado.',count:1,rows:[62]},
  ]});
  await upload();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('No se cargaron registros nuevos');
  expect(alert).not.toHaveClass('bg-emerald-50');
  expect(screen.getByRole('cell',{name:'Persona sin ficha'})).toBeInTheDocument();
  expect(screen.getByRole('cell',{name:'Persona sin jornada'})).toBeInTheDocument();
  expect(screen.getByRole('region',{name:'Detalle de filas omitidas'})).toHaveClass('overflow-auto');
});

test('una importación sin errores muestra resultado exitoso', async () => {
  vi.mocked(importOvertime).mockResolvedValue({created:2,skipped:0,errors:[],issues:[]});
  await upload();
  expect(await screen.findByText('Resultado de la importación')).toBeInTheDocument();
  expect(screen.getByText('2 registros creados · 0 omitidos.').closest('article')).toHaveClass('bg-emerald-50');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('la importación inicia automáticamente la generación de planillas de su propio reporte',async()=>{
  vi.mocked(importOvertime).mockResolvedValue({created:2,skipped:0,errors:[],issues:[],download_url:'/api/v1/overtime/export?report=signed-test'});
  vi.mocked(downloadOvertimeSheets).mockResolvedValue(undefined);
  await upload();
  await waitFor(()=>{expect(downloadOvertimeSheets).toHaveBeenCalledWith('/api/v1/overtime/export?report=signed-test',expect.anything());});
  expect(await screen.findByText(/Planillas generadas/)).toBeVisible();
});

test('un error de planillas conserva y muestra el resultado de la importación',async()=>{
  vi.mocked(importOvertime).mockResolvedValue({created:2,skipped:0,errors:[],issues:[],download_url:'/api/v1/overtime/export?report=signed-test'});
  vi.mocked(downloadOvertimeSheets).mockRejectedValue(new Error('Falta validar la fórmula de Salta'));
  await upload();
  expect(await screen.findByRole('alert')).toHaveTextContent('Falta validar la fórmula de Salta');
  expect(screen.getByText('2 registros creados · 0 omitidos.')).toBeVisible();
});

const manual={id:3,employee_id:2,employee_name:'Operario sintético',employee_number:'SYN-2',date:'2026-12-01',
  time_from:null,time_to:null,hours:2,reason:null,state:'Pendiente',observations:null,manually_loaded_by_employee:true,created_at:'2026-12-01T12:00:00Z',
  origin:'manual' as const,can_supervisor_resolve:false,can_hr_resolve:false};

test('RRHH no ofrece aprobación antes de que resuelva el supervisor',async()=>{
  vi.mocked(getOvertime).mockResolvedValue({items:[manual],pending_manual:1});
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><OvertimePage/></QueryClientProvider></MemoryRouter>);
  expect(await screen.findByText('Pendiente de supervisor')).toBeVisible();
  expect(screen.queryByRole('button',{name:'Aprobar horas extra'})).not.toBeInTheDocument();
});

test('el supervisor revisa su equipo sin recibir formulario ni herramientas de RRHH',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'empleado',employee_id:1,can_review_overtime:true,can_request_overtime:false});
  vi.mocked(getOvertime).mockResolvedValue({items:[{...manual,can_supervisor_resolve:true}],pending_manual:1});
  vi.mocked(decideOvertime).mockResolvedValue({...manual,state:'Pendiente RRHH'});
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><OvertimePage/></QueryClientProvider></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button',{name:'Aprobar como supervisor'}));
  await waitFor(()=>{expect(decideOvertime).toHaveBeenCalledWith(3,'approve','','supervisor');});
  expect(screen.queryByRole('button',{name:'Cargar horas'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Generar planillas'})).not.toBeInTheDocument();
});

test('un operario que también supervisa puede abrir la solicitud ajena desde su notificación',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'empleado',employee_id:1,can_review_overtime:true,can_request_overtime:true});
  vi.mocked(getOvertime).mockResolvedValue({items:[{...manual,can_supervisor_resolve:true}],pending_manual:1});
  render(<MemoryRouter initialEntries={['/horas-extra?referencia=3']}><QueryClientProvider client={new QueryClient()}><OvertimePage/></QueryClientProvider></MemoryRouter>);
  expect(await screen.findByRole('button',{name:'Aprobar como supervisor'})).toBeVisible();
  expect(screen.getByText('Operario sintético')).toBeVisible();
});
