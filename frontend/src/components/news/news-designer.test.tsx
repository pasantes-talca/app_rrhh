import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { NewsInput } from '../../api/rrhh';
import { newNewsDesign, newsTemplates } from '../../lib/news-design';
import { NewsDesigner } from './news-designer';
import { NewsPoster } from './news-poster';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function Editor() {
  const [form, setForm] = useState<NewsInput>({ title: '', content: '', visibleToAll: true, isImportantDate: false, importantDate: '' });
  return <NewsDesigner form={form} onChange={setForm}/>;
}
function renderEditor() {
  render(<Editor/>);
  fireEvent.click(screen.getByText('Cambiar formato', { exact: true }));
}

test('ofrece todos los formatos y actualiza la vista previa conservando el texto personalizado', () => {
  renderEditor();
  expect(screen.getAllByRole('radio')).toHaveLength(10);
  fireEvent.click(screen.getByRole('radio', { name: 'Nuevo ingreso' }));
  fireEvent.change(screen.getByLabelText('Nombre de la persona'), { target: { value: 'Persona de prueba' } });
  fireEvent.change(screen.getByLabelText('Puesto o cargo'), { target: { value: 'Nuevo puesto' } });
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Mi mensaje personalizado' } });
  const preview = screen.getByRole('complementary', { name: 'Vista previa de la noticia' });
  expect(within(preview).getByText('Persona de prueba')).toBeVisible();
  expect(within(preview).getByText('Nuevo puesto')).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'Nacimiento' }));
  expect(screen.getByLabelText('Contenido')).toHaveValue('Mi mensaje personalizado');
  fireEvent.click(screen.getByRole('radio', { name: 'Nuevo ingreso' }));
  expect(screen.getByLabelText('Nombre de la persona')).toHaveValue('Persona de prueba');
  expect(screen.getByLabelText('Puesto o cargo')).toHaveValue('Nuevo puesto');
});

test('cumpleaños admite agregar, editar y quitar personas sin tocar fichas', () => {
  renderEditor();
  fireEvent.click(screen.getByRole('radio', { name: 'Cumpleaños del mes' }));
  expect(screen.getByRole('button', { name: 'Quitar persona 1' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Nombre 1'), { target: { value: 'Persona Uno' } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar persona' }));
  fireEvent.change(screen.getByLabelText('Nombre 2'), { target: { value: 'Persona Dos' } });
  const preview = screen.getByRole('complementary', { name: 'Vista previa de la noticia' });
  expect(within(preview).getAllByRole('listitem')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Quitar persona 1' }));
  expect(screen.getByLabelText('Nombre 1')).toHaveValue('Persona Dos');
  expect(within(preview).getAllByRole('listitem')).toHaveLength(1);
});

test('evento muestra datos de encuentro, color y aviso de reprogramación', () => {
  renderEditor();
  fireEvent.click(screen.getByRole('radio', { name: 'Evento o invitación' }));
  fireEvent.change(screen.getByLabelText('Fecha del encuentro'), { target: { value: '2027-01-10' } });
  fireEvent.change(screen.getByLabelText('Lugar'), { target: { value: 'Nuestra planta' } });
  fireEvent.click(screen.getByLabelText('Mostrar «Reprogramado»'));
  fireEvent.click(screen.getByRole('button', { name: 'Naranja' }));
  const preview = screen.getByRole('complementary', { name: 'Vista previa de la noticia' });
  expect(within(preview).getByText('Reprogramado')).toBeVisible();
  expect(within(preview).getByText('Nuestra planta')).toBeVisible();
  expect(within(preview).getByText(/10 de enero de 2027/)).toBeVisible();
  expect(preview.querySelector('.news-palette--naranja')).not.toBeNull();
});

test.each(newsTemplates.map(item => item.id))('renderiza %s con texto escapado y sin HTML inyectado', template => {
  render(<NewsPoster title="Título de prueba" content={'<script>alert(1)</script>'} design={newNewsDesign(template)}/>);
  expect(screen.getByRole('heading', { name: 'Título de prueba' })).toBeVisible();
  expect(screen.getByText('<script>alert(1)</script>')).toBeVisible();
  expect(document.querySelector('script')).toBeNull();
});

test('escribir reconoce el formato, conserva el mensaje y habilita sus datos', () => {
  renderEditor();
  expect(screen.getByRole('checkbox', { name: 'Elegir formato automáticamente' })).toBeChecked();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: '¡Nació un bebé!' } });
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Felicitamos por el nacimiento de su hija.' } });
  expect(screen.getByRole('radio', { name: 'Nacimiento' })).toBeChecked();
  expect(screen.getByRole('status')).toHaveTextContent('Formato detectado: Nacimiento');
  expect(screen.getByLabelText('Nombre del bebé')).toBeVisible();
  expect(screen.getByLabelText('Contenido')).toHaveValue('Felicitamos por el nacimiento de su hija.');
});

