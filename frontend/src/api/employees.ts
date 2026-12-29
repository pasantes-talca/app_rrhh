import {z} from 'zod';
import {profileCatalogsSchema,request,employmentMovementSchema} from './rrhh';

const values=z.object({
  nombre_apellido:z.string(),dni:z.string(),legajo:z.string().nullable(),cuil:z.string().nullable(),
  empresa_id:z.number().nullable(),sector_id:z.number().nullable(),puesto_id:z.number().nullable(),jornada_id:z.number().nullable(),
  jornada_horas:z.coerce.number().nullable(),correo:z.string().nullable(),telefono:z.string().nullable(),
  domicilio:z.string().nullable(),provincia:z.string().nullable(),codigo_postal:z.string().nullable(),
  licencia_conducir:z.string().nullable(),genero:z.string().nullable(),fecha_nacimiento:z.string().nullable(),fecha_ingreso:z.string().nullable(),
  employee_data:z.record(z.string(),z.string().nullable()),
});
const editor=z.object({id:z.number(),values,version:z.string(),can_edit:z.boolean(),catalogs:profileCatalogsSchema,
  supervisor_id:z.number().nullable(),supervisor_name:z.string().nullable(),supervisor_has_account:z.boolean(),
  shared_supervisors:z.array(z.object({id:z.number(),name:z.string()})).optional(),estado:z.string().nullable(),fecha_reingreso:z.string().nullable().optional(),historial_laboral:z.array(employmentMovementSchema).optional()});
export type EmployeeEditor=z.infer<typeof editor>;
export type EmployeeValues=z.infer<typeof values>;
export type EmployeePatch=Partial<EmployeeValues>;

function endpoint(id:number,part:string,company?:string){
  const query=company===undefined?'':'?'+new URLSearchParams(company===''?{company,plaza:'',regions:'',plazas:''}:{company}).toString();
  return `/api/v1/employees/${String(id)}/${part}${query}`;
}

async function responseValue(response:Response){
  const body:unknown=await response.json().catch(()=>null);
  if(!response.ok){
    const parts=(value:unknown):string[]=>typeof value==='string'?[value]:Array.isArray(value)?value.flatMap(parts):value&&typeof value==='object'?Object.values(value).flatMap(parts):[];
    throw new Error(response.status===403?'No tenés permiso para editar esta ficha.':parts(body).join(' · ')||'No fue posible guardar la ficha. Intentá nuevamente.');
  }
  return editor.parse(body);
}

export async function getEmployeeEditor(id:number,company?:string){return responseValue(await request(endpoint(id,'edit',company)));}
export async function saveEmployee(id:number,version:string,data:EmployeePatch,company?:string){
  return responseValue(await request(endpoint(id,'edit',company),{method:'PATCH',body:JSON.stringify({version,data})}));
}
export async function setEmployeeSupervisor(id:number,supervisor:number|null,company?:string){
  return responseValue(await request(endpoint(id,'supervisor',company),{method:'PATCH',body:JSON.stringify({supervisor_id:supervisor})}));
}
