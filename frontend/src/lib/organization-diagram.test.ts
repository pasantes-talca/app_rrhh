import { expect, test } from 'vitest';
import type { Organization } from '../api/rrhh';
import { organizationDiagram } from './organization-diagram';

const diagramChart: Organization = {
  site:'salta',site_label:'Salta',sites:[],version:'synthetic',updated_at:'2026-12-17',can_edit:false,editor_ready:true,total_people:5,
  leadership:[{title:'Dirección',name:'Persona Uno'},{title:'Operaciones',name:'Persona Dos'}],
  areas:[{name:'Sistemas',icon:'bi-tools',color:'cyan',reports_to:'direccion',reporting_style:'funcional',operations_link:[0,0],
    manager:{title:'Líder',name:'Persona Tres'},teams:[{title:'Equipo',members:['Persona Cuatro'],children:[{title:'Rama',members:['Persona Cinco']}]}]}],
};

test('mantiene todas las ramas y los vínculos jerárquicos, funcionales y adicionales',()=>{
  const diagram=organizationDiagram(diagramChart);
  expect(diagram.nodes.flatMap(node=>node.members)).toEqual(['Persona Uno','Persona Dos','Persona Tres','Persona Cuatro','Persona Cinco']);
  expect(diagram.edges.find(edge=>edge.target==='area-0')).toMatchObject({source:'direction',dashed:true});
  expect(diagram.edges.find(edge=>edge.source==='area-0-team-0'&&edge.target==='area-0-team-0-0')).toBeDefined();
  expect(diagram.edges.find(edge=>edge.source==='operations'&&edge.target==='area-0-team-0-0')).toBeDefined();
  for(const node of diagram.nodes) {
    expect(node.x+node.width).toBeLessThanOrEqual(diagram.width);
    expect(node.y+node.height).toBeLessThanOrEqual(diagram.height);
  }
});

test('usa la geometría original cuando el servidor confirma la coincidencia',()=>{
  const original=organizationDiagram(diagramChart);
  expect(organizationDiagram({...diagramChart,diagram:original})).toBe(original);
});
