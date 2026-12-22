import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createRef, useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { SearchableSelect } from './searchable-select';

afterEach(cleanup);

const names=<><option value="">Seleccionar</option><option value="11">Giuliana González</option><option value="12">Adriano</option><option value="13">Daniel</option></>;
function Example() {
  const [value,setValue]=useState('');
  return <form aria-label="Ficha"><label>Empleado<SearchableSelect name="employee_id" value={value} onChange={event=>{setValue(event.target.value);}}>{names}</SearchableSelect></label><input aria-label="Siguiente campo"/></form>;
}

test('filtra nombres sin acentos ni distinción de mayúsculas y guarda el ID, no el texto',()=>{
  render(<Example/>);
  fireEvent.click(screen.getByRole('combobox',{name:'Empleado'}));
  const input=screen.getByRole('combobox',{name:'Buscar opciones de Empleado'});
  expect(input).toHaveFocus();
  fireEvent.change(input,{target:{value:'GONZALEZ giuli'}});
  const list=screen.getByRole('listbox',{name:'Empleado'});
  expect(within(list).getAllByRole('option')).toHaveLength(1);
  fireEvent.click(within(list).getByRole('option',{name:'Giuliana González'}));
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(screen.getByRole('combobox',{name:'Empleado'})).toHaveValue('11');
  expect(screen.getByRole('combobox',{name:'Empleado'})).toHaveFocus();
  expect(new FormData(screen.getByRole<HTMLFormElement>('form',{name:'Ficha'})).get('employee_id')).toBe('11');
});

test('permite escribir desde el selector y seleccionar con flechas y Enter',()=>{
  render(<Example/>);
  const select=screen.getByRole('combobox',{name:'Empleado'});
  fireEvent.keyDown(select,{key:'d'});
  const input=screen.getByRole('combobox',{name:'Buscar opciones de Empleado'});
  expect(input).toHaveValue('d');
  // Adriano and Daniel both contain d; navigation does not commit a value yet.
  fireEvent.keyDown(input,{key:'ArrowDown'});
  expect(new FormData(screen.getByRole<HTMLFormElement>('form')).get('employee_id')).toBe('');
  fireEvent.keyDown(input,{key:'Enter'});
  expect(select).toHaveValue('13');
});

test('no permite inventar valores y Escape conserva la selección anterior',()=>{
  render(<label>Persona<SearchableSelect defaultValue="12">{names}</SearchableSelect></label>);
  const select=screen.getByRole('combobox',{name:'Persona'});
  fireEvent.click(select);
  const input=screen.getByRole('combobox',{name:'Buscar opciones de Persona'});
  fireEvent.change(input,{target:{value:'Inexistente'}});
  expect(screen.getByText('No hay opciones que coincidan.')).toBeVisible();
  fireEvent.keyDown(input,{key:'Enter'});
  expect(select).toHaveValue('12');
  fireEvent.keyDown(input,{key:'Escape'});
  expect(select).toHaveFocus();
  expect(select).toHaveValue('12');
});

test('cerrar afuera y reabrir limpia la búsqueda sin perder la opción elegida',()=>{
  render(<Example/>);
  const select=screen.getByRole('combobox',{name:'Empleado'});
  fireEvent.click(select);
  fireEvent.change(screen.getByRole('combobox',{name:'Buscar opciones de Empleado'}),{target:{value:'giuli'}});
  fireEvent.pointerDown(screen.getByLabelText('Siguiente campo'));
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  fireEvent.click(select);
  expect(screen.getByRole('combobox',{name:'Buscar opciones de Empleado'})).toHaveValue('');
  expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(4);
});

test('respeta disabled, fieldsets deshabilitados y required en los formularios',()=>{
  const {rerender}=render(<label>Persona<SearchableSelect required disabled>{names}</SearchableSelect></label>);
  fireEvent.click(screen.getByRole('combobox'));
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  rerender(<fieldset disabled><label>Persona<SearchableSelect required>{names}</SearchableSelect></label></fieldset>);
  fireEvent.click(screen.getByRole('combobox'));
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  rerender(<label>Persona<SearchableSelect required>{names}</SearchableSelect></label>);
  expect(screen.getByRole('combobox')).toBeInvalid();
});

test('respeta opciones y grupos deshabilitados y dispara onChange una sola vez',()=>{
  const change=vi.fn();
  render(<label>Persona<SearchableSelect onChange={change}><option value="">Seleccionar</option><optgroup label="Bloqueados" disabled><option value="11">Giuliana</option></optgroup><option value="12" disabled>Adriano</option><option value="13">Daniel</option></SearchableSelect></label>);
  fireEvent.click(screen.getByRole('combobox'));
  const list=screen.getByRole('listbox');
  fireEvent.click(within(list).getByRole('option',{name:/Giuliana/}));
  fireEvent.click(within(list).getByRole('option',{name:'Adriano'}));
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(within(list).getByRole('option',{name:'Daniel'}));
  expect(change).toHaveBeenCalledTimes(1);
});

test('conserva los eventos nativos y las referencias de los formularios existentes',()=>{
  const ref=createRef<HTMLSelectElement>();
  const change=vi.fn();
  render(<SearchableSelect ref={ref} aria-label="Persona" onChange={change}>{names}</SearchableSelect>);
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'12'}});
  expect(change).toHaveBeenCalledTimes(1);
  expect(ref.current?.value).toBe('12');
});

test('si cambia la lista mientras se busca, no permite seleccionar una opción vieja',async()=>{
  const change=vi.fn();
  const {rerender}=render(<SearchableSelect aria-label="Persona" onChange={change}>{names}</SearchableSelect>);
  fireEvent.click(screen.getByRole('combobox'));
  rerender(<SearchableSelect aria-label="Persona" onChange={change}><option value="13">Daniel</option></SearchableSelect>);
  await waitFor(()=>{expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(1);});
  expect(screen.queryByRole('option',{name:'Giuliana González'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('option',{name:'Daniel'}));
  expect(change).toHaveBeenCalledTimes(1);
});

test('al deshabilitar el selector abierto se cierra sin modificar su valor',async()=>{
  const {rerender}=render(<SearchableSelect aria-label="Persona" defaultValue="12">{names}</SearchableSelect>);
  fireEvent.click(screen.getByRole('combobox'));
  rerender(<SearchableSelect aria-label="Persona" disabled defaultValue="12">{names}</SearchableSelect>);
  await waitFor(()=>{expect(screen.queryByRole('listbox')).not.toBeInTheDocument();});
  expect(screen.getByRole('combobox')).toHaveValue('12');
});
