import { SearchableSelect } from './ui/searchable-select';
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import type { Organization, OrganizationTeam } from "../api/rrhh";
import { Button } from "./ui/button";
import { moveBranch, teamList } from "../lib/organization-tree";

export function TeamDiagram({teams,operationsLink,prefix=[]}:{teams:OrganizationTeam[];operationsLink?:number[]|undefined;prefix?:number[]}) {
  return <div className="org-team-list">{teams.map((team,index)=>{const path=[...prefix,index];return <section key={index} className="org-team"><header><span/><h3>{team.title}</h3>{team.members.length>0&&<em>{team.members.length}</em>}</header>{operationsLink?.join('.')===path.join('.')&&<p className="org-reporting">También depende de Gerencia de Operaciones.</p>}<div>{team.members.map((name,i)=><span key={i} className="org-member">{name}</span>)}</div>{Boolean(team.children?.length)&&<div className="org-subbranches"><TeamDiagram teams={team.children??[]} operationsLink={operationsLink} prefix={path}/></div>}</section>;})}</div>;
}

export function BranchEditor({value,area,path,onEdit}:{value:Organization;area:number;path:number[];onEdit:(edit:(next:Organization)=>void)=>void}) {
  const siblings=teamList(value,area,path.slice(0,-1));
  const index=path.at(-1)??0;
  const branch=siblings[index];
  if(!branch) return null;
  const update=(edit:(team:OrganizationTeam)=>void)=>{onEdit(next=>{const target=teamList(next,area,path.slice(0,-1))[index];if(target)edit(target);});};
  const options:{value:string;label:string}[]=[];
  value.areas.forEach((item,ai)=>{
    options.push({value:`${String(ai)}:`,label:`Área · ${item.name||'Nueva área'}`});
    const visit=(teams:OrganizationTeam[],prefix:number[],names:string[])=>{teams.forEach((team,ti)=>{
      const next=[...prefix,ti];
      if(ai===area&&path.every((part,i)=>next[i]===part)) return;
      options.push({value:`${String(ai)}:${next.join('.')}`,label:[item.name,...names,team.title||'Nueva rama'].join(' / ')});
      visit(team.children??[],next,[...names,team.title]);
    });};
    visit(item.teams,[],[]);
  });
  return <div className="org-branch-editor space-y-3 rounded-xl border p-4">
    <label className="block text-sm font-semibold">Equipo / rama<input required maxLength={150} value={branch.title} onChange={event=>{update(team=>{team.title=event.target.value;});}} className="mt-1 w-full rounded-xl border bg-white p-3"/></label>
    <label className="block text-sm font-semibold">Integrantes (uno por línea)<textarea rows={4} value={branch.members.join('\n')} onChange={event=>{update(team=>{team.members=event.target.value.split('\n');});}} className="mt-1 w-full rounded-xl border p-3"/></label>
    <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" aria-label="Subir rama" disabled={index===0} onClick={()=>{onEdit(next=>{const list=teamList(next,area,path.slice(0,-1));const node=list.splice(index,1)[0];if(node)list.splice(index-1,0,node);});}}><ArrowUp size={15}/></Button><Button type="button" variant="outline" aria-label="Bajar rama" disabled={index===siblings.length-1} onClick={()=>{onEdit(next=>{const list=teamList(next,area,path.slice(0,-1));const node=list.splice(index,1)[0];if(node)list.splice(index+1,0,node);});}}><ArrowDown size={15}/></Button><Button type="button" variant="outline" onClick={()=>{update(team=>{team.children??=[];team.children.push({title:'',members:[]});});}} disabled={path.length>=8}><Plus size={15}/>Agregar subrama</Button><Button type="button" variant="outline" onClick={()=>{if(window.confirm('¿Quitar esta rama y sus subramas de la nueva versión?'))onEdit(next=>{teamList(next,area,path.slice(0,-1)).splice(index,1);});}}>Quitar rama</Button></div>
    <label className="block text-sm font-semibold">Mover rama debajo de<SearchableSelect value="" onChange={event=>{const destination=event.target.value;if(destination)onEdit(next=>{moveBranch(next,area,path,destination);});}} className="mt-1 w-full rounded-xl border bg-white p-3"><option value="">Elegir área o rama de destino</option>{options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</SearchableSelect></label>
    {branch.children?.map((_,child)=><BranchEditor key={child} value={value} area={area} path={[...path,child]} onEdit={onEdit}/>)}
  </div>;
}
