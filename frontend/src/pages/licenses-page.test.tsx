import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { createLeave, getCurrentUser, getLeaves, getLeaveTypes, resolveLeave } from "../api/rrhh";
import { LicensesPage } from "./licenses-page";

vi.mock("../api/rrhh",()=>({getCurrentUser:vi.fn(),getLeaves:vi.fn(),getLeaveTypes:vi.fn(),resolveLeave:vi.fn(),createLeave:vi.fn()}));
beforeEach(()=>{
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue({id:1,username:"synthetic-hr",display_name:"Prueba",role:"recursos_humanos",employee_id:null,employee2_id:null,must_change_password:false,permissions:[]});
  vi.mocked(getLeaveTypes).mockResolvedValue([]);
  vi.mocked(getLeaves).mockResolvedValue([{id:5,employee_id:2,employee_name:"Persona sintética",type_id:1,type_name:"Licencia de prueba",date_from:"2026-12-01",date_to:"2026-12-02",days:2,reason:null,status:"Pendiente",supervisor_status:"Aprobada",hr_observation:null,supervisor_observation:null,has_attachment:false,created_at:"2026-11-30T12:00:00Z"}]);
});
afterEach(()=>{vi.restoreAllMocks();});
function show(path='/licencias?vista=gestion'){render(<MemoryRouter initialEntries={[path]}><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LicensesPage/></QueryClientProvider></MemoryRouter>);}

test('no muestra el aviso de vinculación en la vista personal de una cuenta sin ficha',async()=>{
  show('/licencias?vista=personal');
  await screen.findByRole('heading',{name:'Mis licencias'});
  await waitFor(()=>{expect(getLeaves).toHaveBeenCalled();});
  expect(screen.queryByText(/RRHH debe vincular tu cuenta/)).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Solicitar licencia'})).toBeEnabled();
});

test.each(['empleado','supervisor','recursos_humanos','gerencia','administrador'])('el rol %s siempre puede abrir su formulario de licencia',async role=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role,roles:[role]});
  show('/licencias?vista=personal');
  fireEvent.click(await screen.findByRole('button',{name:'Solicitar licencia'}));
  expect(await screen.findByRole('heading',{name:'Nueva solicitud'})).toBeVisible();
  expect(screen.getByLabelText('Desde')).toBeVisible();
});
test("conserva tabla, empleado y etapa pendiente de RRHH",async()=>{
  show();
  expect(await screen.findByRole("table")).toBeInTheDocument();
  expect(screen.getByRole("cell",{name:"Persona sintética"})).toBeInTheDocument();
  expect(screen.getByText("Pendiente RR. HH.")).toBeInTheDocument();
});
test.each(['Aprobar','Rechazar'])("%s resuelve directamente sin abrir el cuadro de observaciones",async action=>{
  const prompt=vi.spyOn(window,"prompt");
  show();
  fireEvent.click(await screen.findByRole("button",{name:action}));
  await waitFor(()=>{expect(resolveLeave).toHaveBeenCalledWith(5,'hr',action==='Aprobar'?'Aprobada':'Rechazada','');});
  expect(prompt).not.toHaveBeenCalled();
});

test('RRHH no puede resolver una licencia que todavía espera al supervisor',async()=>{
  const previous=await getLeaves();
  vi.mocked(getLeaves).mockResolvedValue(previous.map(item=>({...item,supervisor_status:'Pendiente',can_hr_resolve:false,can_supervisor_resolve:false})));
  show();
  await screen.findByText('Supervisor pendiente');
  expect(screen.queryByRole('button',{name:'Aprobar'})).not.toBeInTheDocument();
});

test('RRHH que también supervisa recibe la acción de la etapa correcta',async()=>{
  const previous=await getLeaves();
  vi.mocked(getLeaves).mockResolvedValue(previous.map(item=>({...item,supervisor_status:'Pendiente',can_hr_resolve:false,can_supervisor_resolve:true})));
  const prompt=vi.spyOn(window,'prompt');
  show();
  fireEvent.click(await screen.findByRole('button',{name:'Aprobar'}));
  await waitFor(()=>{expect(resolveLeave).toHaveBeenCalledWith(5,'supervisor','Aprobada','');});
  expect(prompt).not.toHaveBeenCalled();
});

