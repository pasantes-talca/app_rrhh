import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { request } from "../../api/rrhh";
import { CompanyFilter } from "./company-filter";
import { useState } from 'react';
import type { RosterFilters } from '../../api/rrhh';

vi.mock("../../api/rrhh", () => ({ request: vi.fn() }));
const companies = [{ value: "1", label: "Oeste" }, { value: "2", label: "Oelsas" }, { value: "3", label: "Consultora Officient" }, { value: "4", label: "Consultora Bakim" }, {value:"5",label:"PCM"}];
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { cleanup(); });
function show() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><CompanyFilter/></QueryClientProvider>);
}

test('busca empresas y plazas sin quitar las selecciones que quedan ocultas por la búsqueda',async()=>{
  vi.mocked(request).mockResolvedValue(Response.json({selected:['1'],companies,selected_plazas:['mendoza'],plazas:[{value:'mendoza',label:'Mendoza'},{value:'salta',label:'Salta'}]}));
  show();
  await waitFor(()=>{expect(screen.getByLabelText('Filtrar por empresas')).toHaveTextContent('Oeste');});
  fireEvent.click(screen.getByLabelText('Filtrar por empresas'));
  fireEvent.change(screen.getByRole('searchbox',{name:'Buscar empresas'}),{target:{value:'offi'}});
  expect(screen.getByRole('checkbox',{name:'Consultora Officient'})).toBeVisible();
  expect(screen.queryByRole('checkbox',{name:'Oeste'})).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox',{name:'Buscar empresas'}),{target:{value:''}});
  expect(screen.getByRole('checkbox',{name:'Oeste'})).toBeChecked();
  fireEvent.click(screen.getByLabelText('Filtrar por plazas'));
  fireEvent.change(screen.getByRole('searchbox',{name:'Buscar plazas'}),{target:{value:'sál'}});
  expect(screen.getByRole('checkbox',{name:'Salta'})).toBeVisible();
  expect(screen.queryByRole('checkbox',{name:'Mendoza'})).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox',{name:'Buscar plazas'}),{target:{value:''}});
  expect(screen.getByRole('checkbox',{name:'Mendoza'})).toBeChecked();
  expect(request).not.toHaveBeenCalledWith('/api/v1/company-scope',expect.objectContaining({method:'POST'}));
});

