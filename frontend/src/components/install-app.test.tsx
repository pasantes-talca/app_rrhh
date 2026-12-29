import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { InstallApp } from './install-app';
import { installSnapshot, requestAppInstall, startAppInstall, type AppInstallEvent } from '../lib/app-install';

let stop = () => { /* Sin registro aún. */ };
let standalone = false;
beforeEach(() => {
  standalone = false;
  sessionStorage.clear();
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query.includes('standalone') ? standalone : true, media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })));
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android Chrome');
  stop = startAppInstall();
});
afterEach(() => { cleanup(); stop(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function offer(outcome: 'accepted' | 'dismissed' = 'accepted', failure = false) {
  const event = new Event('beforeinstallprompt', {cancelable: true}) as AppInstallEvent;
  event.prompt = failure ? vi.fn().mockRejectedValue(new Error('Unavailable')) : vi.fn().mockResolvedValue(undefined);
  event.userChoice = Promise.resolve({outcome, platform: 'web'});
  act(() => { window.dispatchEvent(event); });
  return event;
}

test('captura el ofrecimiento antes del montaje y sólo instala con un clic', async () => {
  const event = offer();
  expect(event.defaultPrevented).toBe(true);
  expect(event.prompt).not.toHaveBeenCalled();
  render(<InstallApp/>);
  fireEvent.click(screen.getByRole('button', {name: 'Instalar aplicación'}));
  await waitFor(() => { expect(event.prompt).toHaveBeenCalledOnce(); });
  await waitFor(() => { expect(screen.queryByRole('complementary')).not.toBeInTheDocument(); });
});

test('iPhone muestra los pasos para Compartir y agregar a inicio', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone Safari');
  render(<InstallApp/>);
  fireEvent.click(screen.getByRole('button', {name: 'Instalar aplicación'}));
  expect(screen.getByText('Agregar a pantalla de inicio', {exact: true})).toBeVisible();
  expect(screen.getByText('Compartir', {exact: true})).toBeVisible();
  expect(screen.getByText('Agregar', {exact: true})).toBeVisible();
});

test('si el navegador no ofrece diálogo nativo, explica la alternativa', () => {
  render(<InstallApp/>);
  fireEvent.click(screen.getByRole('button', {name: 'Instalar aplicación'}));
  expect(screen.getByText('Agregar a pantalla de inicio', {exact: true})).toBeVisible();
  expect(screen.getByText(/Necesita conexión a Internet/)).toBeVisible();
});

test('minimizar conserva un acceso y no insiste en la siguiente visita de la sesión', () => {
  const {unmount} = render(<InstallApp/>);
  fireEvent.click(screen.getByRole('button', {name: 'Instalar aplicación'}));
  fireEvent.click(screen.getByRole('button', {name: 'Minimizar aviso de instalación'}));
  expect(screen.getByRole('button', {name: 'Instalar aplicación'})).toBeVisible();
  unmount();
  render(<InstallApp/>);
  expect(screen.getByRole('button', {name: 'Instalar aplicación'})).toBeVisible();
  expect(screen.queryByText('Talca Capital Humano en tu celular')).not.toBeInTheDocument();
});

test('ya instalada o ejecutándose como app no vuelve a ofrecer instalación', () => {
  standalone = true;
  const {rerender} = render(<InstallApp/>);
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  standalone = false;
  act(() => { window.dispatchEvent(new Event('appinstalled')); });
  rerender(<InstallApp/>);
  expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
});

test('por HTTP de la LAN dirige al sitio HTTPS, sin intentar instalar', () => {
  vi.stubGlobal('isSecureContext', false);
  const event = offer();
  render(<InstallApp/>);
  fireEvent.click(screen.getByRole('button', {name: 'Instalar aplicación'}));
  expect(screen.getByRole('link', {name: 'sitio seguro de TALCA'})).toHaveAttribute('href', 'https://rrhh.talca.com.ar');
  expect(screen.queryByRole('button', {name: 'Instalar aplicación'})).not.toBeInTheDocument();
  expect(event.prompt).not.toHaveBeenCalled();
});

test.each([false, true])('cancelación o error permite instalación manual, error=%s', async failure => {
  const event = offer('dismissed', failure);
  render(<InstallApp/>);
  fireEvent.click(screen.getByRole('button', {name: 'Instalar aplicación'}));
  expect(await screen.findByRole('status')).toHaveTextContent(failure ? 'no pudo abrir' : 'cancelada');
  expect(installSnapshot().prompt).toBeNull();
  await requestAppInstall();
  expect(event.prompt).toHaveBeenCalledOnce();
});

test('el aviso funciona cuando el almacenamiento del navegador no está disponible', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('Blocked'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Blocked'); });
  render(<InstallApp/>);
  fireEvent.click(screen.getByRole('button', {name: 'Instalar aplicación'}));
  fireEvent.click(screen.getByRole('button', {name: 'Minimizar aviso de instalación'}));
  expect(screen.getByRole('button', {name: 'Instalar aplicación'})).toBeVisible();
});
