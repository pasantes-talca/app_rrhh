import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { NewsInput } from '../../api/rrhh';
import { fixedNewsOccasions, newNewsDesign, newsEditorTypes, newsTemplates, newsOccasions, isPatrioticOccasion } from '../../lib/news-design';
import { NewsDesigner } from './news-designer';
import { NewsPoster } from './news-poster';
import { newsReferenceCopy } from '../../lib/news-reference';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function Editor() {
  const [form, setForm] = useState<NewsInput>({ title: '', content: '', visibleToAll: true, isImportantDate: false, importantDate: '' });
  return <NewsDesigner form={form} onChange={setForm}/>;
}
function renderEditor() {
  render(<Editor/>);
  selectType('Comunicado');
}

function selectType(name: string) {
  const template = newsEditorTypes.find(item => item.name === name);
  if (!template) throw new Error('Tipo de noticia desconocido');
  fireEvent.change(screen.getByLabelText('Tipo de noticia', { exact: true }), { target: { value: template.id } });
}
function expectSelectedType(name: string) {
  expect(screen.getByLabelText('Tipo de noticia', { exact: true })).toHaveValue(newsEditorTypes.find(item => item.name === name)?.id);
}

for (const id of fixedNewsOccasions) test(`selecciona el JPG fijo de ${id} sin recrearlo ni pedir imagen adjunta`, () => {
  render(<Editor/>);
  const occasion = newsOccasions.find(item => item.id === id);
  if (!occasion) throw new Error('Falta la referencia del formato');
  const patriotic = isPatrioticOccasion(occasion.id);
  selectType(patriotic ? 'Días patrios' : 'Fecha especial');
  fireEvent.change(screen.getByLabelText(patriotic ? 'Día patrio' : 'Diseño de la pieza'), { target: { value: id } });
  expect(screen.queryByLabelText('Título', { exact: true })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Contenido')).not.toBeInTheDocument();
  expect(screen.queryByRole('group', { name: 'Color de la pieza' })).not.toBeInTheDocument();
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', `/api/v1/news/artworks/${id}`);
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeDisabled();
  const probe = document.querySelector('[data-original-probe]');
  if (!probe) throw new Error('Falta la comprobación del original');
  fireEvent.load(probe);
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  expect(document.querySelector('input[type=file]')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'En Inicio' }));
  expect(document.querySelector(`.news-banner-occasion--${id}`)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Noticia completa' })).toBeVisible();
  expect(document.querySelector('.news-banner-visual img')).toHaveAttribute('src', `/api/v1/news/artworks/${id}`);
  expect(document.querySelector('.news-banner-logo, .news-poster-art')).not.toBeInTheDocument();
});

