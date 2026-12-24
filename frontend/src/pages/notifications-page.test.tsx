import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import { getNotificationHistory, readNotification, restoreNotification } from '../api/rrhh';
import { NotificationsPage } from './notifications-page';

vi.mock('../api/rrhh',()=>({getNotificationHistory:vi.fn(),readNotification:vi.fn(),readAllNotifications:vi.fn(),restoreNotification:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});

test('el aviso de alta de Trilay muestra los datos y abre la ficha al marcarlo leído',async()=>{
  vi.mocked(getNotificationHistory).mockResolvedValue({count:1,page:1,page_size:20,unread_count:1,items:[{id:31,title:'Nuevo empleado incorporado desde Trilay',
    message:'Nombre y apellido: Nueva Persona\nDNI: 39876543\nLegajo: NEW-AUTO\nEmpresa: Sin empresa\nUsuario del sistema: pnueva',
    kind:'alta_trilay',read:false,created_at:'2026-12-22T13:00:00Z',target_url:'/empleados/15?company=',target_label:'Ver ficha de Nueva Persona'}]});
  vi.mocked(readNotification).mockResolvedValue();
  render(<MemoryRouter initialEntries={['/notificaciones']}><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
    <Routes><Route path="/notificaciones" element={<NotificationsPage/>}/><Route path="/empleados/:id" element={<h1>Ficha de Nueva Persona</h1>}/></Routes>
  </QueryClientProvider></MemoryRouter>);
  const notice=await screen.findByRole('link',{name:/Nuevo empleado incorporado desde Trilay/});
  expect(notice).toHaveTextContent('DNI: 39876543');
  expect(notice).toHaveTextContent('Usuario del sistema: pnueva');
  expect(notice).toHaveAttribute('href','/empleados/15?company=');
  fireEvent.click(notice);
  expect(await screen.findByRole('heading',{name:'Ficha de Nueva Persona'})).toBeVisible();
  await waitFor(()=>{expect(readNotification).toHaveBeenCalledWith(31,expect.anything());});
});

test('el historial conserva avisos quitados y permite volver a mostrarlos sin eliminarlos',async()=>{
  vi.mocked(getNotificationHistory).mockResolvedValue({count:1,page:1,page_size:20,unread_count:0,items:[{
    id:40,title:'Aviso guardado',message:'Mensaje anterior',kind:'general',read:true,hidden_in_bell:true,created_at:'2026-12-22T13:00:00Z',
  }]});
  vi.mocked(restoreNotification).mockResolvedValue();
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><NotificationsPage/></QueryClientProvider></MemoryRouter>);
  expect(await screen.findByText('Quitada de la campanita')).toBeVisible();
  expect(screen.getByText('Mensaje anterior')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Volver a mostrar en la campanita: Aviso guardado'}));
  await waitFor(()=>{expect(restoreNotification).toHaveBeenCalledWith(40,expect.anything());});
  expect(await screen.findByRole('status')).toHaveTextContent('El aviso vuelve a mostrarse en la campanita');
});

test('pagina el historial y cambia de filtro volviendo a la primera página',async()=>{
  vi.mocked(getNotificationHistory).mockImplementation((page=1)=>Promise.resolve({count:25,page,page_size:20,unread_count:4,items:[]}));
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><NotificationsPage/></QueryClientProvider></MemoryRouter>);
  await screen.findByText('Página 1 de 2');
  fireEvent.click(screen.getByRole('button',{name:'Siguiente'}));
  await screen.findByText('Página 2 de 2');
  expect(getNotificationHistory).toHaveBeenCalledWith(2,'all');
  fireEvent.click(screen.getByRole('button',{name:'Sin leer'}));
  await screen.findByText('Página 1 de 2');
  expect(getNotificationHistory).toHaveBeenCalledWith(1,'unread');
});
