import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, test, vi } from 'vitest';
import { getNotifications, readNotification } from '../api/rrhh';
import { NotificationsPage } from './notifications-page';

vi.mock('../api/rrhh',()=>({getNotifications:vi.fn(),readNotification:vi.fn(),readAllNotifications:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});

test('el aviso de alta de Trilay muestra los datos y abre la ficha al marcarlo leído',async()=>{
  vi.mocked(getNotifications).mockResolvedValue([{id:31,title:'Nuevo empleado incorporado desde Trilay',
    message:'Nombre y apellido: Nueva Persona\nDNI: 39876543\nLegajo: NEW-AUTO\nEmpresa: Sin empresa\nUsuario del sistema: pnueva',
    kind:'alta_trilay',read:false,created_at:'2026-12-22T13:00:00Z',target_url:'/empleados/15?company=',target_label:'Ver ficha de Nueva Persona'}]);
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
