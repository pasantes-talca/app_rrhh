import {z} from 'zod';
import {employeeRosterParams,request,type RosterFilters} from './rrhh';

const optionsSchema=z.object({fields:z.array(z.object({key:z.string(),label:z.string(),group:z.string()})),defaults:z.array(z.string())});
export type RosterExportScope={query:string;state:string;filters:RosterFilters};
export type RosterExportSelection={selection:'filtered'|'selected';fields:string[];employee_ids?:number[]};

async function check(response:Response){
  if(response.ok)return;
  const body:unknown=await response.json().catch(()=>null);
  const messages=(value:unknown):string[]=>typeof value==='string'?[value]:Array.isArray(value)?value.flatMap(messages):value&&typeof value==='object'?Object.values(value).flatMap(messages):[];
  throw new Error(response.status===403?'No tenés permiso para descargar la nómina.':messages(body).join(' · ')||'No fue posible descargar la nómina. Intentá nuevamente.');
}

export async function getRosterExportOptions(){
  const response=await request('/api/v1/employees/export/options');
  await check(response);
  return optionsSchema.parse(await response.json());
}

export async function downloadRosterExcel(scope:RosterExportScope,selection:RosterExportSelection){
  const params=employeeRosterParams(scope.query,scope.state,scope.filters);
  const response=await request('/api/v1/employees/export?'+params.toString(),{method:'POST',body:JSON.stringify(selection)});
  await check(response);
  if(!response.headers.get('content-type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'))throw new Error('El servidor no devolvió un Excel válido. Actualizá la página e intentá nuevamente.');
  const href=URL.createObjectURL(await response.blob());
  const anchor=document.createElement('a');
  anchor.href=href;anchor.download='nomina.xlsx';document.body.append(anchor);
  try{anchor.click();}finally{anchor.remove();window.setTimeout(()=>{URL.revokeObjectURL(href);},1000);}
}
