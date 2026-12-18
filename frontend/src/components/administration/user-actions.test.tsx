import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { AdminUser } from '../../api/rrhh';
import { UserActions } from './user-actions';

afterEach(cleanup);
const user: AdminUser = {id: 7, username: 'synthetic', display_name: 'Persona', email: null,
  employee_id: null, role_id: 1, role: 'empleado', active: true, protected: true,
  editable: false, can_reset_password: true, last_access: null};

test('cuenta protegida permite restablecer sin permitir editar datos ni roles', () => {
  const reset = vi.fn();
  const edit = vi.fn();
  render(<UserActions user={user} onEdit={edit} onReset={reset}/>);
  expect(screen.queryByRole('button', {name: 'Editar'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', {name: 'Restablecer contraseña'}));
  expect(reset).toHaveBeenCalledOnce();
  expect(edit).not.toHaveBeenCalled();
});

test('la restricción explícita del servidor oculta restablecer aunque la cuenta sea editable', () => {
  render(<UserActions user={{...user, editable: true, can_reset_password: false}} onEdit={vi.fn()} onReset={vi.fn()}/>);
  expect(screen.getByRole('button', {name: 'Editar'})).toBeVisible();
  expect(screen.queryByRole('button', {name: 'Restablecer contraseña'})).not.toBeInTheDocument();
});

test('conserva el acceso para cuentas editables de un backend anterior', () => {
  render(<UserActions user={{...user, editable: true, can_reset_password: undefined}} onEdit={vi.fn()} onReset={vi.fn()}/>);
  expect(screen.getByRole('button', {name: 'Restablecer contraseña'})).toBeVisible();
});
