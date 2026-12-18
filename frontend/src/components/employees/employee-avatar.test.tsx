import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { EmployeeAvatar } from './employee-avatar';

afterEach(cleanup);
test('muestra una miniatura circular con carga diferida y nombre accesible', () => {
  render(<EmployeeAvatar name="Persona Sintética" photoUrl="/api/v1/employees/1/photo?v=one"/>);
  const photo = screen.getByRole('img', {name: 'Foto de Persona Sintética'});
  expect(photo).toHaveAttribute('loading', 'lazy');
  expect(photo).toHaveAttribute('width', '40');
  expect(photo).toHaveAttribute('src', '/api/v1/employees/1/photo?v=one');
});
test('sin foto muestra avatar sin solicitar una imagen vacía', () => {
  render(<EmployeeAvatar name="Persona Sintética"/>);
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Persona Sintética: sin foto de perfil disponible')).toBeVisible();
});
test('una imagen faltante muestra avatar y una nueva versión vuelve a cargar', () => {
  const {rerender} = render(<EmployeeAvatar name="Persona" photoUrl="/api/v1/employees/1/photo?v=old"/>);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  rerender(<EmployeeAvatar name="Persona" photoUrl="/api/v1/employees/1/photo?v=new"/>);
  expect(screen.getByRole('img')).toHaveAttribute('src', '/api/v1/employees/1/photo?v=new');
});
