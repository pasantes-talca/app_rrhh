import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getCurrentUser, getOvertime, importOvertime } from '../api/rrhh';
import { OvertimePage } from './overtime-page';

vi.mock('../api/rrhh', () => ({getCurrentUser:vi.fn(),getOvertime:vi.fn(),importOvertime:vi.fn(),clearOvertime:vi.fn(),createOvertime:vi.fn(),deleteOvertime:vi.fn(),decideOvertime:vi.fn()}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue({id:1,username:'rrhh',display_name:'Sintética',role:'recursos_humanos',employee_id:null,employee2_id:null,must_change_password:false,permissions:[]});
  vi.mocked(getOvertime).mockResolvedValue({items:[],pending_manual:0});
});
afterEach(cleanup);
async function upload() {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><OvertimePage/></QueryClientProvider></MemoryRouter>);
  const input = await screen.findByLabelText('Importar Veotime');
  fireEvent.change(input,{target:{files:[new File(['synthetic'],'veotime.xls')]}});
}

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
