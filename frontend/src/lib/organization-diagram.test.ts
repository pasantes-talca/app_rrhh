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
  expect(diagram.edges.find(edge=>edge.source==='operations'&&edge.target==='area-0-team-0-0')).toMatchObject({dashed:false,arrow:true});
  for(const node of diagram.nodes) {
    expect(node.x+node.width).toBeLessThanOrEqual(diagram.width);
    expect(node.y+node.height).toBeLessThanOrEqual(diagram.height);
  }
});

test('las flechas salen debajo del responsable y llegan arriba sin atravesar otros cuadros',()=>{
  const chart=structuredClone(diagramChart);
  const area=chart.areas[0];
  if(!area)throw new Error('Falta el área de prueba');
  area.teams.push({title:'Otro equipo',members:['Persona Seis'],children:[{title:'Otra rama',members:['Persona Siete']}]});
  const diagram=organizationDiagram(chart);
  for(const edge of diagram.edges) {
    const source=diagram.nodes.find(node=>node.id===edge.source);
    const target=diagram.nodes.find(node=>node.id===edge.target);
    if(!source||!target)throw new Error('Conexión sin cuadro de origen o destino');
    expect(edge.points[0]).toEqual([source.x+source.width/2,source.y+source.height]);
    expect(edge.points.at(-1)).toEqual([target.x+target.width/2,target.y]);
    for(let i=1;i<edge.points.length;i++) {
      const a=edge.points[i-1]; const b=edge.points[i];
      if(!a||!b)throw new Error('Conexión sin coordenadas');
      expect(a[0]===b[0]||a[1]===b[1]).toBe(true);
      for(const node of diagram.nodes) {
        const crosses=a[0]===b[0]
          ? a[0]>node.x&&a[0]<node.x+node.width&&Math.max(a[1],b[1])>node.y&&Math.min(a[1],b[1])<node.y+node.height
          : a[1]>node.y&&a[1]<node.y+node.height&&Math.max(a[0],b[0])>node.x&&Math.min(a[0],b[0])<node.x+node.width;
        expect(crosses,`${edge.id} atraviesa ${node.id}`).toBe(false);
      }
    }
  }
});

test('usa la geometría original cuando el servidor confirma la coincidencia',()=>{
  const original=organizationDiagram(diagramChart);
  expect(organizationDiagram({...diagramChart,diagram:original})).toBe(original);
});

test('los equipos hermanos quedan en paralelo y comparten la línea del responsable',()=>{
  const chart=structuredClone(diagramChart);
  const area=chart.areas[0];
  if(!area)throw new Error('Falta el área');
  area.teams.push({title:'Otro equipo',members:['Otra persona'],children:[{title:'Asistentes',members:['Asistente']} ]});
  const diagram=organizationDiagram(chart);
  const node=(id:string)=>{
    const result=diagram.nodes.find(item=>item.id===id);
    if(!result)throw new Error(`Falta ${id}`);
    return result;
  };
  const manager=node('area-0');
  const first=node('area-0-team-0');
  const second=node('area-0-team-1');
  expect(first.y).toBe(second.y);
  expect(second.x).toBeGreaterThan(first.x+first.width);
  expect(manager.x+manager.width/2).toBe((first.x+first.width/2+second.x+second.width/2)/2);
  expect(node('area-0-team-0-0').y).toBe(node('area-0-team-1-0').y);
  const connections=diagram.edges.filter(edge=>edge.source===manager.id);
  expect(connections).toHaveLength(2);
  expect(connections[0]?.points[1]).toEqual(connections[1]?.points[1]);
  expect(connections.map(edge=>edge.target)).toEqual([first.id,second.id]);
  expect(diagram.edges.some(edge=>edge.source===first.id&&edge.target===second.id)).toBe(false);
});

test('reserva espacio para subárboles amplios y listas largas sin cambiar los datos publicados',()=>{
  const chart=structuredClone(diagramChart);
  const area=chart.areas[0];
  if(!area)throw new Error('Falta el área');
  area.teams.push({title:'Equipo con varios responsables y una descripción extensa',members:Array.from({length:20},(_,index)=>`Persona de nombre y apellido compuesto ${String(index)}`),
    children:[{title:'Una rama',members:[]},{title:'Otra rama',members:[]}]});
  chart.areas.push({...structuredClone(area),name:'Segunda área',reports_to:'operaciones'});
  const before=structuredClone(chart);
  const diagram=organizationDiagram(chart);
  expect(chart).toEqual(before);
  for(const node of diagram.nodes) {
    expect(node.x).toBeGreaterThanOrEqual(0);
    expect(node.x+node.width).toBeLessThanOrEqual(diagram.width);
    expect(node.y+node.height).toBeLessThanOrEqual(diagram.height);
    for(const other of diagram.nodes.filter(item=>item.id!==node.id)) {
      expect(node.x<other.x+other.width&&node.x+node.width>other.x&&node.y<other.y+other.height&&node.y+node.height>other.y,
        `${node.id} se superpone con ${other.id}`).toBe(false);
    }
  }
  for(const edge of diagram.edges)for(let i=1;i<edge.points.length;i++) {
    const a=edge.points[i-1];const b=edge.points[i];
    if(!a||!b)throw new Error('Faltan coordenadas');
    expect(a[0]===b[0]||a[1]===b[1]).toBe(true);
    for(const node of diagram.nodes) {
      const crosses=a[0]===b[0]
        ? a[0]>node.x&&a[0]<node.x+node.width&&Math.max(a[1],b[1])>node.y&&Math.min(a[1],b[1])<node.y+node.height
        : a[1]>node.y&&a[1]<node.y+node.height&&Math.max(a[0],b[0])>node.x&&Math.min(a[0],b[0])<node.x+node.width;
      expect(crosses,`${edge.id} atraviesa ${node.id}`).toBe(false);
    }
  }
});

test('un organigrama sin áreas conserva las gerencias y su conexión',()=>{
  const diagram=organizationDiagram({...diagramChart,areas:[]});
  expect(diagram.nodes.map(node=>node.id)).toEqual(['direction','operations']);
  expect(diagram.edges).toHaveLength(1);
  expect(diagram.nodes[0]?.x).toBe(diagram.nodes[1]?.x);
});
