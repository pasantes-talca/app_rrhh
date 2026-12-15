import { expect,test } from "vitest";
import type { Organization } from "../api/rrhh";
import { editableChart } from "../api/organization";
import { allTeamText,moveBranch } from "./organization-tree";

function chart():Organization {return {site:'mendoza',site_label:'Mendoza',sites:[],version:'initial',updated_at:'2026-12-15',can_edit:true,editor_ready:true,total_people:3,leadership:[],areas:[
  {name:'Área Uno',color:'red',icon:'bi-people',manager:{title:'Responsable',name:'Uno'},teams:[{title:'Equipo Uno',members:['A'],children:[{title:'Subrama',members:[' B ','']}]}]},
  {name:'Área Dos',color:'blue',icon:'bi-people',manager:{title:'Responsable',name:'Dos'},teams:[{title:'Equipo Dos',members:[]}]}
]};}

test('serializa todas las subramas y limpia los integrantes sin cambiar el borrador',()=>{
  const value=chart();
  expect(editableChart(value).areas[0]?.equipos[0]).toEqual(['Equipo Uno',['A'],[['Subrama',['B']]]]);
  expect(allTeamText(value.areas[0]?.teams??[])).toContain(' B ');
});

test('mueve una subrama entre áreas conservando sus personas',()=>{
  const value=chart();
  moveBranch(value,0,[0,0],'1:0');
  expect(value.areas[0]?.teams[0]?.children).toEqual([]);
  expect(value.areas[1]?.teams[0]?.children?.[0]?.title).toBe('Subrama');
  expect(value.areas[1]?.teams[0]?.children?.[0]?.members).toEqual([' B ','']);
});

test('impide ciclos y puede convertir una subrama en una rama principal',()=>{
  const value=chart();
  expect(()=>{moveBranch(value,0,[0],'0:0.0');}).toThrow(/sí misma/);
  moveBranch(value,0,[0,0],'0:');
  expect(value.areas[0]?.teams.map(team=>team.title)).toEqual(['Equipo Uno','Subrama']);
});