test('un formato elegido manualmente no cambia al escribir otro tema', () => {
  renderEditor();
  fireEvent.click(screen.getByRole('radio', { name: 'Nuevo ingreso' }));
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Nacimiento' } });
  expect(screen.getByRole('radio', { name: 'Nuevo ingreso' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Elegir formato automáticamente' })).not.toBeChecked();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Elegir formato automáticamente' }));
  expect(screen.getByRole('radio', { name: 'Nacimiento' })).toBeChecked();
});

test('no cambia el formato guardado al editar hasta activar la detección', () => {
  function SavedEditor() {
    const [form, setForm] = useState<NewsInput>({ title: 'Día del Padre', content: 'Texto guardado', design: newNewsDesign('comunicado'), visibleToAll: true, isImportantDate: false, importantDate: '' });
    return <NewsDesigner form={form} onChange={setForm}/>;
  }
  render(<SavedEditor/>);
  fireEvent.click(screen.getByText('Cambiar formato', { exact: true }));
  expect(screen.getByRole('checkbox', { name: 'Elegir formato automáticamente' })).not.toBeChecked();
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Contenido corregido' } });
  expect(screen.getByRole('radio', { name: 'Comunicado' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar formato: Día del Padre' }));
  expect(screen.getByRole('checkbox', { name: 'Elegir formato automáticamente' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Fecha especial' })).toBeChecked();
  expect(screen.getByLabelText('Contenido')).toHaveValue('Contenido corregido');
  expect(screen.getByRole('complementary')).toHaveTextContent('Formato aplicado: Día del Padre');
});

test('reconoce variantes de valores y avisa de mezclas ambiguas', () => {
  renderEditor();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Cuidado de los recursos' } });
  expect(screen.getByRole('button', { name: 'Verde' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('complementary').querySelector('.news-occasion--recursos')).not.toBeNull();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Cumpleaños y jubilación' } });
  expect(screen.getByRole('status')).toHaveTextContent('combina varios tipos');
  expect(screen.getByRole('radio', { name: 'Comunicado' })).toBeChecked();
});

test('prueba 3 recibe un formato general sin inventar un tipo de noticia', () => {
  renderEditor();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'prueba 3' } });
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Un texto de prueba' } });
  expect(screen.getByRole('radio', { name: 'Comunicado' })).toBeChecked();
  expect(screen.getByRole('status')).toHaveTextContent('Se aplica el diseño general de Talca');
  const preview = screen.getByRole('complementary');
  expect(within(preview).getByText('Comunicado Talca')).toBeVisible();
  expect(within(preview).getByRole('heading', { name: 'prueba 3' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Le damos la bienvenida a nuestro nuevo compañero.' } });
  expect(screen.getByRole('radio', { name: 'Nuevo ingreso' })).toBeChecked();
});

test('alterna noticia completa e Inicio, mantiene los datos y no permite navegar desde la muestra', () => {
  renderEditor();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Nuevo compañero' } });
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Un mensaje de bienvenida' } });
  fireEvent.click(screen.getByRole('button', { name: 'En Inicio' }));
  const preview = screen.getByRole('complementary');
  expect(preview.querySelector('.news-banner')).toBeInTheDocument();
  expect(within(preview).queryByRole('link')).not.toBeInTheDocument();
  expect(within(preview).getByText('Nuevo compañero')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Título corregido' } });
  expect(within(preview).getByText('Título corregido')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Noticia completa' }));
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  expect(within(preview).getByRole('heading', { name: 'Título corregido' })).toBeVisible();
  expect(preview.querySelector('.news-banner')).toBeNull();
});
