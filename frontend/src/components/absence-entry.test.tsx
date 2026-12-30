import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { AbsenceEntry } from './absence-entry';
import { createAbsence, getAbsenceEmployees, getAbsenceTypes } from '../api/rrhh';

vi.mock('../api/rrhh',()=>({createAbsence:vi.fn(),getAbsenceEmployees:vi.fn(),getAbsenceTypes:vi.fn()}));
beforeEach(()=>{
  vi.clearAllMocks();
  vi.mocked(getAbsenceEmployees).mockResolvedValue([{id:11,display_name:'Persona de prueba',employee_number:'02044',state:'Activo'}]);
  vi.mocked(getAbsenceTypes).mockResolvedValue([{code:5,category:'INJUSTIFICADA',description:'FALTA SIN AVISO'}]);
});
afterEach(cleanup);
function show(){
  const onSaved=vi.fn(),onClose=vi.fn();
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><AbsenceEntry onSaved={onSaved} onClose={onClose}/></QueryClientProvider>);
  return {onSaved,onClose};
}
async function fill(){
  await waitFor(()=>{expect(screen.getByLabelText('Empleado del ausentismo')).toBeEnabled();});
  fireEvent.change(screen.getByLabelText('Empleado del ausentismo'),{target:{value:'11'}});
  fireEvent.change(screen.getByLabelText('Tipo de ausentismo'),{target:{value:'5'}});
  fireEvent.change(screen.getByLabelText('Fecha de inicio'),{target:{value:'2026-12-30'}});
  fireEvent.change(screen.getByLabelText('Cantidad de días'),{target:{value:'4'}});
}
test('calcula fecha inclusiva, permite buscar la persona y envía IDs correctos',async()=>{
  vi.mocked(createAbsence).mockResolvedValue({id:1,employee_number:'02044',employee_name:'Persona de prueba',area:null,plant:null,type_code:5,category:'INJUSTIFICADA',description:'FALTA SIN AVISO',date_from:'2026-12-30',date_to:'2027-01-02',calendar_days:4});
  const {onSaved}=show();await fill();
  expect(screen.getByText('2/1/2027')).toBeVisible();
  fireEvent.submit(screen.getByRole('form',{name:'Cargar ausentismo'}));
  await waitFor(()=>{expect(onSaved).toHaveBeenCalledWith('2026-12-30');});
  const input=vi.mocked(createAbsence).mock.calls[0]?.[0];
  expect(input).toMatchObject({employee_id:11,type_code:5,date_from:'2026-12-30',days:4});
  expect(input?.reference).toMatch(/^[0-9a-f-]{36}$/);
});
test('conserva el borrador al fallar y reintenta con la misma referencia para evitar duplicados',async()=>{
  vi.mocked(createAbsence).mockRejectedValue(new Error('No se pudo guardar'));
  show();await fill();
  fireEvent.submit(screen.getByRole('form',{name:'Cargar ausentismo'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo guardar');
  expect(screen.getByLabelText('Cantidad de días')).toHaveValue(4);
  const first=vi.mocked(createAbsence).mock.calls[0]?.[0];
  fireEvent.submit(screen.getByRole('form',{name:'Cargar ausentismo'}));
  await waitFor(()=>{expect(createAbsence).toHaveBeenCalledTimes(2);});
  expect(vi.mocked(createAbsence).mock.calls[1]?.[0]).toEqual(first);
});
test('cancelar no envía la carga',async()=>{
  const {onClose}=show();await fill();
  fireEvent.click(screen.getByRole('button',{name:'Cancelar'}));
  expect(onClose).toHaveBeenCalledOnce();expect(createAbsence).not.toHaveBeenCalled();
});
