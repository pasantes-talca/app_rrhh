import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {useState} from 'react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import {dismissNotification,getNotifications,readNotification,type NotificationItem} from '../../api/rrhh';
import {NotificationsBell} from './notifications-bell';

vi.mock('../../api/rrhh',()=>({getNotifications:vi.fn(),readNotification:vi.fn(),readAllNotifications:vi.fn(),dismissNotification:vi.fn()}));
const notice:NotificationItem={id:1,title:'Vacaciones aprobadas',message:'Tu solicitud fue aprobada.',kind:'vacaciones',read:false,created_at:'2026-12-23T12:00:00Z',target_url:'/vacaciones'};
let rows:NotificationItem[];
beforeEach(()=>{vi.clearAllMocks();rows=[{...notice}];vi.mocked(getNotifications).mockImplementation(()=>Promise.resolve(rows));});
afterEach(cleanup);
function Example(){const[open,setOpen]=useState(false);return <><NotificationsBell open={open} onOpenChange={setOpen}/><button>Fuera de la lista</button></>;}
function mount(){render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><Example/></QueryClientProvider></MemoryRouter>);}

test('marca como leído desde la campana sin navegar ni quitar el aviso',async()=>{
  vi.mocked(readNotification).mockImplementation(()=>{rows=rows.map(item=>({...item,read:true}));return Promise.resolve();});
  mount();fireEvent.click(await screen.findByRole('button',{name:'Notificaciones: 1 sin leer'}));
  fireEvent.click(screen.getByRole('button',{name:'Marcar como leída: Vacaciones aprobadas'}));
  await screen.findByRole('button',{name:'Notificaciones: 0 sin leer'});
  expect(screen.getByRole('region',{name:'Notificaciones recientes'})).toBeVisible();
  expect(screen.getByRole('article',{name:notice.title})).toBeVisible();
  expect(screen.getByRole('link',{name:'Ver historial completo'})).toHaveAttribute('href','/notificaciones');
});

test('la cruz quita sólo de la campana después de confirmación del servidor',async()=>{
  vi.mocked(dismissNotification).mockImplementation(()=>{rows=[];return Promise.resolve();});
  mount();fireEvent.click(await screen.findByRole('button',{name:'Notificaciones: 1 sin leer'}));
  fireEvent.click(screen.getByRole('button',{name:'Quitar de la campanita: Vacaciones aprobadas'}));
  await waitFor(()=>{expect(dismissNotification).toHaveBeenCalledWith(1,expect.anything());});
  expect(await screen.findByRole('status')).toHaveTextContent('Sigue en tu historial');
  expect(screen.queryByRole('article',{name:notice.title})).not.toBeInTheDocument();
  expect(readNotification).not.toHaveBeenCalled();
});

test('si falla quitar, mantiene el aviso y muestra el error',async()=>{
  vi.mocked(dismissNotification).mockRejectedValue(new Error('No se pudo quitar el aviso'));
  mount();fireEvent.click(await screen.findByRole('button',{name:'Notificaciones: 1 sin leer'}));
  fireEvent.click(screen.getByRole('button',{name:'Quitar de la campanita: Vacaciones aprobadas'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo quitar');
  expect(screen.getByRole('article',{name:notice.title})).toBeVisible();
});

test('cierra con Escape o clic afuera y no crea enlaces externos',async()=>{
  rows=[{...notice,target_url:'//example.invalid'}];
  mount();const trigger=await screen.findByRole('button',{name:'Notificaciones: 1 sin leer'});
  fireEvent.click(trigger);
  expect(within(screen.getByRole('article')).queryByRole('link')).not.toBeInTheDocument();
  fireEvent.keyDown(document,{key:'Escape'});
  expect(trigger).toHaveFocus();expect(trigger).toHaveAttribute('aria-expanded','false');
  fireEvent.click(trigger);fireEvent.pointerDown(screen.getByRole('button',{name:'Fuera de la lista'}));
  expect(trigger).toHaveAttribute('aria-expanded','false');
});
