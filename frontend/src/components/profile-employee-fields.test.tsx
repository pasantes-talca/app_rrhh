import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ProfileEmployeeFields } from './profile-employee-fields';
import type { ProfileEmployeeField } from '../api/rrhh';

afterEach(cleanup);
const fields: ProfileEmployeeField[] = [
  {column:'banco',label:'Banco',group:'Datos bancarios',type:'text',read_only:false},
  {column:'fecha_egreso',label:'Fecha de egreso',group:'Datos laborales',type:'date',read_only:false},
  {column:'id_empleado',label:'ID del empleado de origen',group:'Información del sistema',type:'number',read_only:true},
  {column:'supervisor',label:'Supervisor (texto de origen)',group:'Datos laborales',type:'text',read_only:true},
];

test('muestra columnas agrupadas, valores, fechas y campos técnicos no editables',()=>{
  render(<ProfileEmployeeFields fields={fields} values={{banco:'Banco sintético',fecha_egreso:'2026-12-15',id_empleado:'123'}} onChange={vi.fn()}/>);
  expect(screen.getByText('Datos bancarios')).toBeVisible();
  expect(screen.getByRole('textbox',{name:'Banco'})).toHaveValue('Banco sintético');
  expect(screen.getByLabelText('Fecha de egreso')).toHaveAttribute('type','date');
  expect(screen.getByLabelText('ID del empleado de origen')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('ID del empleado de origen')).toHaveValue('123');
  expect(screen.getByLabelText('Supervisor (texto de origen)')).toHaveAttribute('readonly');
  expect(screen.getByText('Solo RRHH puede modificar el supervisor.')).toBeVisible();
});

test('actualiza solo la columna indicada y permite vaciar valores',()=>{
  const change=vi.fn();
  render(<ProfileEmployeeFields fields={fields} values={{banco:'Banco sintético'}} onChange={change}/>);
  fireEvent.change(screen.getByRole('textbox',{name:'Banco'}),{target:{value:'Otro banco'}});
  expect(change).toHaveBeenLastCalledWith('banco','Otro banco');
  fireEvent.change(screen.getByRole('textbox',{name:'Banco'}),{target:{value:''}});
  expect(change).toHaveBeenLastCalledWith('banco',null);
});