test('pausas activas permite editar el aviso, los encuentros y quién coordina, conservándolos al cambiar de vista o tipo', () => {
  render(<Editor/>);
  selectType('Pausas activas');
  fireEvent.change(screen.getByLabelText('Aviso de los encuentros'), { target: { value: 'Nuevos encuentros de prueba' } });
  fireEvent.change(screen.getByLabelText('Quién coordina'), { target: { value: 'Persona sintética' } });
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Martes 6/7\nMartes 13/7\n\nMueve el cuerpo, despeja la mente!' } });
  const preview = screen.getByRole('complementary');
  expect(within(preview).getByText('Nuevos encuentros de prueba')).toBeVisible();
  expect(within(preview).getByText('Persona sintética')).toBeVisible();
  expect(document.querySelector('input[type=file]')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Fecha del encuentro')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'En Inicio' }));
  expect(within(preview).getByText('Persona sintética')).toBeVisible();
  expect(within(preview).getByText('Nuevos encuentros de prueba')).toBeVisible();
  selectType('Nacimiento');
  selectType('Pausas activas');
  expect(screen.getByLabelText('Aviso de los encuentros')).toHaveValue('Nuevos encuentros de prueba');
  expect(screen.getByLabelText('Quién coordina')).toHaveValue('Persona sintética');
  fireEvent.click(screen.getByRole('button', { name: 'Noticia completa' }));
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
});

test('primero pide el tipo y después muestra únicamente los datos correspondientes', () => {
  render(<Editor/>);
  expect(screen.getByLabelText('Tipo de noticia', { exact: true })).toHaveValue('');
  expect(screen.queryByRole('checkbox', { name: 'Elegir formato automáticamente' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Título', { exact: true })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Nombre del bebé')).not.toBeInTheDocument();
  selectType('Nacimiento');
  expect(screen.getByLabelText('Nombre del bebé')).toBeVisible();
  expect(screen.getByLabelText('Fecha de nacimiento')).toBeVisible();
  expect(screen.queryByLabelText('Lugar')).not.toBeInTheDocument();
  const type = screen.getByLabelText('Tipo de noticia', { exact: true });
  const details = screen.getByLabelText('Nombre del bebé');
  expect(type.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Título', { exact: true }), { target: { value: 'Invitación al brindis' } });
  expectSelectedType('Nacimiento');
  selectType('Evento o invitación');
  expect(screen.getByLabelText('Lugar')).toBeVisible();
  expect(screen.queryByLabelText('Nombre del bebé')).not.toBeInTheDocument();
});

test('ofrece todos los formatos y actualiza la vista previa conservando el texto personalizado', () => {
  renderEditor();
  expect(within(screen.getByLabelText('Tipo de noticia', { exact: true })).getAllByRole('option')).toHaveLength(newsEditorTypes.length + 1);
  selectType('Nuevo ingreso');
  fireEvent.change(screen.getByLabelText('Nombre de la persona'), { target: { value: 'Persona de prueba' } });
  fireEvent.change(screen.getByLabelText('Puesto o cargo'), { target: { value: 'Nuevo puesto' } });
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Mi mensaje personalizado' } });
  const preview = screen.getByRole('complementary', { name: 'Vista previa de la noticia' });
  expect(within(preview).getByText('Persona de prueba')).toBeVisible();
  expect(within(preview).getByText('Nuevo puesto')).toBeVisible();
  selectType('Nacimiento');
  expect(screen.getByLabelText('Contenido')).toHaveValue('Mi mensaje personalizado');
  selectType('Nuevo ingreso');
  expect(screen.getByLabelText('Nombre de la persona')).toHaveValue('Persona de prueba');
  expect(screen.getByLabelText('Puesto o cargo')).toHaveValue('Nuevo puesto');
});

test('cumpleaños admite agregar, editar y quitar personas sin tocar fichas', () => {
  renderEditor();
  selectType('Cumpleaños del mes');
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
  selectType('Evento o invitación');
  fireEvent.change(screen.getByLabelText('Fecha del encuentro'), { target: { value: '2027-01-10' } });
  fireEvent.change(screen.getByLabelText('Lugar'), { target: { value: 'Nuestra planta' } });
  fireEvent.click(screen.getByLabelText('Mostrar «Reprogramado»'));
  fireEvent.click(screen.getByRole('button', { name: 'Naranja' }));
  const preview = screen.getByRole('complementary', { name: 'Vista previa de la noticia' });
  expect(within(preview).getByText('REPROGRAMADO')).toBeVisible();
  expect(within(preview).getByText('Nuestra planta')).toBeVisible();
  expect(within(preview).getByLabelText('10 de enero de 2027')).toBeVisible();
  expect(preview.querySelector('.news-palette--naranja')).not.toBeNull();
});

test.each(newsTemplates.map(item => item.id))('renderiza %s con texto escapado y sin HTML inyectado', template => {
  render(<NewsPoster title="Título de prueba" content={'<script>alert(1)</script>'} design={newNewsDesign(template)}/>);
  expect(screen.getByRole('heading', { name: 'Título de prueba' })).toBeVisible();
  expect(screen.getByText('<script>alert(1)</script>')).toBeVisible();
  expect(document.querySelector('script')).toBeNull();
});

test('escribir no detecta otro formato ni ofrece sugerencias automáticas', () => {
  renderEditor();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: '¡Nació un bebé!' } });
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Felicitamos por el nacimiento de su hija.' } });
  expectSelectedType('Comunicado');
  expect(screen.queryByRole('checkbox', { name: 'Elegir formato automáticamente' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Aplicar formato/ })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Nombre del bebé')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Contenido')).toHaveValue('Felicitamos por el nacimiento de su hija.');
  selectType('Nacimiento');
  expect(screen.getByLabelText('Nombre del bebé')).toBeVisible();
  expect(screen.getByLabelText('Contenido')).toHaveValue('Felicitamos por el nacimiento de su hija.');
});