test.each(['recursos_humanos','administrador','gerencia','empleado'])('%s conserva sus licencias personales y puede solicitarlas',async role=>{
  const user=await getCurrentUser();
  const rows=await getLeaves();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role,roles:[role],employee_id:2});
  vi.mocked(getLeaveTypes).mockResolvedValue([{id:1,name:'Licencia de prueba',description:null,attachment_required:true},{id:2,name:'Vacaciones',description:null,attachment_required:false}]);
  const row=rows[0];
  if(!row) throw new Error('Falta la solicitud sintética');
  vi.mocked(createLeave).mockResolvedValue(row);
  show('/licencias');
  expect(await screen.findByRole('heading',{name:'Mis licencias'})).toBeVisible();
  await waitFor(()=>{expect(getLeaves).toHaveBeenCalledWith('mine');});
  expect(screen.queryByRole('button',{name:'Aprobar'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Solicitar licencia'}));
  expect(screen.queryByRole('option',{name:'Vacaciones'})).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Tipo'),{target:{value:'1'}});
  expect(screen.getByLabelText('Adjunto (opcional)')).not.toBeRequired();
  fireEvent.change(screen.getByLabelText('Desde'),{target:{value:'2027-01-10'}});
  fireEvent.change(screen.getByLabelText('Hasta'),{target:{value:'2027-01-11'}});
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Enviar solicitud'})).toBeEnabled();});
  fireEvent.click(screen.getByRole('button',{name:'Enviar solicitud'}));
  await waitFor(()=>{expect(createLeave).toHaveBeenCalledWith({typeId:1,dateFrom:'2027-01-10',dateTo:'2027-01-11',days:2,reason:''});});
});

test('RRHH cambia entre sus solicitudes y el personal; solicitar vuelve a la vista personal',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,employee_id:1});
  show('/licencias');
  fireEvent.click(await screen.findByRole('button',{name:'Gestión del personal'}));
  await waitFor(()=>{expect(getLeaves).toHaveBeenCalledWith('team');});
  expect(await screen.findByRole('heading',{name:'Gestión de licencias'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Solicitar licencia'}));
  expect(await screen.findByRole('heading',{name:'Mis licencias'})).toBeVisible();
});

test('la supervisión asignada da acceso a la vista del equipo sin exigir un rol adicional',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,role:'empleado',roles:['empleado'],employee_id:1,can_supervise:true});
  show('/licencias?vista=gestion');
  expect(await screen.findByRole('heading',{name:'Gestión de licencias'})).toBeVisible();
  await waitFor(()=>{expect(getLeaves).toHaveBeenCalledWith('team');});
});

test('muestra descripción, cupos y saldo personal; impide superar el disponible',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,employee_id:1});
  vi.mocked(getLeaveTypes).mockResolvedValue([{id:1,name:'Estudio',description:'Descripción del catálogo',attachment_required:false,
    max_days_per_request:3,annual_allowance:10,exceptional_annual_allowance:15,day_type:'corridos',
    balance:{year:2027,used_days:6,pending_days:2,available_days:2}}]);
  show('/licencias');
  fireEvent.click(await screen.findByRole('button',{name:'Solicitar licencia'}));
  fireEvent.change(await screen.findByLabelText('Tipo'),{target:{value:'1'}});
  expect(await screen.findByText('Descripción del catálogo')).toBeVisible();
  expect(screen.getByText('3 días')).toBeVisible();
  expect(screen.getByText('10 días')).toBeVisible();
  expect(screen.getByText('6 / 2 días')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Desde'),{target:{value:'2027-01-10'}});
  fireEvent.change(screen.getByLabelText('Hasta'),{target:{value:'2027-01-12'}});
  expect(await screen.findByRole('alert')).toHaveTextContent('saldo disponible');
  expect(screen.getByRole('button',{name:'Enviar solicitud'})).toBeDisabled();
});

test('el catálogo vacío se explica, en lugar de dejar un selector sin opciones',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,employee_id:1});
  show('/licencias');
  fireEvent.click(await screen.findByRole('button',{name:'Solicitar licencia'}));
  expect(await screen.findByText(/No hay tipos de licencia activos cargados/)).toBeVisible();
  expect(screen.getByLabelText('Tipo')).toBeDisabled();
  expect(screen.getByRole('button',{name:'Enviar solicitud'})).toBeDisabled();
});

test('informa los errores al consultar el catálogo y permite reintentar',async()=>{
  const user=await getCurrentUser();
  vi.mocked(getCurrentUser).mockResolvedValue({...user,employee_id:1});
  vi.mocked(getLeaveTypes).mockRejectedValue(new Error('No fue posible cargar los tipos'));
  show('/licencias');
  fireEvent.click(await screen.findByRole('button',{name:'Solicitar licencia'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible cargar los tipos');
  expect(screen.getByRole('button',{name:'Reintentar'})).toBeVisible();
});
