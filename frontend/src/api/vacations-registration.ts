import {z} from 'zod';
import {parseVacation,request,type Leave} from './rrhh';

export const vacationPlanSchema=z.object({version:z.string(),date_from:z.string(),requested_date_to:z.string(),date_to:z.string(),return_date:z.string(),days:z.number(),holiday_days:z.number(),balance_year:z.number(),holidays:z.array(z.object({date:z.string(),name:z.string()})),sources:z.array(z.object({year:z.number(),kind:z.enum(['official','statutory']),url:z.string()})),source_url:z.string()});
export type VacationPlan=z.infer<typeof vacationPlanSchema>;

async function checked(response:Response){
  const body:unknown=await response.json().catch(()=>null);
  if(!response.ok){
    const messages=(value:unknown):string[]=>typeof value==='string'?[value]:Array.isArray(value)?value.flatMap(messages):value&&typeof value==='object'?Object.values(value).flatMap(messages):[];
    throw new Error(response.status===403?'No tenés permiso para realizar esta operación de vacaciones.':messages(body).join(' · ')||'No fue posible registrar las vacaciones. Intentá nuevamente.');
  }
  return body;
}

export async function getVacationPlan(from:string,to:string){
  return vacationPlanSchema.parse(await checked(await request('/api/v1/vacations/preview?'+new URLSearchParams({date_from:from,date_to:to}).toString())));
}

export async function registerVacation(employeeId:number,from:string,to:string,reason:string):Promise<Leave>{
  // La misma validación de respuesta del circuito personal; no confiar en días
  // enviados por el cliente ni permitir cambiar el estado de otra solicitud.
  const body=await checked(await request('/api/v1/vacations/manual',{method:'POST',body:JSON.stringify({employee_id:employeeId,date_from:from,date_to:to,reason})}));
  return parseVacation(body);
}