test('un formato elegido manualmente no cambia al escribir otro tema', () => {
  renderEditor();
  selectType('Nuevo ingreso');
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Nacimiento' } });
  expectSelectedType('Nuevo ingreso');
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Cumpleaños y jubilación' } });
  expectSelectedType('Nuevo ingreso');
  expect(screen.getByLabelText('Puesto o cargo')).toBeVisible();
});

test('conserva el formato guardado al editar hasta cambiarlo desde el selector', () => {
  function SavedEditor() {
    const [form, setForm] = useState<NewsInput>({ title: 'Día del Padre', content: 'Texto guardado', design: newNewsDesign('comunicado'), visibleToAll: true, isImportantDate: false, importantDate: '' });
    return <NewsDesigner form={form} onChange={setForm}/>;
  }
  render(<SavedEditor/>);
  expect(screen.queryByRole('checkbox', { name: 'Elegir formato automáticamente' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Contenido corregido' } });
  expectSelectedType('Comunicado');
  expect(screen.queryByRole('button', { name: /Aplicar formato/ })).not.toBeInTheDocument();
  selectType('Fecha especial');
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'padre' } });
  expectSelectedType('Fecha especial');
  expect(screen.queryByLabelText('Contenido')).not.toBeInTheDocument();
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/padre');
  expect(screen.getByRole('complementary')).toHaveTextContent('Formato aplicado: Día del Padre');
});

test('la variante de valores sólo cambia desde su selector', () => {
  renderEditor();
  selectType('Nuestros valores');
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'recursos' } });
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Cuidado de los recursos' } });
  expect(screen.getByRole('button', { name: 'Verde' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('complementary').querySelector('.news-occasion--recursos')).not.toBeNull();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Cumpleaños y jubilación' } });
  expectSelectedType('Nuestros valores');
  expect(screen.getByLabelText('Diseño de la pieza')).toHaveValue('recursos');
  expect(screen.getByRole('complementary').querySelector('.news-occasion--recursos')).not.toBeNull();
});

test('prueba 3 recibe un formato general sin inventar un tipo de noticia', () => {
  renderEditor();
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'prueba 3' } });
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Un texto de prueba' } });
  expectSelectedType('Comunicado');
  const preview = screen.getByRole('complementary');
  expect(within(preview).getByText('Comunicado Talca')).toBeVisible();
  expect(within(preview).getByRole('heading', { name: 'prueba 3' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Le damos la bienvenida a nuestro nuevo compañero.' } });
  expectSelectedType('Comunicado');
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

test('Navidad selecciona su JPG y vuelve a seleccionarlo después de usar el formato general', () => {
  renderEditor();
  selectType('Fecha especial');
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'navidad' } });
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/navidad');
  expect(screen.queryByLabelText('Contenido')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'general' } });
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'navidad' } });
  expect(screen.queryByRole('checkbox', { name: 'Elegir formato automáticamente' })).not.toBeInTheDocument();
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/navidad');
});

test.each(newsTemplates.filter(item => !['jubilacion', 'afiche'].includes(item.id)))('$name no pide imagen ni deja un espacio vacío para fotos', template => {
  renderEditor();
  selectType(template.name);
  expect(document.querySelector('input[type=file]')).toBeNull();
  expect(screen.getByRole('complementary').querySelector('.news-photo-placeholder')).toBeNull();
  expect(screen.getByText('Este formato no necesita foto ni imagen adjunta. Se arma con los datos que completás.')).toBeVisible();
});

test('la foto de jubilación es opcional y queda en su borrador al cambiar a nacimiento o afiche', () => {
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:foto-de-prueba'), revokeObjectURL: vi.fn() });
  const changed = vi.fn();
  function DraftEditor() {
    const [form, setForm] = useState<NewsInput>({ title: '', content: '', visibleToAll: true, isImportantDate: false, importantDate: '' });
    return <NewsDesigner form={form} onChange={next => { changed(next); setForm(next); }}/>;
  }
  render(<DraftEditor/>);
  selectType('Jubilación');
  const photo = screen.getByLabelText('Foto para la jubilación (opcional)');
  expect(photo).not.toBeRequired();
  expect(screen.getByRole('complementary').querySelector('.news-photo-placeholder')).toBeNull();
  const file = new File(['synthetic'], 'foto.png', { type: 'image/png' });
  fireEvent.change(photo, { target: { files: [file] } });
  expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ image: file }));
  selectType('Nacimiento');
  expect(changed.mock.lastCall?.[0]).not.toHaveProperty('image');
  expect(screen.getByRole('complementary').querySelector('.news-poster-photo')).toBeNull();
  selectType('Afiche ya diseñado');
  expect(screen.getByLabelText('Adjuntar afiche completo')).toBeRequired();
  expect(changed.mock.lastCall?.[0]).not.toHaveProperty('image');
  selectType('Jubilación');
  expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ image: file }));
  fireEvent.click(screen.getByRole('button', { name: 'Quitar imagen elegida' }));
  selectType('Nacimiento');
  selectType('Jubilación');
  expect(changed.mock.lastCall?.[0]).not.toHaveProperty('image');
});

