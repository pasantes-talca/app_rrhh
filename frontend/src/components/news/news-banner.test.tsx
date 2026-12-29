import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, test } from 'vitest';
import type { NewsItem } from '../../api/rrhh';
import { newNewsDesign, newsTemplates } from '../../lib/news-design';
import { NewsBanner } from './news-banner';

afterEach(cleanup);
const base: NewsItem = { id: 73, title: 'Noticia de prueba', content: 'Mensaje para el equipo', has_image: false, visible_to_all: true, is_important_date: false, important_date: null, company_id: null, sector_id: null, published_at: '2026-12-24T12:00:00Z' };
const show = (item: NewsItem) => render(<MemoryRouter><div className="original-dashboard"><NewsBanner item={item}/></div></MemoryRouter>);

test('las noticias fijas muestran el JPG guardado completo sin decoraciones ni logotipo agregado', () => {
  show({ ...base, has_image: true, design: { template: 'efemeride', data: { palette: 'azul', occasion: 'trabajador', fixed_artwork: true } } });
  expect(screen.getByRole('img')).toHaveAttribute('src', '/api/v1/news/73/image');
  expect(screen.getByRole('link')).toHaveClass('news-banner-fixed');
  expect(document.querySelector('.news-banner-logo, .news-poster-art, .news-banner-message')).not.toBeInTheDocument();
});

test.each(newsTemplates.map(item => item.id))('Inicio presenta %s en un banner y enlaza al registro correcto', template => {
  show({ ...base, design: newNewsDesign(template) });
  const link = screen.getByRole('link', { name: 'Leer noticia: Noticia de prueba' });
  expect(link).toHaveAttribute('href', '/noticias?referencia=73');
  expect(within(link).getByRole('heading', { level: 3, name: base.title })).toBeVisible();
  expect(within(link).getByText(base.content)).toBeVisible();
  expect(link).toHaveClass(`news-banner--${template}`);
  expect(link.querySelector('.news-poster-sheet')).toBeNull();
});

test('conserva la variante y los datos guardados sin volver a detectar el título', () => {
  show({ ...base, title: 'prueba 3', design: { template: 'bienvenida', data: { palette: 'lila', person_name: 'Persona de prueba', position: 'Ayudante de reparto' } } });
  expect(screen.getByRole('link')).toHaveClass('news-palette--lila', 'news-banner--bienvenida');
  expect(screen.getByText('Persona de prueba')).toBeVisible();
  expect(screen.getByText('Ayudante de reparto')).toBeVisible();
});

test('cumpleaños resume la lista sin perder el acceso a las demás personas', () => {
  show({ ...base, design: { template: 'cumpleanos', data: { palette: 'azul', month: 12, people: Array.from({ length: 8 }, (_, index) => ({ day: index + 1, name: `Persona ${String(index + 1)}` })) } } });
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(screen.getByText('Y 5 personas más · Ver lista completa')).toBeVisible();
  expect(screen.getByText('Cumpleaños de Diciembre')).toBeVisible();
});

test('el evento muestra fecha, horario, lugar y reprogramación', () => {
  show({ ...base, design: { template: 'evento', data: { palette: 'azul', event_date: '2027-01-10', time_from: '18:00', time_until: '20:00', place: 'Nuestra planta', rescheduled: true } } });
  expect(screen.getByText('Reprogramado')).toBeVisible();
  expect(screen.getByText(/10 de enero de 2027 · 18:00 a 20:00 h/)).toBeVisible();
  expect(screen.getByText('Nuestra planta')).toBeVisible();
});

test('mantiene el afiche como imagen completa y resume texto largo de forma explícita', () => {
  show({ ...base, content: 'Texto largo. '.repeat(40), has_image: true, design: newNewsDesign('afiche') });
  expect(screen.getByRole('img', { name: 'Afiche: Noticia de prueba' })).toHaveAttribute('src', '/api/v1/news/73/image');
  expect(document.querySelector('.news-banner-message')?.textContent).toMatch(/…$/);
  expect(screen.getByText('Leer noticia completa')).toBeVisible();
});

test('noticias anteriores sin diseño usan un comunicado y no revelan rutas de gestión', () => {
  show({ ...base, has_image: true });
  expect(screen.getByRole('link')).toHaveClass('news-banner--comunicado');
  expect(document.querySelector('.news-banner-photo')).toHaveAttribute('src', '/api/v1/news/73/image');
});

test('Inicio conserva literal el contenido de referencia, sin cortar la cadena ni agregar frases al nacimiento', () => {
  const content = 'Le damos la bienvenida a la familia Talca.\n\nTexto original sin reformular. '.repeat(8);
  show({ ...base, content, design: { template: 'nacimiento', data: { reference: true, palette: 'celeste', collaborator: 'Persona', event_date: '2026-12-28' } } });
  expect(document.querySelector('.news-banner-message')?.textContent).toBe(content);
  expect(screen.queryByText(/Una alegría que compartimos con/)).not.toBeInTheDocument();
  expect(screen.getByText('Nació el 28/12')).toBeVisible();
});
