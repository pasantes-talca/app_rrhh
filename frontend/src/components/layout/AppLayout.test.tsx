import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useOutletContext } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCurrentUser, getNotifications, logout, type SessionUser } from "../../api/rrhh";
import { AppLayout } from "./AppLayout";
import { SectionCompanyFilter } from "../common/section-company-filter";

vi.mock("../../api/rrhh", () => ({getCurrentUser:vi.fn(),getNotifications:vi.fn(),logout:vi.fn(),readNotification:vi.fn(),readAllNotifications:vi.fn(),dismissNotification:vi.fn()}));
vi.mock("../common/company-filter", () => ({CompanyFilter:() => <div data-testid="company-selector">Selector de empresas</div>}));

function Content({filter=true}:{filter?:boolean}) {
  const {canFilterCompany} = useOutletContext<{canFilterCompany:boolean}>();
  return <section><h1>Título de la sección</h1><p>Filtro de inicio: {canFilterCompany ? "habilitado" : "oculto"}</p>{filter && <SectionCompanyFilter/>}</section>;
}

function show(role:string, roles:string[], temporary=false, path='/empleados', operator=false) {
  const user: SessionUser = {id:1,username:"synthetic",display_name:"Persona",role,roles,employee_id:null,
    employee2_id:null,must_change_password:temporary,permissions:[],can_request_overtime:operator};
  vi.mocked(getCurrentUser).mockResolvedValue(user);
  render(<MemoryRouter initialEntries={[path]}><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
    <Routes><Route element={<AppLayout/>}><Route path={path} element={<Content filter={path!=='/vacaciones'}/>}/></Route></Routes>
  </QueryClientProvider></MemoryRouter>);
}

beforeEach(() => { vi.clearAllMocks(); window.localStorage.setItem("talca-theme","light"); vi.mocked(getNotifications).mockResolvedValue([]); });
afterEach(() => { cleanup(); window.localStorage.removeItem("talca-theme"); });

test('muestra Talca Capital Humano en la marca del portal', async () => {
  show('empleado', ['empleado']);
  const brand = await screen.findByRole('link', {name: 'Talca Capital Humano'});
  expect(brand).toHaveAttribute('href', '/');
  expect(brand).toHaveTextContent('Capital Humano');
  expect(brand).not.toHaveTextContent('Siempre con vos');
});

test.each([0,1,12,100])('contador de notificaciones legible y accesible: %s',async count=>{
  vi.mocked(getNotifications).mockResolvedValue(Array.from({length:count},(_,index)=>({
    id:index+1,title:'Aviso',message:'Mensaje de prueba',kind:'general',read:false,created_at:'2026-12-23T12:00:00Z',
  })));
  show('empleado',['empleado']);
  const button=await screen.findByRole('button',{name:`Notificaciones: ${String(count)} sin leer`});
  const badge=button.querySelector('.notification-badge');
  if(count===0)expect(badge).toBeNull();
  else{
    expect(badge).toHaveTextContent(count<100?String(count):'99+');
    expect(badge).toHaveAttribute('aria-hidden','true');
  }
  fireEvent.click(button);
  expect(button).toHaveAttribute('aria-expanded','true');
});

test.each([false,true])('Mis horas extra aparece únicamente con habilitación de operario: %s',async operator=>{
  show('empleado',['empleado'],false,'/empleados',operator);
  await screen.findByText('Persona');
  if(operator)expect(screen.getByRole('link',{name:'Mis horas extra'})).toBeVisible();
  else expect(screen.queryByRole('link',{name:'Mis horas extra'})).not.toBeInTheDocument();
});

test('menú de usuario abre, navega a perfil, cierra con Escape y permite cerrar sesión',async()=>{
  show('recursos_humanos',['recursos_humanos']);
  await screen.findByText('Persona');
  const trigger=screen.getByRole('button',{name:'Menú de usuario'});
  fireEvent.click(trigger);
  const popup=document.getElementById('account-actions');
  if(!popup)throw new Error('Falta el menú de cuenta');
  expect(within(popup).getByRole('link',{name:'Mi perfil'})).toHaveAttribute('href','/perfil');
  fireEvent.keyDown(document,{key:'Escape'});
  expect(trigger).toHaveAttribute('aria-expanded','false');
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  fireEvent.pointerDown(document.body);
  expect(trigger).toHaveAttribute('aria-expanded','false');
  fireEvent.click(trigger);
  vi.mocked(logout).mockResolvedValue();
  const actions=document.getElementById('account-actions');
  if(!actions)throw new Error('Falta el menú de cuenta');
  fireEvent.click(within(actions).getByRole('button',{name:'Cerrar sesión'}));
  await waitFor(()=>{expect(logout).toHaveBeenCalledOnce();});
});

