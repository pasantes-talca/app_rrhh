import { cleanup,fireEvent,render,screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach,expect,test,vi } from "vitest";
import { PasswordInput } from "./password-input";

afterEach(cleanup);

test('empieza oculta y alterna sin cambiar el valor ni enviar el formulario',()=>{
  const submit=vi.fn();
  render(<form onSubmit={submit}><label htmlFor="secret">Contraseña</label><PasswordInput id="secret" name="password" defaultValue="Synthetic!2026" autoComplete="current-password" required minLength={8}/></form>);
  const input=screen.getByLabelText('Contraseña');
  expect(input).toHaveAttribute('type','password');
  const show=screen.getByRole('button',{name:'Mostrar contraseña'});
  expect(show).toHaveAttribute('type','button');
  expect(show).toHaveAttribute('aria-controls','secret');
  fireEvent.click(show);
  expect(input).toHaveAttribute('type','text');
  expect(input).toHaveValue('Synthetic!2026');
  const hide=screen.getByRole('button',{name:'Ocultar contraseña'});
  expect(hide).toHaveAttribute('aria-pressed','true');
  fireEvent.click(hide);
  expect(input).toHaveAttribute('type','password');
  expect(input).toHaveAttribute('autocomplete','current-password');
  expect(input).toHaveAttribute('required');
  expect(submit).not.toHaveBeenCalled();
});

test('cada campo tiene visibilidad independiente y conserva la referencia al input',()=>{
  const ref=createRef<HTMLInputElement>();
  render(<><label>Actual<PasswordInput ref={ref}/></label><label>Nueva<PasswordInput/></label></>);
  const input=screen.getByLabelText('Actual');
  expect(ref.current).toBe(input);
  const buttons=screen.getAllByRole('button',{name:'Mostrar contraseña'});
  if(!buttons[0]) throw new Error('Falta el botón de visibilidad');
  fireEvent.click(buttons[0]);
  expect(input).toHaveAttribute('type','text');
  expect(screen.getByLabelText('Nueva')).toHaveAttribute('type','password');
});

test('si el campo está deshabilitado tampoco permite revelar la contraseña',()=>{
  render(<PasswordInput aria-label="Contraseña" disabled defaultValue="Synthetic!2026"/>);
  expect(screen.getByRole('button',{name:'Mostrar contraseña'})).toBeDisabled();
  expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type','password');
});
