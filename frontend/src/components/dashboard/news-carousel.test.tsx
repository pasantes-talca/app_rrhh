import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { getFeaturedNews, type NewsItem } from '../../api/rrhh';
import { NewsCarousel } from './news-carousel';

vi.mock('../../api/rrhh', () => ({ getFeaturedNews: vi.fn() }));
const items: NewsItem[] = Array.from({ length: 6 }, (_, index) => ({ id: index + 1, title: `Noticia ${String(index + 1)}`, content: 'Información de la semana', has_image: false, visible_to_all: true, is_important_date: false, important_date: null, company_id: null, sector_id: null, published_at: '2026-12-30T12:00:00Z' }));
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function show(values?: NewsItem[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  if (values) client.setQueryData(['featured-news'], values);
  render(<MemoryRouter><QueryClientProvider client={client}><NewsCarousel management/></QueryClientProvider></MemoryRouter>);
  return client;
}

test('recorre las noticias verticalmente con flechas, teclado y desplazamiento nativo; oculta al foco las otras', () => {
  show(items);
  const viewport = screen.getByLabelText('Deslizar noticias');
  const positions = [0, 600, 1500, 2100, 2700, 3300];
  Array.from(viewport.children).forEach((slide, position) => { Object.defineProperty(slide, 'offsetTop', { value: positions[position] }); });
  const scrollTo = vi.fn((options?: ScrollToOptions | number) => { viewport.scrollTop = typeof options === 'number' ? options : options?.top ?? 0; fireEvent.scroll(viewport); });
  viewport.scrollTo = scrollTo;
  expect(screen.getByRole('region', { name: 'Novedades' })).toHaveClass('card');
  expect(screen.getByRole('heading', { name: 'Novedades', level: 2 })).toBeVisible();
  expect(document.querySelector('.dashboard-news-heading-icon')).toHaveAttribute('aria-hidden', 'true');
  expect(document.querySelector('.dashboard-news-heading-icon svg')).not.toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('1 de 6');
  expect(screen.getByRole('button', { name: 'Noticia anterior' })).toBeDisabled();
  expect(screen.getAllByRole('link', { name: /^Leer noticia:/ })).toHaveLength(1);
  expect(document.querySelectorAll('.dashboard-news-slide[inert]')).toHaveLength(5);
  fireEvent.click(screen.getByRole('button', { name: 'Noticia siguiente' }));
  expect(screen.getByRole('status')).toHaveTextContent('2 de 6');
  expect(screen.getByRole('link', { name: 'Leer noticia: Noticia 2' })).toHaveAttribute('href', '/noticias?referencia=2');
  fireEvent.keyDown(viewport, { key: 'End' });
  expect(screen.getByRole('status')).toHaveTextContent('6 de 6');
  expect(screen.getByRole('button', { name: 'Noticia siguiente' })).toBeDisabled();
  fireEvent.keyDown(viewport, { key: 'ArrowUp' });
  expect(screen.getByRole('status')).toHaveTextContent('5 de 6');
  viewport.scrollTop = 1200;
  fireEvent.scroll(viewport);
  expect(screen.getByRole('status')).toHaveTextContent('2 de 6');
  viewport.scrollTop = 1500;
  fireEvent.scroll(viewport);
  expect(screen.getByRole('status')).toHaveTextContent('3 de 6');
  fireEvent.keyDown(viewport, { key: 'Home' });
  expect(screen.getByRole('status')).toHaveTextContent('1 de 6');
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  fireEvent.click(screen.getByRole('button', { name: 'Noticia siguiente' }));
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 600, behavior: 'instant' });
  fireEvent.keyDown(viewport, { key: 'ArrowDown' });
  expect(screen.getByRole('status')).toHaveTextContent('3 de 6');
  fireEvent.keyDown(viewport, { key: 'PageDown' });
  expect(screen.getByRole('status')).toHaveTextContent('4 de 6');
  fireEvent.keyDown(viewport, { key: 'PageUp' });
  expect(screen.getByRole('status')).toHaveTextContent('3 de 6');
});

test('con una sola noticia no ofrece navegación y al cambiar los resultados reinicia el carrusel', () => {
  const client = show(items);
  const viewport = screen.getByLabelText('Deslizar noticias');
  Array.from(viewport.children).forEach((slide, position) => { Object.defineProperty(slide, 'offsetTop', { value: position * 600 }); });
  viewport.scrollTop = 3000;
  fireEvent.scroll(viewport);
  expect(screen.getByRole('status')).toHaveTextContent('6 de 6');
  act(() => { client.setQueryData(['featured-news'], [items[0]]); });
  return waitFor(() => {
    expect(screen.getByRole('status')).toHaveTextContent('1 de 1');
    expect(screen.queryByRole('button', { name: 'Noticia siguiente' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Leer noticia: Noticia 1' })).toBeInTheDocument();
  });
});

test('muestra el estado vacío sin controles ni textos eliminados', () => {
  show([]);
  expect(screen.getByText('Sin noticias en los últimos siete días')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Ver muro/ })).toHaveAttribute('href', '/noticias');
  expect(screen.queryByRole('button', { name: 'Noticia siguiente' })).not.toBeInTheDocument();
  expect(screen.queryByText('COMUNICACIONES INTERNAS')).not.toBeInTheDocument();
});

test('diferencia carga, error y reintento de una semana sin noticias', async () => {
  vi.mocked(getFeaturedNews).mockReturnValueOnce(new Promise(() => undefined)).mockResolvedValueOnce(items);
  const client = show();
  expect(screen.getByRole('status')).toHaveTextContent('Cargando novedades');
  await act(async () => { await client.cancelQueries({ queryKey: ['featured-news'] }); });
  vi.mocked(getFeaturedNews).mockReset().mockRejectedValueOnce(new Error('Sin conexión')).mockResolvedValueOnce(items);
  await act(async () => { await client.refetchQueries({ queryKey: ['featured-news'] }); });
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible actualizar');
  expect(screen.queryByText('Sin noticias en los últimos siete días')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByRole('link', { name: 'Leer noticia: Noticia 1' })).toBeInTheDocument();
});
