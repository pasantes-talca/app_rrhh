import { type Organization, type OrganizationTeam, getOrganization, request,organizationSchema } from "./rrhh";

type ChartTeam = [string,string[]] | [string,string[],ChartTeam[]];
function editableTeam(team:OrganizationTeam):ChartTeam {
  const result:[string,string[]]=[team.title,team.members.map(name=>name.trim()).filter(Boolean)];
  return team.children?.length ? [...result,team.children.map(editableTeam)] : result;
}

export function editableChart(value: Organization) {
  // Identities travel with the object when a branch is moved or reordered.
  // A new branch gets a fresh identity instead of inheriting an index's slot.
  const layoutIds:Record<string,string>={direction:'direction',operations:'operations'};
  const identifyTeams=(teams:OrganizationTeam[],prefix:string)=>{
    teams.forEach((team,index)=>{
      const path=`${prefix}-team-${String(index)}`;
      layoutIds[path]=team.layout_id??`new-${crypto.randomUUID()}`;
      identifyTeams(team.children??[],path);
    });
  };
  value.areas.forEach((area,index)=>{
    const path=`area-${String(index)}`;
    layoutIds[path]=area.layout_id??`new-${crypto.randomUUID()}`;
    identifyTeams(area.teams,path);
  });
  return {
    layout_ids:layoutIds,
    ...(value.layout_overrides?{layout_overrides:value.layout_overrides}:{}),
    direccion: { cargo: value.leadership[0]?.title ?? "", nombre: value.leadership[0]?.name ?? "" },
    operaciones: { cargo: value.leadership[1]?.title ?? "", nombre: value.leadership[1]?.name ?? "" },
    areas: value.areas.map(area => ({
      nombre: area.name, color: area.color, icono: area.icon,
      responsable: [area.manager.title, area.manager.name],
      ...(area.reports_to?{reporta_a:area.reports_to}:{}),
      ...(area.reporting_style?{tipo_relacion:area.reporting_style}:{}),
      ...(area.operations_link?{vinculo_operaciones:area.operations_link}:{}),
      equipos: area.teams.map(editableTeam),
    })),
  };
}

export async function saveOrganization(value: Organization) {
  const response = await request(`/api/v1/organization?site=${value.site}`, {
    method: "PUT", body: JSON.stringify({ version: value.version, chart: editableChart(value) }),
  });
  if (!response.ok) {
    if (response.status === 409) throw new Error("Otra persona publicó cambios. Recargá y revisá la estructura antes de guardar.");
    if (response.status === 503) throw new Error("Falta preparar la tabla de versiones del organigrama. Contactá a Sistemas.");
    const error:unknown=await response.json().catch(()=>null);
    const detail=error&&typeof error==='object'&&'detail' in error?error.detail:null;
    throw new Error(typeof detail==='string'?detail:"No se pudo publicar. Completá cargos, nombres y responsables de cada área.");
  }
  return getOrganization("", value.site);
}

export async function previewOrganization(value:Organization,signal?:AbortSignal):Promise<Organization>{
  const response=await request(`/api/v1/organization/preview?site=${value.site}`,{
    method:'PUT',body:JSON.stringify({version:value.version,chart:editableChart(value)}),...(signal?{signal}:{}),
  });
  if(!response.ok){const error:unknown=await response.json().catch(()=>null);const detail=error&&typeof error==='object'&&'detail' in error?error.detail:null;throw new Error(typeof detail==='string'?detail:'No se pudo validar la vista previa. Revisá los datos.');}
  return organizationSchema.parse(await response.json());
}
