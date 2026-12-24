import {expect,test} from 'vitest';
import type {Organization} from '../api/rrhh';
import {connectEntry,editorDraft,editorEntries,editorScene,initialScene,removeEntry} from './organization-editor';
import {editableChart} from '../api/organization';

const chart:Organization={site:'salta',site_label:'Salta',sites:[],version:'initial',updated_at:'2026-12-23',can_edit:true,editor_ready:true,total_people:4,
  leadership:[{title:'Dirección',name:'Uno'},{title:'Operaciones',name:'Dos'}],
  areas:[{layout_id:'a',name:'Área A',color:'red',icon:'bi-people',manager:{title:'Responsable',name:'Tres'},teams:[{layout_id:'team-a',title:'Equipo A',members:['Cuatro'],children:[{layout_id:'child-a',title:'Subrama',members:[]}]}]},
  {layout_id:'b',name:'Área B',color:'blue',icon:'bi-people',manager:{title:'Responsable',name:'Cinco'},teams:[]}]};

test('las identidades no cambian al preparar ni volver a abrir un borrador',()=>{
  const first=editorDraft(chart);
  expect(editorDraft(first)).toEqual(first);
  expect(editorEntries(first).map(entry=>entry.key)).toEqual(['direction','operations','a','team-a','child-a','b']);
  expect(chart).not.toHaveProperty('layout_overrides');
});

test('mover una caja no altera la jerarquía, otras posiciones ni líneas ajenas',()=>{
  const value=editorDraft(chart),base=initialScene(value),node=base.diagram.nodes.find(item=>item.id==='area-0-team-0');
  if(!node)throw new Error('Falta cuadro');
  value.layout_overrides={[node.id]:{x:node.x+50,y:node.y+20,width:node.width,height:node.height}};
  const next=editorScene(value,base);
  expect(value.areas).toEqual(chart.areas);
  expect(next.diagram.nodes.find(item=>item.id===node.id)?.x).toBe(node.x+50);
  expect(next.diagram.nodes.filter(item=>item.id!==node.id)).toEqual(base.diagram.nodes.filter(item=>item.id!==node.id));
  expect(next.diagram.edges.filter(edge=>edge.source!==node.id&&edge.target!==node.id)).toEqual(base.diagram.edges.filter(edge=>edge.source!==node.id&&edge.target!==node.id));
  expect(editableChart(value).layout_overrides).toEqual(value.layout_overrides);
});

test('conecta ramas por identidad manteniendo subramas y vínculo adicional de operaciones',()=>{
  const value=editorDraft(chart);
  const area=value.areas[0];if(!area)throw new Error('Área faltante');area.operations_link=[0,0];
  connectEntry(value,'team-a','b');
  expect(value.areas[0]?.teams).toEqual([]);
  expect(value.areas[1]?.teams[0]?.layout_id).toBe('team-a');
  expect(value.areas[1]?.teams[0]?.children?.[0]?.layout_id).toBe('child-a');
  expect(value.areas[1]?.operations_link).toEqual([0,0]);
  expect(value.areas[0]?.operations_link).toBeUndefined();
});

test('no permite ciclos, reasignar las cabeceras ni anidar áreas en equipos',()=>{
  for(const [child,parent] of [['team-a','team-a'],['team-a','child-a'],['direction','a'],['a','team-a'],['team-a','direction']]){
    const value=editorDraft(chart);expect(()=>{connectEntry(value,child??'',parent??'');}).toThrow();
    expect(value).toEqual(chart);
  }
});

test('los cuadros borrados no permanecen en el lienzo y los nuevos no mueven a los anteriores',()=>{
  const value=editorDraft(chart),base=initialScene(value);
  removeEntry(value,'team-a');
  expect(editorScene(value,base).diagram.nodes.some(item=>item.id==='area-0-team-0')).toBe(false);
  value.areas[1]?.teams.push({layout_id:'new-team',title:'Nuevo',members:[]});
  const next=editorScene(value,base);
  expect(next.diagram.nodes.find(node=>node.id==='layout-node-new-team')).toBeDefined();
  for(const node of base.diagram.nodes.filter(item=>!item.id.startsWith('area-0-team'))){
    const after=next.diagram.nodes.find(item=>item.id===node.id);expect(after?.x).toBe(node.x);expect(after?.y).toBe(node.y);
  }
});

test('conserva los rótulos y geometría originales hasta editar sus datos',()=>{
  const value=editorDraft(chart),base=initialScene(value);
  const first=base.diagram.nodes[0];if(!first)throw new Error('Falta dirección');first.title='Rótulo original del documento';
  expect(editorScene(value,base).diagram.nodes[0]?.title).toBe('Rótulo original del documento');
  const person=value.leadership[0];if(person)person.title='Nuevo cargo';
  expect(editorScene(value,base).diagram.nodes[0]?.title).toBe('Nuevo cargo');
});