test.each(["empleado","recursos_humanos","administrador"])("%s sin Gerencia no ve los filtros", async role => {
  show(role,[role]);
  await screen.findByText("Filtro de inicio: oculto");
  expect(screen.queryByTestId("company-selector")).not.toBeInTheDocument();
  expect(screen.getByRole('link',{name:'Manual del trabajador'})).toHaveAttribute('href','/manual-del-trabajador');
});

test.each(["gerencia","recursos_humanos"])("%s con Gerencia puede usar ambos selectores", async role => {
  show(role,[role,"gerencia"]);
  await screen.findByText("Filtro de inicio: habilitado");
  expect(screen.getByTestId("company-selector")).toBeVisible();
  expect(screen.getByRole('heading',{level:1}).compareDocumentPosition(screen.getByTestId('company-selector')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole('link',{name:'Manual del trabajador'})).toHaveAttribute('href','/manual-del-trabajador');
});

test("el cambio de contraseña pendiente sigue ocultando filtros", async () => {
  show("gerencia",["gerencia"],true);
  await screen.findByText("Filtro de inicio: oculto");
  expect(screen.queryByTestId("company-selector")).not.toBeInTheDocument();
});

test('Vacaciones no tiene un selector global por encima del módulo', async () => {
  show('gerencia',['gerencia'],false,'/vacaciones');
  await screen.findByText('Filtro de inicio: habilitado');
  expect(screen.queryByTestId('company-selector')).not.toBeInTheDocument();
});

test.each(['empleado','supervisor','gerencia','recursos_humanos','administrador'])('el rol %s muestra Inicio primero y el resto de módulos en orden alfabético español',async role=>{
  show(role,[role]);
  await screen.findByText('Persona');
  const sidebar=document.getElementById('appSidebar');
  if(!sidebar) throw new Error('Falta el menú lateral');
  const menu=within(sidebar).getByRole('navigation');
  const labels=within(menu).getAllByRole('link').map(link=>link.textContent);
  expect(labels[0]).toBe('Inicio');
  expect(labels.filter(label=>label==='Inicio')).toHaveLength(1);
  expect(labels.slice(1)).toEqual([...labels.slice(1)].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})));
  expect(labels.indexOf('Nómina')).toBeLessThan(labels.indexOf('Noticias'));
  if(role==='administrador')expect(labels.slice(0,3)).toEqual(['Inicio','Administración','Ausentismo']);
  expect(within(menu).queryByRole('link',{name:'Archivo privado'})).not.toBeInTheDocument();
  expect(within(menu).getByRole('link',{name:'Nómina'})).toHaveAttribute('href','/nomina');
  expect(within(menu).getByRole('link',{name:'Valores'})).toHaveAttribute('href','/valores');
  expect(within(menu).queryByRole('link',{name:/Enviar a RR/})).not.toBeInTheDocument();
  expect(within(menu).queryByRole('link',{name:'Mis solicitudes'})).not.toBeInTheDocument();
  expect(within(menu).queryByRole('link',{name:'Legajo de ingreso'})).not.toBeInTheDocument();
  expect(within(menu).queryByRole('link',{name:'Indicadores del proyecto'})).not.toBeInTheDocument();
  expect(within(menu).queryByRole('link',{name:'Fechas importantes'})).not.toBeInTheDocument();
  if(role==='empleado') expect(within(menu).getByRole('link',{name:'Mis documentos'})).toHaveAttribute('href','/documentos');
  if(role!=='administrador') expect(within(menu).queryByRole('link',{name:'Administración'})).not.toBeInTheDocument();
});

test('roles combinados y habilitación de horas extra conservan el orden sin duplicar módulos',async()=>{
  show('empleado',['empleado','recursos_humanos','gerencia'],false,'/empleados',true);
  await screen.findByText('Persona');
  const menu=screen.getByRole('navigation',{name:'Menú principal'});
  const labels=within(menu).getAllByRole('link').map(link=>link.textContent);
  expect(labels[0]).toBe('Inicio');
  expect(labels.slice(1)).toEqual([...labels.slice(1)].sort((a,b)=>a.localeCompare(b,'es',{sensitivity:'base'})));
  expect(labels.filter(label=>label==='Horas extra')).toHaveLength(1);
  expect(within(menu).getByRole('link',{name:'Indicadores'})).toHaveAttribute('href','/indicadores');
  expect(within(menu).queryByRole('link',{name:'Administración'})).not.toBeInTheDocument();
});

test('Mis horas extra se ordena por el nombre que ve el empleado habilitado',async()=>{
  show('empleado',['empleado'],false,'/empleados',true);
  await screen.findByText('Persona');
  const menu=screen.getByRole('navigation',{name:'Menú principal'});
  const labels=within(menu).getAllByRole('link').map(link=>link.textContent);
  expect(labels.slice(labels.indexOf('Mis documentos'),labels.indexOf('Mis recibos')+1)).toEqual(['Mis documentos','Mis horas extra','Mis recibos']);
});