test('conserva la imagen de un nacimiento ya guardado sin pedir otra', () => {
  render(<NewsDesigner form={{ title: 'Nacimiento', content: 'Mensaje guardado', design: newNewsDesign('nacimiento'), visibleToAll: true, isImportantDate: false, importantDate: '' }} existingImage="/api/v1/news/15/image?manage=1" onChange={vi.fn()}/>);
  expect(document.querySelector('input[type=file]')).toBeNull();
  expect(screen.getByRole('complementary').querySelector('.news-poster-photo')).toHaveAttribute('src', '/api/v1/news/15/image?manage=1');
  expect(screen.getByText('Esta noticia ya tenía una imagen guardada; se conserva sin pedirte otra.')).toBeVisible();
});

test('una fecha fija no ofrece restaurar textos ni exportar una imagen ausente', () => {
  renderEditor();
  selectType('Fecha especial');
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'navidad' } });
  const probe = document.querySelector('[data-original-probe]');
  if (!probe) throw new Error('Falta la comprobación');
  fireEvent.error(probe);
  expect(screen.getByText(/Falta incorporar el JPG original/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Restaurar textos y diseño de referencia' })).not.toBeInTheDocument();
  expectSelectedType('Fecha especial');
  expect(screen.getByRole('complementary')).not.toHaveTextContent('Somos Talca');
  expect(screen.getByRole('complementary')).not.toHaveTextContent('Capital Humano');
});

test('el colaborador y el saludo completan el texto original del nacimiento sin pisar un mensaje personalizado', () => {
  renderEditor();
  selectType('Nacimiento');
  fireEvent.change(screen.getByLabelText('Nombre del colaborador o colaboradora'), { target: { value: 'Persona de prueba' } });
  expect(screen.getByLabelText<HTMLTextAreaElement>('Contenido').value).toContain('nuestro Colaborador Persona de prueba por el nacimiento de su hijo.');
  fireEvent.change(screen.getByLabelText('Saludo de nacimiento'), { target: { value: 'hija' } });
  expect(screen.getByLabelText('Título', { exact: true })).toHaveValue('¡Bienvenida!');
  expect(screen.getByLabelText<HTMLTextAreaElement>('Contenido').value).toContain('nuestro colaborador Persona de prueba por el nacimiento de su hija.');
  fireEvent.change(screen.getByLabelText('Contenido'), { target: { value: 'Mensaje personalizado que se conserva' } });
  fireEvent.change(screen.getByLabelText('Nombre del colaborador o colaboradora'), { target: { value: 'Otro nombre' } });
  expect(screen.getByLabelText('Contenido')).toHaveValue('Mensaje personalizado que se conserva');
});

test('completar los años actualiza el texto original del aniversario', () => {
  renderEditor();
  selectType('Aniversario');
  fireEvent.change(screen.getByLabelText('Años que celebramos'), { target: { value: '21' } });
  expect(screen.getByLabelText<HTMLTextAreaElement>('Contenido').value).toContain('21 AÑOS DE HISTORIA NOS UNEN.');
  expect(screen.getByRole('complementary')).toHaveTextContent('HOY CELEBRAMOS 21 AÑOS');
});

test('las piezas de referencia no inventan frases fuera del contenido original', () => {
  const design = { ...newNewsDesign('valor'), data: { ...newNewsDesign('valor').data, occasion: 'flexibilidad' as const, palette: 'amarillo' as const } };
  const original = newsReferenceCopy(design);
  render(<NewsPoster {...original} design={design}/>);
  const message = document.querySelector('.news-reference-message');
  expect(Array.from(message?.querySelectorAll('p') ?? [], item => item.textContent).join('\n\n')).toBe(original.content);
});

