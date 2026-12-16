import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getOrganization, type Organization } from "../api/rrhh";
import { saveOrganization } from "../api/organization";
import { OrganizationPage } from "./organization-page";
import { MemoryRouter } from "react-router-dom";

vi.mock("../api/rrhh", () => ({ getOrganization: vi.fn() }));
vi.mock("../api/organization", () => ({ saveOrganization: vi.fn() }));

const chart: Organization = {
  site:"mendoza",site_label:"Mendoza",sites:[{value:"mendoza",label:"Mendoza"},{value:"salta",label:"Salta"}],
  version: "initial", updated_at: "2026-10-08", can_edit: true, editor_ready: true, total_people: 4,
  leadership: [{ title: "Dirección", name: "Persona Uno" }, { title: "Operaciones", name: "Persona Dos" }],
  areas: [{ name: "Área sintética", color: "red", icon: "bi-people", manager: { title: "Responsable", name: "Persona Tres" },
    teams: [{ title: "Equipo de prueba", members: ["Persona Cuatro"] }] }],
};

function show(value = chart) {
  vi.mocked(getOrganization).mockResolvedValue(structuredClone(value));
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><OrganizationPage/></QueryClientProvider></MemoryRouter>);
}

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test("muestra nombres, acentos y descarga PDF", async () => {
  show();
  expect(await screen.findByText("Área sintética")).toBeInTheDocument();
  expect(screen.getByText("Persona Cuatro")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Descargar PDF/ })).toHaveAttribute("href", "/api/v1/organization/pdf?site=mendoza");
});

test('recupera las tarjetas por defecto y conserva el documento original como vista opcional',async()=>{
  show({...chart,reference:{filename:'Original.pdf',sha256:'synthetic',matches_current:false,pages:[
    {title:'Vista general',url:'/api/v1/organization/reference/1?site=mendoza',width:2000,height:1000},
  ]}});
  expect(await screen.findByText('Persona Cuatro')).toBeVisible();
  expect(screen.getByRole('searchbox')).toBeVisible();
  expect(screen.getByRole('button',{name:'Secciones y equipos'})).toHaveAttribute('aria-pressed','true');
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Vista del documento'}));
  expect(screen.getByRole('img')).toHaveAttribute('src','/api/v1/organization/reference/1?site=mendoza');
  expect(screen.getByText('Persona Cuatro')).not.toBeVisible();
  expect(screen.getByText(/Hay una versión editable distinta/)).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Secciones y equipos'}));
  expect(screen.getByText('Persona Cuatro')).toBeVisible();
  expect(screen.getByRole('button',{name:'Secciones y equipos'})).toHaveAttribute('aria-pressed','true');
});

test('la vista de tarjetas conserva las dependencias y las ramificaciones de la estructura actual',async()=>{
  const area=chart.areas[0];
  if(!area)throw new Error('Falta el área de prueba');
  show({...chart,areas:[{...area,reports_to:'direccion',reporting_style:'funcional',operations_link:[0,0],teams:[{
    title:'Equipo principal',members:['Persona Cuatro'],children:[{title:'Subrama',members:['Persona Cinco']}],
  }]}]});
  expect(await screen.findByText('Área sintética')).toBeVisible();
  expect(screen.getByRole('heading',{name:'Equipo principal'})).toBeVisible();
  expect(screen.getByRole('heading',{name:'Subrama'})).toBeVisible();
  expect(screen.getByText('Persona Cinco')).toBeVisible();
  expect(screen.getByText('Vínculo funcional: Dirección')).toBeVisible();
  expect(screen.getByText('También depende de Gerencia de Operaciones.')).toBeVisible();
  expect(screen.getByText('Persona Cinco').closest('.org-subbranches')).not.toBeNull();
});

test("la búsqueda mantiene acentos, oculta áreas ajenas y permite volver al organigrama", async () => {
  show();
  await screen.findByText("Área sintética");
  fireEvent.change(screen.getByRole("searchbox"), {target:{value:"sintetica"}});
  expect(screen.getByText("Persona Cuatro")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"), {target:{value:"sin coincidencias"}});
  expect(screen.getByText("No encontramos coincidencias")).toBeInTheDocument();
  expect(screen.queryByText("Persona Cuatro")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name:"Ver organigrama completo"}));
  expect(screen.getByText("Persona Cuatro")).toBeInTheDocument();
});

