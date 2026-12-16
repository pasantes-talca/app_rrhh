import type { Organization, OrganizationTeam } from "../api/rrhh";

export function allTeamText(teams:OrganizationTeam[]):string[] {
  return teams.flatMap(team=>[team.title,...team.members,...allTeamText(team.children??[])]);
}

export function teamList(value:Organization,area:number,path:number[]):OrganizationTeam[] {
  const target=value.areas[area];
  if (!target) throw new Error('Área inexistente');
  let list=target.teams;
  for (const index of path) {
    const branch=list[index];
    if (!branch) throw new Error('Rama inexistente');
    branch.children??=[];
    list=branch.children;
  }
  return list;
}

export function branchOptions(teams:OrganizationTeam[],prefix:number[]=[]):Array<{path:number[];title:string}> {
  return teams.flatMap((team,index)=>{const path=[...prefix,index];return [{path,title:team.title},...branchOptions(team.children??[],path)];});
}

export function preserveReportingLinks(value:Organization,edit:(next:Organization)=>void) {
  const previous=value.areas.flatMap(area=>{
    if(!area.operations_link)return [];
    let branch:OrganizationTeam|undefined;
    let siblings=area.teams;
    for(const index of area.operations_link){branch=siblings[index];siblings=branch?.children??[];}
    return branch?[{area,branch,path:area.operations_link.join('.')}]:[];
  });
  edit(value);
  for(const tracked of previous){
    // Una selección explícita del editor prevalece sobre la conservación por identidad.
    if(tracked.area.operations_link?.join('.')!==tracked.path)continue;
    const found=value.areas.flatMap(area=>branchOptions(area.teams).flatMap(option=>{
      let branch:OrganizationTeam|undefined;
      let siblings=area.teams;
      for(const index of option.path){branch=siblings[index];siblings=branch?.children??[];}
      return branch===tracked.branch?[{area,path:option.path}]:[];
    }))[0];
    if(!found){delete tracked.area.operations_link;continue;}
    if(found.area!==tracked.area){
      if(found.area.operations_link)throw new Error('El área de destino ya tiene un vínculo adicional con Operaciones. Quitá uno antes de mover esta rama.');
      delete tracked.area.operations_link;
    }
    found.area.operations_link=found.path;
  }
}

export function moveBranch(value:Organization,area:number,path:number[],destination:string) {
  const [targetAreaText,targetPathText='']=destination.split(':');
  const targetArea=Number(targetAreaText);
  const targetPath=targetPathText ? targetPathText.split('.').map(Number) : [];
  if (targetArea===area && path.every((part,index)=>targetPath[index]===part)) throw new Error('Una rama no puede depender de sí misma.');
  const target=teamList(value,targetArea,targetPath);
  const source=teamList(value,area,path.slice(0,-1));
  const index=path.at(-1);
  if(index===undefined || !source[index]) return;
  const [branch]=source.splice(index,1);
  if(branch) target.push(branch);
}
