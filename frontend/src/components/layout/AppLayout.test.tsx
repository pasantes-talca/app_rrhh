import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useOutletContext } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCurrentUser, getNotifications, type SessionUser } from "../../api/rrhh";
import { AppLayout } from "./AppLayout";
import { SectionCompanyFilter } from "../common/section-company-filter";

vi.mock("../../api/rrhh", () => ({getCurrentUser:vi.fn(),getNotifications:vi.fn(),logout:vi.fn()}));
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

test.each([false,true])('Mis horas extra aparece únicamente con habilitación de operario: %s',async operator=>{
  show('empleado',['empleado'],false,'/empleados',operator);
  await screen.findByText('Persona');
  if(operator)expect(screen.getByRole('link',{name:'Mis horas extra'})).toBeVisible();
  else expect(screen.queryByRole('link',{name:'Mis horas extra'})).not.toBeInTheDocument();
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

test.each(['empleado','supervisor','gerencia','recursos_humanos','administrador'])('el rol %s conserva las primeras seis secciones en el orden solicitado',async role=>{
  show(role,[role]);
  await screen.findByText('Persona');
  const sidebar=document.getElementById('appSidebar');
  if(!sidebar) throw new Error('Falta el menú lateral');
  const menu=within(sidebar).getByRole('navigation');
  expect(within(menu).getAllByRole('link').slice(0,6).map(link=>link.textContent)).toEqual(['Inicio','Estructura organizacional','Manual del trabajador','Nómina','Licencias','Vacaciones']);
  expect(within(menu).getByRole('link',{name:'Nómina'})).toHaveAttribute('href','/nomina');
  expect(within(menu).queryByRole('link',{name:/Enviar a RR/})).not.toBeInTheDocument();
  expect(within(menu).queryByRole('link',{name:'Mis solicitudes'})).not.toBeInTheDocument();
  expect(within(menu).queryByRole('link',{name:'Legajo de ingreso'})).not.toBeInTheDocument();
  expect(within(menu).queryByRole('link',{name:'Indicadores del proyecto'})).not.toBeInTheDocument();
  expect(within(menu).queryByRole('link',{name:'Fechas importantes'})).not.toBeInTheDocument();
  if(role==='empleado') expect(within(menu).getByRole('link',{name:'Mis documentos'})).toHaveAttribute('href','/documentos');
  if(role!=='administrador') expect(within(menu).queryByRole('link',{name:'Administración'})).not.toBeInTheDocument();
});
