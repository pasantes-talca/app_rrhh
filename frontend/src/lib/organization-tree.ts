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