test('Días patrios ofrece Independencia y San Martín con sus JPG originales', () => {
  renderEditor();
  selectType('Días patrios');
  const occasion = screen.getByLabelText('Día patrio');
  expect(within(occasion).getAllByRole('option').map(item => item.textContent)).toEqual(['Día de la Independencia', 'Gral. San Martín', 'Día de la Bandera', 'Revolución de Mayo']);
  expect(occasion).toHaveValue('patria');
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/patria');
  fireEvent.change(occasion, { target: { value: 'san_martin' } });
  expectSelectedType('Días patrios');
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/san_martin');
  expect(document.querySelector('input[type=file]')).toBeNull();
});

test('conserva borradores separados de Días patrios y las otras fechas especiales', () => {
  renderEditor();
  selectType('Fecha especial');
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'madre' } });
  selectType('Días patrios');
  fireEvent.change(screen.getByLabelText('Día patrio'), { target: { value: 'san_martin' } });
  selectType('Fecha especial');
  expect(screen.getByLabelText('Diseño de la pieza')).toHaveValue('madre');
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/madre');
  selectType('Días patrios');
  expect(screen.getByLabelText('Día patrio')).toHaveValue('san_martin');
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/san_martin');
});

test('un día patrio guardado aparece en su nueva categoría sin cambiar sus datos al abrirlo', () => {
  const changed = vi.fn();
  render(<NewsDesigner form={{ title: 'Mi título guardado', content: 'Mi texto guardado', design: { template: 'efemeride', data: { occasion: 'san_martin', palette: 'azul' } }, visibleToAll: true, isImportantDate: false, importantDate: '' }} onChange={changed}/>);
  expectSelectedType('Días patrios');
  expect(screen.getByLabelText('Día patrio')).toHaveValue('san_martin');
  expect(screen.getByLabelText('Título', { exact: true })).toHaveValue('Mi título guardado');
  expect(screen.getByLabelText('Contenido')).toHaveValue('Mi texto guardado');
  expect(changed).not.toHaveBeenCalled();
});

test('un texto original guardado con saltos de Windows sigue reconociéndose al elegir otro día patrio', () => {
  function SavedEditor() {
    const design = { template: 'efemeride' as const, data: { occasion: 'patria' as const, palette: 'celeste' as const, reference: true } };
    const original = newsReferenceCopy(design);
    const [form, setForm] = useState<NewsInput>({ title: original.title, content: original.content.replace(/\n/g, '\r\n'), design, visibleToAll: true, isImportantDate: false, importantDate: '' });
    return <NewsDesigner form={form} onChange={setForm}/>;
  }
  render(<SavedEditor/>);
  fireEvent.change(screen.getByLabelText('Día patrio'), { target: { value: 'san_martin' } });
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/san_martin');
});

test('al editar una pieza fija usa su copia guardada y vuelve al catálogo solo para otra ocasión', () => {
  const readiness = vi.fn();
  function SavedFixedEditor() {
    const [form, setForm] = useState<NewsInput>({ title: 'DÍA DE LA MADRE', content: 'Texto original', design: { template: 'efemeride', data: { palette: 'azul', occasion: 'madre', fixed_artwork: true } }, visibleToAll: true, isImportantDate: false, importantDate: '' });
    return <NewsDesigner form={form} onChange={setForm} existingImage="/api/v1/news/23/image?manage=1" onPublishReadyChange={readiness}/>;
  }
  render(<SavedFixedEditor/>);
  expect(readiness).toHaveBeenLastCalledWith(false);
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/23/image?manage=1');
  const load = () => {
    const probe = document.querySelector('[data-original-probe]');
    if (!probe) throw new Error('Falta el original');
    fireEvent.load(probe);
  };
  load();
  expect(readiness).toHaveBeenLastCalledWith(true);
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'padre' } });
  expect(readiness).toHaveBeenLastCalledWith(false);
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/artworks/padre');
  load();
  expect(readiness).toHaveBeenLastCalledWith(true);
  fireEvent.change(screen.getByLabelText('Diseño de la pieza'), { target: { value: 'madre' } });
  expect(screen.getByRole('complementary').querySelector('.news-fixed-artwork img')).toHaveAttribute('src', '/api/v1/news/23/image?manage=1');
  selectType('Comunicado');
  expect(readiness).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole('complementary').querySelector('img.news-original-image')).not.toBeInTheDocument();
  selectType('Afiche ya diseñado');
  expect(screen.getByLabelText('Adjuntar afiche completo')).toBeRequired();
});