test('combina IDs de empresas con plazas reales y conserva cada selección', async () => {
  let selected: string[] = [];
  let selectedPlazas: string[] = [];
  const plazas = [{value:'mendoza',label:'Mendoza'},{value:'salta',label:'Salta'},{value:'neuquén',label:'Neuquén'}];
  vi.mocked(request).mockImplementation((_path, init) => {
    if (typeof init?.body === 'string') {
      const body = JSON.parse(init.body) as {companies?:string[];plazas?:string[]};
      if (body.companies) selected = body.companies;
      if (body.plazas !== undefined) selectedPlazas = body.plazas;
    }
    return Promise.resolve(Response.json({selected,companies,selected_plazas:selectedPlazas,plazas}));
  });
  show();
  await waitFor(() => { expect(screen.getByLabelText('Filtrar por empresas')).toHaveTextContent('Todas las empresas'); });
  fireEvent.click(screen.getByLabelText('Filtrar por empresas'));
  const west = screen.getByRole('checkbox',{name:'Oeste'});
  fireEvent.click(west);
  await waitFor(() => { expect(west).toBeChecked(); expect(west).toBeEnabled(); });
  fireEvent.click(screen.getByLabelText('Filtrar por plazas'));
  const salta = screen.getByRole('checkbox',{name:'Salta'});
  fireEvent.click(salta);
  await waitFor(() => { expect(salta).toBeChecked(); expect(salta).toBeEnabled(); expect(west).toBeChecked(); });
  expect(request).toHaveBeenLastCalledWith('/api/v1/company-scope',{method:'POST',body:JSON.stringify({plazas:['salta']})});
  const mendoza = screen.getByRole('checkbox',{name:'Mendoza'});
  fireEvent.click(mendoza);
  await waitFor(() => { expect(mendoza).toBeChecked(); expect(mendoza).toBeEnabled(); expect(salta).toBeChecked(); });
  expect(request).toHaveBeenLastCalledWith('/api/v1/company-scope',{method:'POST',body:JSON.stringify({plazas:['salta','mendoza']})});
  expect(screen.getByRole('checkbox',{name:'Neuquén'})).toBeVisible();
  expect(screen.queryByRole('checkbox',{name:'Cuyo'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Quitar filtro de plazas'}));
  await waitFor(() => { expect(salta).not.toBeChecked(); expect(mendoza).not.toBeChecked(); expect(west).toBeChecked(); });
});
test("permite seleccionar varias empresas de la nómina, desmarcar y quitar filtro", async () => {
  vi.mocked(request).mockImplementation((_path, init) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as { companies: string[] } : { companies: [] };
    return Promise.resolve(Response.json({ selected: body.companies, companies }));
  });
  show();
  await waitFor(() => { expect(screen.getByLabelText("Filtrar por empresas")).toHaveTextContent("Todas las empresas"); });
  fireEvent.click(screen.getByLabelText("Filtrar por empresas"));
  const west = await screen.findByRole("checkbox", { name: "Oeste" });
  expect(screen.getAllByRole('checkbox')).toHaveLength(5);
  expect(screen.getByRole('checkbox', { name: 'PCM' })).toBeVisible();
  fireEvent.click(west);
  await waitFor(() => { expect(west).toBeChecked(); expect(west).toBeEnabled(); });
  const bakim = screen.getByRole('checkbox', { name: 'Consultora Bakim' });
  fireEvent.click(bakim);
  await waitFor(() => { expect(bakim).toBeChecked(); expect(west).toBeChecked(); expect(bakim).toBeEnabled(); });
  expect(request).toHaveBeenLastCalledWith("/api/v1/company-scope", { method: "POST", body: JSON.stringify({ companies: ['1', '4'] }) });
  fireEvent.click(west);
  await waitFor(() => { expect(west).not.toBeChecked(); expect(bakim).toBeChecked(); expect(bakim).toBeEnabled(); });
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar todas' }));
  await waitFor(() => { expect(west).toBeChecked(); expect(west).toBeEnabled(); });
  expect(screen.getAllByRole('checkbox').every(item => (item as HTMLInputElement).checked)).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Quitar filtro' }));
  await waitFor(() => { expect(west).not.toBeChecked(); expect(bakim).not.toBeChecked(); });
});
test("si el servidor rechaza el cambio mantiene la selección anterior y muestra error", async () => {
  vi.mocked(request).mockResolvedValueOnce(Response.json({ selected: ["1"], companies })).mockResolvedValueOnce(new Response(null, { status: 403 }));
  show();
  fireEvent.click(screen.getByLabelText('Filtrar por empresas'));
  const bakim = await screen.findByRole('checkbox', { name: 'Consultora Bakim' });
  fireEvent.click(bakim);
  expect(await screen.findByRole("alert")).toHaveTextContent("No fue posible cambiar");
  expect(screen.getByRole('checkbox', { name: 'Oeste' })).toBeChecked();
  expect(bakim).not.toBeChecked();
});

test('Nómina permite elegir Sin empresa junto a otras sin escribir los filtros globales',async()=>{
  vi.mocked(request).mockResolvedValue(Response.json({selected:[],companies:[...companies,{value:'unassigned',label:'Sin empresa'}],plazas:[]}));
  function Roster(){const [value,onChange]=useState<RosterFilters>({companies:[],plazas:[]});return <CompanyFilter roster={{value,onChange}}/>;}
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Roster/></QueryClientProvider>);
  await waitFor(()=>{expect(screen.getByLabelText('Filtrar por empresas')).toHaveTextContent('Todas las empresas');});
  fireEvent.click(screen.getByLabelText('Filtrar por empresas'));
  const empty=await screen.findByRole('checkbox',{name:'Sin empresa'});
  fireEvent.click(empty);
  expect(empty).toBeChecked();
  expect(screen.getByLabelText('Filtrar por empresas')).toHaveTextContent('Sin empresa');
  fireEvent.click(screen.getByRole('checkbox',{name:'Oeste'}));
  expect(empty).toBeChecked();
  expect(screen.getByRole('checkbox',{name:'Oeste'})).toBeChecked();
  expect(screen.getByLabelText('Filtrar por empresas')).toHaveTextContent('2 empresas seleccionadas');
  fireEvent.click(screen.getByRole('button',{name:'Quitar filtro'}));
  expect(empty).not.toBeChecked();
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('/api/v1/company-scope?filter_version=plazas&filter_context=roster');
});
