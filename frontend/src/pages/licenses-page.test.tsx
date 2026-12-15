import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { getCurrentUser, getLeaves, getLeaveTypes, resolveLeave } from "../api/rrhh";
import { LicensesPage } from "./licenses-page";

vi.mock("../api/rrhh",()=>({getCurrentUser:vi.fn(),getLeaves:vi.fn(),getLeaveTypes:vi.fn(),resolveLeave:vi.fn(),createLeave:vi.fn()}));
beforeEach(()=>{
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue({id:1,username:"synthetic-hr",display_name:"Prueba",role:"recursos_humanos",employee_id:null,employee2_id:null,must_change_password:false,permissions:[]});
  vi.mocked(getLeaveTypes).mockResolvedValue([]);
  vi.mocked(getLeaves).mockResolvedValue([{id:5,employee_id:2,employee_name:"Persona sintética",type_id:1,type_name:"Licencia de prueba",date_from:"2026-12-01",date_to:"2026-12-02",days:2,reason:null,status:"Pendiente",supervisor_status:"Aprobada",hr_observation:null,supervisor_observation:null,has_attachment:false,created_at:"2026-11-30T12:00:00Z"}]);
});
afterEach(()=>{vi.restoreAllMocks();});
function show(){render(<MemoryRouter><QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><LicensesPage/></QueryClientProvider></MemoryRouter>);}
test("conserva tabla, empleado y etapa pendiente de RRHH",async()=>{
  show();
  expect(await screen.findByRole("table")).toBeInTheDocument();
  expect(screen.getByRole("cell",{name:"Persona sintética"})).toBeInTheDocument();
  expect(screen.getByText("Pendiente RR. HH.")).toBeInTheDocument();
});
test("cancelar una resolución no aprueba ni rechaza la licencia",async()=>{
  vi.spyOn(window,"prompt").mockReturnValue(null);
  show();
  fireEvent.click(await screen.findByRole("button",{name:"Aprobar"}));
  expect(resolveLeave).not.toHaveBeenCalled();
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
  vi.spyOn(window,'prompt').mockReturnValue('Revisado');
  show();
  fireEvent.click(await screen.findByRole('button',{name:'Aprobar'}));
  await waitFor(()=>{expect(resolveLeave).toHaveBeenCalledWith(5,'supervisor','Aprobada','Revisado');});
});
