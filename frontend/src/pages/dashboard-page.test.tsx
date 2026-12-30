import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach } from "vitest";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { DashboardPage } from "./dashboard-page";

afterEach(cleanup);

test.each([true,false])("muestra el inicio sin acceso Enviar a RRHH (gestión: %s)", management => {
  const now = new Date();
  const client = new QueryClient();
  client.setQueryData(['company-scope'], { selected: [], companies: [], plazas: [], selected_plazas: [] });
  client.setQueryData(['featured-news'], [{ id: 11, title: 'Nueva persona', content: 'Mensaje de bienvenida', has_image: false, visible_to_all: true, is_important_date: false, important_date: null, company_id: null, sector_id: null, published_at: null, design: { template: 'bienvenida', data: { palette: 'azul', person_name: 'Persona de prueba', position: 'Puesto' } } }]);
  client.setQueryData(["dashboard", now.getFullYear(), now.getMonth() + 1], {
    name: "Persona", management, birthday_today: false,
    counts: {active_employees: 253, pending_vacations: 7, pending_licenses: 2, pending_overtime: 19, received_documents: 5, pending_receipts: 3},
    birthdays: [], work_anniversaries: [], upcoming_events: [], calendar_events: [], recent_licenses: [], recent_overtime: [], recent_documents: [], missing_birth_dates: 0, review_birth_dates: 0, missing_start_dates: 0,
  });
  render(<MemoryRouter><QueryClientProvider client={client}><Routes><Route element={<Outlet context={{darkMode:false,canFilterCompany:management}}/>}><Route index element={<DashboardPage/>}/></Route></Routes></QueryClientProvider></MemoryRouter>);
  expect(screen.getByRole("heading", { name: "Novedades" })).toBeInTheDocument();
  expect(screen.queryByText('COMUNICACIONES INTERNAS')).not.toBeInTheDocument();
  expect(screen.queryByText('Las mismas noticias publicadas para el personal')).not.toBeInTheDocument();
  expect(screen.queryByText('LO MÁS IMPORTANTE')).not.toBeInTheDocument();
  expect(screen.queryByText('Últimas comunicaciones de la empresa')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Leer noticia: Nueva persona' })).toHaveAttribute('href', '/noticias?referencia=11');
  expect(screen.getByText('Persona de prueba')).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: 'Buen día, Persona' })).toBeInTheDocument();
  expect(document.querySelector('.dashboard-welcome .eyebrow')).toHaveTextContent(/^MI ESPACIO$/);
  const welcome = document.querySelector('.dashboard-welcome');
  expect(welcome).toHaveClass('dashboard-welcome-talca');
  if(welcome instanceof HTMLElement) {
    expect(within(welcome).getByText('INICIO')).toBeVisible();
    expect(within(welcome).getByRole('img', { name: 'Talca Capital Humano' })).toHaveAttribute('src', '/logo-talca-capital-humano-ondas.png');
  }
  const date = now.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' });
  expect(document.querySelector('.dashboard-welcome p')?.textContent).toBe(date);
  expect(screen.queryByText(/Todo lo importante, en un solo lugar/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Este es el resumen de hoy/)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Licencias pendientes/ })).toHaveAttribute("href", management?"/licencias?vista=gestion":"/licencias");
  const stats = document.querySelector('.dashboard-stats');
  expect(stats).not.toBeNull();
  if (stats instanceof HTMLElement && management) {
    expect(within(stats).getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/empleados', '/vacaciones?vista=gestion', '/licencias?vista=gestion', '/documentos']);
    expect(within(stats).getByRole('link', { name: /Empleados activos/ })).toHaveTextContent('253');
    expect(within(stats).getByRole('link', { name: /Vacaciones pendientes de revisar/ })).toHaveTextContent('7');
    expect(within(stats).getByRole('link', { name: /Licencias pendientes/ })).toHaveTextContent('2');
    expect(within(stats).getByRole('link', { name: /Documentos recibidos/ })).toHaveTextContent('5');
    expect(within(stats).queryByRole('link', { name: /Horas extra/ })).not.toBeInTheDocument();
  }
  if (!management) expect(screen.queryByRole('link', { name: /Vacaciones pendientes de revisar/ })).not.toBeInTheDocument();
  if (stats instanceof HTMLElement && !management) {
    expect(within(stats).getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/documentos', '/licencias', '/vacaciones', '/recibos']);
    expect(within(stats).getByRole('link', { name: /Documentos disponibles/ })).toHaveTextContent('5');
    expect(within(stats).getByRole('link', { name: /Licencias pendientes/ })).toHaveTextContent('2');
    expect(within(stats).getByRole('link', { name: /Vacaciones pendientes/ })).toHaveTextContent('7');
    expect(within(stats).getByRole('link', { name: /Recibos pendientes/ })).toHaveTextContent('3');
    expect(within(stats).queryByRole('link', { name: /Empleados activos/ })).not.toBeInTheDocument();
  }
  expect(screen.queryByRole('heading',{name:'Mis solicitudes'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Pendientes de mi aprobación'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Licencias pendientes'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Horas extra pendientes'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Documentos recibidos'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Mis licencias'})).not.toBeInTheDocument();
  expect(screen.queryByRole('heading',{name:'Documentos recientes'})).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Mi checklist" })).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { name: "Calendario" })).toHaveLength(1);
  const tools=document.querySelector('.dashboard-tools-grid');
  expect(tools?.querySelector('.rrhh-checklist')).not.toBeNull();
  expect(tools?.querySelector('.dashboard-calendar')).not.toBeNull();
  expect(document.querySelectorAll('.dashboard-tools-grid')).toHaveLength(1);
  expect(screen.queryByRole('region', { name: 'Notificaciones' })).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Novedades' }).nextElementSibling).toBe(tools);
  const filters = document.querySelector('.company-filter-simple');
  if (management) {
    expect(filters?.querySelector('.company-filter-caption strong')).toHaveTextContent(/^Empleados$/);
    expect(tools?.nextElementSibling).toBe(filters);
    expect(filters?.nextElementSibling).toBe(stats);
  } else {
    expect(filters).toBeNull();
    expect(tools?.nextElementSibling).toBe(stats);
  }
  expect(stats?.nextElementSibling).toHaveClass('dashboard-people-dates');
  expect(screen.getByRole('region', { name: 'Cumpleaños personales' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Aniversarios laborales' })).toBeInTheDocument();
  const upcoming = screen.getByRole('heading', { name: 'Próximas fechas importantes' }).closest('section');
  expect(upcoming?.parentElement).toHaveClass('col-12');
  expect(upcoming?.parentElement).not.toHaveClass('col-xl-6');
  expect(screen.queryByRole("heading", { name: "Accesos rápidos" })).not.toBeInTheDocument();
  if(!management) {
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
    counts:{active_employees:1,pending_vacations:0,pending_licenses:0,pending_overtime:0,received_documents:0,pending_receipts:0},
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

