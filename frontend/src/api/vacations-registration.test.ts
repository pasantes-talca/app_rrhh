import {afterEach,expect,test,vi} from 'vitest';
import {request} from './rrhh';
import {getVacationPlan,registerVacation} from './vacations-registration';

vi.mock('./rrhh',async original=>({...await original<typeof import('./rrhh')>(),request:vi.fn()}));
afterEach(()=>{vi.clearAllMocks();});

test('consulta las fechas ingresadas sin inventar días ni un año único',async()=>{
  vi.mocked(request).mockResolvedValue(Response.json({version:'v1',date_from:'2026-12-28',requested_date_to:'2027-01-05',date_to:'2027-01-06',return_date:'2027-01-07',days:9,holiday_days:1,balance_year:2026,holidays:[{date:'2027-01-01',name:'Año Nuevo'}],sources:[{year:2027,kind:'statutory',url:'https://www.argentina.gob.ar/feriados'}],source_url:'https://www.argentina.gob.ar/feriados'}));
  const plan=await getVacationPlan('2026-12-28','2027-01-05');
  expect(plan.return_date).toBe('2027-01-07');
  expect(request).toHaveBeenCalledWith('/api/v1/vacations/preview?date_from=2026-12-28&date_to=2027-01-05');
});

test('registro manual envía empleado y fechas, no decisión de supervisor ni días calculados en cliente',async()=>{
  vi.mocked(request).mockResolvedValue(Response.json({id:10,employee_id:15,employee_name:'Persona',type_id:1,type_name:'Vacaciones',date_from:'2027-01-01',date_to:'2027-01-04',days:'3.00',reason:null,status:'Aprobada',supervisor_status:'No requerido',hr_observation:null,supervisor_observation:null,has_attachment:false,created_at:'2026-12-29'}));
  expect((await registerVacation(15,'2027-01-01','2027-01-03','Observación')).status).toBe('Aprobada');
  expect(request).toHaveBeenCalledWith('/api/v1/vacations/manual',{method:'POST',body:JSON.stringify({employee_id:15,date_from:'2027-01-01',date_to:'2027-01-03',reason:'Observación'})});
});

test.each([400,403,404,500])('errores HTTP %s no aparentan un registro guardado',async status=>{
  vi.mocked(request).mockResolvedValue(Response.json({detail:'Error sintético'},{status}));
  await expect(registerVacation(15,'2027-01-01','2027-01-03','')).rejects.toThrow(status===403?'No tenés permiso':'Error sintético');
});
