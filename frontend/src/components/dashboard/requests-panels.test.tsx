import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getApprovalInbox, getWorkflows } from '../../api/workflows';
import { RequestsPanels } from './requests-panels';

vi.mock('../../api/workflows',()=>({getApprovalInbox:vi.fn(),getWorkflows:vi.fn()}));
beforeEach(()=>{
  vi.clearAllMocks();
  vi.mocked(getWorkflows).mockResolvedValue({items:[{id:1,key:'tramite-1',kind:'perfil',title:'Mis datos',employee_name:'Persona',status:'Pendiente',created_at:'2026-12-16',observation:'',has_attachment:false,url:'/mis-solicitudes?tramite=1'}],page:1,page_size:6,total:1});
  vi.mocked(getApprovalInbox).mockResolvedValue({items:[],page:1,page_size:6,total:0,can_review:false,notice:''});
});
afterEach(cleanup);
function show(){render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><RequestsPanels/></QueryClientProvider></MemoryRouter>);}

test('seguimiento propio en Inicio abre el detalle sin agregar botones de aprobación',async()=>{
  show();
  expect(await screen.findByRole('link',{name:/Mis datos/})).toHaveAttribute('href','/mis-solicitudes?tramite=1');
  expect(getWorkflows).toHaveBeenCalledWith(false,1,6);
  expect(screen.queryByRole('button',{name:'Aprobar'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Pendientes de mi aprobación'})).not.toBeInTheDocument();
});

test('bandeja separada de pendientes abre la sección y la etapa autorizadas',async()=>{
  vi.mocked(getApprovalInbox).mockResolvedValue({items:[{key:'licencia-5',title:'Vacaciones',employee_name:'Personal a cargo',status:'Pendiente',stage:'Revisión del supervisor',created_at:'2026-12-16',url:'/vacaciones?vista=gestion&referencia=5'}],page:1,page_size:6,total:1,can_review:true,notice:''});
  show();
  const panel=await screen.findByRole('region',{name:'Pendientes de mi aprobación'});
  const link=await within(panel).findByRole('link',{name:/Vacaciones/});
  expect(link).toHaveAttribute('href','/vacaciones?vista=gestion&referencia=5');
  expect(link).toHaveTextContent('Personal a cargo');
  expect(link).toHaveTextContent('Revisión del supervisor');
  expect(screen.getByRole('heading',{name:'Mis solicitudes'})).toBeVisible();
});

test('no trunca el historial y pagina sin mezclarlo con las aprobaciones',async()=>{
  const data=await getWorkflows();
  vi.mocked(getWorkflows).mockResolvedValue({...data,total:8});
  show();
  const panel=screen.getByRole('region',{name:'Mis solicitudes'});
  fireEvent.click(await within(panel).findByRole('button',{name:'Siguiente'}));
  expect(await within(panel).findByText('Página 2 de 2')).toBeVisible();
  expect(getWorkflows).toHaveBeenCalledWith(false,2,6);
});
