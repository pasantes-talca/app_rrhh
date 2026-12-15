import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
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

function show(role:string, roles:string[], temporary=false, path='/empleados') {
  const user: SessionUser = {id:1,username:"synthetic",display_name:"Persona",role,roles,employee_id:null,
    employee2_id:null,must_change_password:temporary,permissions:[]};
  vi.mocked(getCurrentUser).mockResolvedValue(user);
  render(<MemoryRouter initialEntries={[path]}><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
    <Routes><Route element={<AppLayout/>}><Route path={path} element={<Content filter={path!=='/vacaciones'}/>}/></Route></Routes>
  </QueryClientProvider></MemoryRouter>);
}

beforeEach(() => { vi.clearAllMocks(); window.localStorage.setItem("talca-theme","light"); vi.mocked(getNotifications).mockResolvedValue([]); });
afterEach(() => { cleanup(); window.localStorage.removeItem("talca-theme"); });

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
