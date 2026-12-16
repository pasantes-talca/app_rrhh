import { z } from 'zod';
import { request } from './rrhh';

const formField=z.object({key:z.string(),label:z.string(),type:z.enum(['text','textarea','date','email','number','checkbox']),required:z.boolean().optional()});
const requirement=z.object({id:z.number(),titulo:z.string(),clase:z.enum(['documento','declaracion']),empresa_id:z.number().nullable(),tipo_documento_id:z.number().nullable(),obligatorio:z.boolean(),requiere_archivo:z.boolean(),activo:z.boolean(),instrucciones:z.string(),texto:z.string(),campos:z.array(formField),referencia_validacion:z.string(),version:z.number()});
export type Requirement=z.infer<typeof requirement>;
export type RequirementInput=Omit<Requirement,'id'|'version'>;
const workflow=z.object({id:z.number(),kind:z.string(),title:z.string(),employee_id:z.number().nullable().optional(),employee_name:z.string(),user_id:z.number().optional(),status:z.string(),created_at:z.string(),resolved_at:z.string().nullable().optional(),observation:z.string(),has_attachment:z.boolean(),reviewer_id:z.number().nullable().optional()});
export type Workflow=z.infer<typeof workflow>;
const detail=workflow.extend({data:z.looseObject({employee_name:z.string().optional(),version:z.number().optional(),requirement:requirement.optional(),values:z.record(z.string(),z.union([z.string(),z.number(),z.boolean(),z.null()])).optional(),confirmed:z.boolean().optional()}),changes:z.array(z.object({key:z.string(),label:z.string(),before_label:z.string(),after_label:z.string()})),events:z.array(z.object({actor_id:z.number(),estado:z.string(),observacion:z.string(),creado_en:z.string()}))});
export type WorkflowDetail=z.infer<typeof detail>;
const list=z.object({items:z.array(workflow.extend({key:z.string(),url:z.string()})),page:z.number(),page_size:z.number(),total:z.number()});
const onboarding=z.object({employee_id:z.number(),employee_name:z.string(),items:z.array(z.object({requirement,status:z.string(),request_id:z.number().nullable(),observation:z.string(),complete:z.boolean()})),configured:z.boolean(),complete:z.boolean(),missing:z.number()});
const catalogs=z.object({companies:z.array(z.object({id:z.number(),nombre:z.string()})),document_types:z.array(z.object({id:z.number(),nombre:z.string()})),people:z.array(z.object({id:z.number(),nombre_apellido:z.string(),supervisor_id:z.number().nullable()}))});

async function fetchData(path:string,init?:RequestInit) {
  const response=await request('/api/v1/workflows/'+path,init);
  const value:unknown=await response.json().catch(()=>null);
  if(!response.ok){
    const parts=(input:unknown):string[]=>typeof input==='string'?[input]:Array.isArray(input)?input.flatMap(parts):input&&typeof input==='object'?Object.entries(input).flatMap(([key,val])=>parts(val).map(text=>key==='detail'?text:`${key}: ${text}`)):[];
    throw new Error(parts(value).join(' · ')||'No fue posible completar el trámite.');
  }
  return value;
}
const post=(body:unknown):RequestInit=>({method:'POST',body:JSON.stringify(body)});
export async function getWorkflows(management=false,page=1,size=30){return list.parse(await fetchData(`requests?management=${String(management)}&page=${String(page)}&page_size=${String(size)}`));}
const approvalInbox=z.object({items:z.array(z.object({key:z.string(),title:z.string(),employee_name:z.string(),status:z.string(),stage:z.string(),created_at:z.string(),url:z.string()})),total:z.number(),page:z.number(),page_size:z.number(),can_review:z.boolean(),notice:z.string()});
export async function getApprovalInbox(page=1){return approvalInbox.parse(await fetchData(`inbox?page=${String(page)}`));}
export async function getWorkflow(id:number){return detail.parse(await fetchData(`requests/${String(id)}`));}
export async function reviewWorkflow(id:number,estado:string,observacion:string){return detail.parse(await fetchData(`requests/${String(id)}/review`,post({estado,observacion})));}
export async function cancelWorkflow(id:number){return workflow.parse(await fetchData(`requests/${String(id)}/cancel`,post({})));}
export async function workflowEvidence(id:number,typeId:number,attachment:File){const data=new FormData();data.set('type_id',String(typeId));data.set('attachment',attachment);return detail.parse(await fetchData(`requests/${String(id)}/evidence`,{method:'POST',body:data}));}
export async function getOnboarding(employeeId?:number){return onboarding.parse(await fetchData('onboarding'+(employeeId?`?employee_id=${String(employeeId)}`:'')));}
export async function getRequirements(){return z.array(requirement).parse(await fetchData('requirements'));}
export async function getWorkflowCatalogs(){return catalogs.parse(await fetchData('catalogs'));}
export async function saveRequirement(input:RequirementInput,id?:number){return requirement.parse(await fetchData('requirements'+(id?'/'+String(id):''),{method:id?'PUT':'POST',body:JSON.stringify(input)}));}
export async function submitOnboarding(id:number,values:Record<string,string|boolean>,confirmed:boolean,attachment?:File){const body=new FormData();body.set('requirement_id',String(id));body.set('values',JSON.stringify(values));body.set('confirmed',String(confirmed));if(attachment)body.set('attachment',attachment);return workflow.parse(await fetchData('onboarding/submit',{method:'POST',body}));}
export async function assignSupervisor(id:number,supervisorId:number){return fetchData(`employees/${String(id)}/supervisor`,post({supervisor_id:supervisorId}));}
export async function beginDocumentReview(id:number){return workflow.parse(await fetchData(`documents/${String(id)}/review`,post({})));}

const ack=z.object({version_hash:z.string(),confirmed:z.boolean(),confirmed_at:z.string().nullable(),notice:z.string()});
export async function getAcknowledgement(kind:'noticia',id:number){return ack.parse(await fetchData(`communications/${kind}/${String(id)}`));}
export async function confirmAcknowledgement(kind:'noticia',id:number,version:string){return ack.parse(await fetchData(`communications/${kind}/${String(id)}`,post({confirmed:true,version_hash:version})));}
const readers=z.object({version_hash:z.string(),people:z.array(z.object({user_id:z.number(),name:z.string(),confirmed:z.boolean(),confirmed_at:z.string().nullable()})),confirmed:z.number(),pending:z.number()});
export async function getReaders(kind:'noticia',id:number){return readers.parse(await fetchData(`communications/${kind}/${String(id)}/readers`));}

export async function downloadVacationCertificate(id:number){
  const result=await request(`/api/v1/vacations/requests/${String(id)}/certificate`,post({}));
  if(!result.ok)throw new Error('No fue posible descargar la constancia. Revisá permisos y el estado de la solicitud.');
  const href=URL.createObjectURL(await result.blob());const anchor=document.createElement('a');anchor.href=href;anchor.download=`vacaciones-${String(id)}.pdf`;anchor.click();setTimeout(()=>{URL.revokeObjectURL(href);},1000);
}
