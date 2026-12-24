import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { DashboardPage } from "./dashboard-page";

afterEach(cleanup);

test.each([true,false])("muestra el inicio sin acceso Enviar a RRHH (gestión: %s)", management => {
  const now = new Date();
  const client = new QueryClient();
  client.setQueryData(['featured-news'], [{ id: 11, title: 'Nueva persona', content: 'Mensaje de bienvenida', has_image: false, visible_to_all: true, is_important_date: false, important_date: null, company_id: null, sector_id: null, published_at: null, design: { template: 'bienvenida', data: { palette: 'azul', person_name: 'Persona de prueba', position: 'Puesto' } } }]);
  client.setQueryData(["dashboard", now.getFullYear(), now.getMonth() + 1], {
    name: "Persona", management, birthday_today: false,
    counts: {active_employees: 1, pending_licenses: 0, pending_overtime: 0, received_documents: 0, pending_receipts: 0},
    birthdays: [], work_anniversaries: [], upcoming_events: [], calendar_events: [], recent_licenses: [], recent_overtime: [], recent_documents: [], missing_birth_dates: 0, review_birth_dates: 0, missing_start_dates: 0,
  });
  render(<MemoryRouter><QueryClientProvider client={client}><DashboardPage /></QueryClientProvider></MemoryRouter>);
  expect(screen.getByRole("heading", { name: "Novedades" })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Leer noticia: Nueva persona' })).toHaveAttribute('href', '/noticias?referencia=11');
  expect(screen.getByText('Persona de prueba')).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /Buen día,/ })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Licencias pendientes/ })).toHaveAttribute("href", management?"/licencias?vista=gestion":"/licencias");
  expect(screen.getByRole('heading',{name:'Mis solicitudes'})).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Mi checklist" })).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { name: "Calendario" })).toHaveLength(1);
  const tools=document.querySelector('.dashboard-tools-grid');
  expect(tools?.querySelector('.rrhh-checklist')).not.toBeNull();
  expect(tools?.querySelector('.dashboard-calendar')).not.toBeNull();
  expect(screen.queryByRole("heading", { name: "Accesos rápidos" })).not.toBeInTheDocument();
  if(management) {
    expect(screen.getByRole("heading", { name: "Documentos recibidos" })).toBeInTheDocument();
  } else {
    expect(screen.getByRole("link", { name: /Documentos disponibles/ })).toHaveAttribute("href", "/documentos");
  }
  expect(screen.queryByRole("link", { name: /Enviar a RR/ })).not.toBeInTheDocument();
  expect(document.querySelector(".dashboard-welcome a")).toBeNull();
});

test('el calendario abre los eventos del día con enlaces, clases y manejo por teclado',()=>{
  const now=new Date();
  const day=`${String(now.getFullYear())}-${String(now.getMonth()+1).padStart(2,'0')}-10`;
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,retry:false}}});
  client.setQueryData(['dashboard',now.getFullYear(),now.getMonth()+1],{
    name:'Persona',management:true,birthday_today:false,
    counts:{active_employees:1,pending_licenses:0,pending_overtime:0,received_documents:0,pending_receipts:0},
    birthdays:[],work_anniversaries:[],upcoming_events:[],recent_licenses:[],recent_overtime:[],recent_documents:[],
    missing_birth_dates:0,review_birth_dates:0,missing_start_dates:0,
    calendar_events:[
      {date:day,title:'Noticia para todos',kind:'news',url:'/noticias?referencia=11'},
      {date:day,title:'Persona · Vacaciones · Pendiente',kind:'vacation',url:'/vacaciones?vista=gestion&referencia=12'},
      {date:day,title:'Persona · Licencia · Aprobada',kind:'leave',url:'/licencias?referencia=13'},
      {date:day,title:'Evento sin enlace permitido',kind:'holiday',url:'//external.invalid'},
      {date:day,title:'Aniversario laboral de prueba',kind:'work_anniversary'},
    ],
  });
  for(const key of ['featured-news','active-sanctions','checklist'])client.setQueryData([key],[]);
  render(<MemoryRouter><QueryClientProvider client={client}><DashboardPage/></QueryClientProvider></MemoryRouter>);
  const cell=screen.getByRole('button',{name:/^10 de .+: 4 eventos$/});
  expect(cell).toHaveAttribute('aria-pressed','false');
  fireEvent.keyDown(cell,{key:'Enter'});
  expect(cell).toHaveAttribute('aria-pressed','true');
  const detail=screen.getByRole('region',{name:'Eventos del día'});
  expect(within(detail).getByRole('link',{name:'Noticia para todos'})).toHaveAttribute('href','/noticias?referencia=11');
  expect(within(detail).getByRole('link',{name:'Persona · Vacaciones · Pendiente'})).toHaveAttribute('href','/vacaciones?vista=gestion&referencia=12');
  expect(within(detail).getByRole('link',{name:'Persona · Licencia · Aprobada'})).toHaveAttribute('href','/licencias?referencia=13');
  expect(within(detail).queryByRole('link',{name:'Evento sin enlace permitido'})).not.toBeInTheDocument();
  expect(document.querySelector('.calendar-markers .vacation-dot')).not.toBeNull();
  expect(document.querySelector('.calendar-markers .leave-dot')).not.toBeNull();
  expect(document.querySelector('.dashboard-calendar .anniversary-dot')).toBeNull();
  expect(document.querySelector('.dashboard-calendar')).not.toHaveTextContent('Aniversario laboral');
  fireEvent.click(within(detail).getByRole('button',{name:'Cerrar eventos'}));
  expect(screen.queryByRole('region',{name:'Eventos del día'})).not.toBeInTheDocument();
  fireEvent.click(cell);
  expect(screen.getByRole('region',{name:'Eventos del día'})).toBeInTheDocument();
});