test("un empleado no recibe controles de edición ni PDF", async () => {
  show({ ...chart, can_edit: false });
  await screen.findByText("Área sintética");
  expect(screen.queryByRole("button", { name: /Editar estructura/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Descargar PDF/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", {name:"Ver organigrama de Salta"})).toBeEnabled();
});

test("alterna sedes sin mezclar áreas y actualiza el PDF y la sede del borrador", async () => {
  show();
  await screen.findByText("Área sintética");
  const firstArea = chart.areas[0];
  if (!firstArea) throw new Error("Falta el área de prueba");
  const salta: Organization = {...chart,site:"salta",site_label:"Salta",version:"initial-salta",
    areas:[{...firstArea,name:"Área de Salta"}]};
  vi.mocked(getOrganization).mockImplementation((_query,site) => Promise.resolve(structuredClone(site==="salta"?salta:chart)));
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"sin coincidencias"}});
  fireEvent.click(screen.getByRole("button",{name:"Ver organigrama de Salta"}));
  expect(await screen.findByText("Área de Salta")).toBeVisible();
  expect(screen.queryByText("Área sintética")).not.toBeInTheDocument();
  expect(screen.getByRole("searchbox")).toHaveValue("");
  expect(screen.getByRole("button",{name:"Ver organigrama de Salta"})).toHaveAttribute("aria-pressed","true");
  expect(screen.getByRole("link",{name:/Descargar PDF/})).toHaveAttribute("href","/api/v1/organization/pdf?site=salta");
  fireEvent.click(screen.getByRole("button",{name:/Editar estructura/}));
  expect(screen.getByText(/nueva versión de Salta/)).toBeVisible();
  vi.spyOn(window,"confirm").mockReturnValue(true);
  vi.mocked(saveOrganization).mockResolvedValue({...salta,version:"next-salta"});
  fireEvent.click(screen.getByRole("button",{name:"Publicar cambios"}));
  await waitFor(() => { expect(saveOrganization).toHaveBeenCalledOnce(); });
  expect(vi.mocked(saveOrganization).mock.calls[0]?.[0].site).toBe("salta");
});

test("sin migración no habilita publicación", async () => {
  show({ ...chart, editor_ready: false });
  expect(await screen.findByRole("button", { name: /Editar estructura/ })).toBeDisabled();
  expect(screen.getByText(/Falta aplicar la migración/)).toBeInTheDocument();
});

test("publica los datos editados junto con la versión leída", async () => {
  show();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(saveOrganization).mockResolvedValue({ ...chart, version: "next" });
  fireEvent.click(await screen.findByRole("button", { name: /Editar estructura/ }));
  fireEvent.change(screen.getByLabelText("Área"), { target: { value: "Área modificada" } });
  fireEvent.click(screen.getByRole("button", { name: "Publicar cambios" }));
  await waitFor(() => { expect(saveOrganization).toHaveBeenCalledOnce(); });
  expect(vi.mocked(saveOrganization).mock.calls[0]?.[0].version).toBe("initial");
  expect(vi.mocked(saveOrganization).mock.calls[0]?.[0].areas[0]?.name).toBe("Área modificada");
});

test("RRHH puede agregar subramas e integrantes y publicarlos sin aplanar la jerarquía",async()=>{
  show();
  vi.spyOn(window,'confirm').mockReturnValue(true);
  vi.mocked(saveOrganization).mockResolvedValue({...chart,version:'next'});
  fireEvent.click(await screen.findByRole('button',{name:'Editar estructura'}));
  fireEvent.click(screen.getByRole('button',{name:'Agregar subrama'}));
  const title=screen.getAllByLabelText('Equipo / rama')[1];
  const members=screen.getAllByLabelText('Integrantes (uno por línea)')[1];
  if(!title || !members) throw new Error('No se creó la subrama');
  fireEvent.change(title,{target:{value:'Nuevo turno'}});
  fireEvent.change(members,{target:{value:'Nueva persona'}});
  fireEvent.click(screen.getByRole('button',{name:'Publicar cambios'}));
  await waitFor(()=>{expect(saveOrganization).toHaveBeenCalledOnce();});
  expect(vi.mocked(saveOrganization).mock.calls[0]?.[0].areas[0]?.teams[0]?.children?.[0]).toEqual({title:'Nuevo turno',members:['Nueva persona']});
});

test("un conflicto conserva el borrador y muestra un error", async () => {
  show();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(saveOrganization).mockRejectedValue(new Error("Otra persona publicó cambios."));
  fireEvent.click(await screen.findByRole("button", { name: /Editar estructura/ }));
  fireEvent.click(screen.getByRole("button", { name: "Publicar cambios" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Otra persona publicó cambios.");
  expect(screen.getByLabelText("Área")).toHaveValue("Área sintética");
});
