import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { OrganizationDiagram } from './organization-diagram';
import type { Organization } from '../api/rrhh';

afterEach(()=>{cleanup();vi.restoreAllMocks();});
const chart:Organization={site:'mendoza',site_label:'Mendoza',sites:[],version:'test',updated_at:'2026-12-17',can_edit:false,editor_ready:true,total_people:3,
  leadership:[{title:'Dirección',name:'Persona Uno'},{title:'Operaciones',name:'Persona Dos'}],
  areas:[{name:'Calidad',color:'cyan',icon:'bi-people',manager:{title:'Líder',name:'Agustín Rodríguez'},teams:[]}]};

test('permite acercar, buscar sin ocultar jerarquías y ampliar/cerrar con Escape',()=>{
  vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{callback(0);return 1;});
  render(<OrganizationDiagram data={chart}/>);
  expect(screen.getByRole('region',{name:'Esquema con desplazamiento horizontal y vertical'})).toHaveAttribute('tabindex','0');
  expect(screen.getByLabelText('Nivel de zoom')).toHaveTextContent('100%');
  fireEvent.click(screen.getByRole('button',{name:'Acercar organigrama'}));
  expect(screen.getByLabelText('Nivel de zoom')).toHaveTextContent('125%');
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'agustin'}});
  expect(screen.getByRole('status',{name:'Resultados de búsqueda'})).toHaveTextContent('1 coincidencia');
  expect(screen.getByText('Agustín Rodríguez').closest('article')).toHaveClass('org-scheme-match');
  expect(screen.getByText('Persona Uno')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Ampliar ventana'}));
  expect(screen.getByRole('button',{name:'Reducir ventana'})).toHaveAttribute('aria-pressed','true');
  fireEvent.keyDown(document,{key:'Escape'});
  expect(screen.getByRole('button',{name:'Ampliar ventana'})).toHaveAttribute('aria-pressed','false');
});

test('usa puntas pequeñas ancladas al cuadro y distingue el vínculo funcional del jerárquico',()=>{
  const area=chart.areas[0];
  if(!area)throw new Error('Falta el área de prueba');
  const {container}=render(<OrganizationDiagram data={{...chart,areas:[{...area,reporting_style:'funcional'}]}}/>);
  const marker=container.querySelector('marker');
  expect(marker).toHaveAttribute('markerUnits','userSpaceOnUse');
  expect(marker).toHaveAttribute('refX','9');
  expect(marker).toHaveAttribute('markerWidth','9');
  expect(marker?.querySelector('path')).toHaveAttribute('d','M 0 0 L 9 3.5 L 0 7 L 2 3.5 Z');
  const hierarchy=container.querySelector('polyline[data-source="direction"][data-target="operations"]');
  expect(hierarchy).toHaveAttribute('marker-end',`url(#${marker?.id??''})`);
  expect(hierarchy).toHaveAttribute('stroke-width','1.5');
  expect(hierarchy).not.toHaveAttribute('stroke-dasharray');
  const functional=container.querySelector('polyline[data-target="area-0"]');
  expect(functional).toHaveClass('org-scheme-edge-functional');
  expect(functional).toHaveAttribute('stroke-dasharray','3 6');
  expect(functional).not.toHaveAttribute('marker-end');
});

test('prioriza la posición exacta del archivo sin ocultar la opción publicada por RRHH',()=>{
  const reference={source:'Original.drawio',sha256:'reference',width:900,height:650,focus_id:'original',
    nodes:[{id:'original',title:'Cuadro del archivo',members:['Persona del archivo'],x:430,y:35,width:216,height:108}],edges:[]};
  const data={...chart,reference_diagram:reference};
  const change=vi.fn();
  const {container,rerender}=render(<OrganizationDiagram data={data} onLayoutChange={change}/>);
  expect(screen.getByRole('button',{name:'Según el Draw.io'})).toHaveAttribute('aria-pressed','true');
  expect(container.querySelector('[data-diagram-node="original"]')).toHaveStyle({left:'430px',top:'35px',width:'216px',height:'108px'});
  expect(screen.getByText(/Hay cambios publicados por RRHH/)).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Versión publicada por RRHH'}));
  expect(change).toHaveBeenCalledWith('published');
  rerender(<OrganizationDiagram data={data} layout="published" onLayoutChange={change}/>);
  expect(container.querySelector('[data-diagram-node="original"]')).not.toBeInTheDocument();
  expect(screen.getByText('Agustín Rodríguez')).toBeVisible();
  expect(screen.getByRole('button',{name:'Versión publicada por RRHH'})).toHaveAttribute('aria-pressed','true');
});

test('una revisión editada usa siempre sus cuadros y líneas guardados, no vuelve al original ni calcula otra distribución',()=>{
  const saved={source:'Original.drawio',sha256:'reference',width:900,height:650,focus_id:'fixed',
    nodes:[{id:'fixed',title:'Cargo editado',members:['Persona editada'],x:430,y:35,width:216,height:108}],
    edges:[{id:'line',source:null,target:'fixed',points:[[538,0],[538,35]] as [number,number][],dashed:false,arrow:true}]};
  const node=saved.nodes[0];
  if(!node)throw new Error('Falta el cuadro de prueba');
  const data={...chart,layout_diagram:saved,reference_diagram:{...saved,nodes:[{...node,title:'Cargo viejo',members:['Persona vieja']}]}};
  const {container,rerender}=render(<OrganizationDiagram data={data} onLayoutChange={vi.fn()}/>);
  expect(screen.getByText('Persona editada')).toBeVisible();
  expect(screen.queryByText('Persona vieja')).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Según el Draw.io'})).not.toBeInTheDocument();
  const rectangle=container.querySelector('[data-diagram-node="fixed"]');
  expect(rectangle).toHaveStyle({left:'430px',top:'35px',width:'216px',height:'108px'});
  const points=container.querySelector('polyline')?.getAttribute('points');
  rerender(<OrganizationDiagram data={{...data,layout_diagram:{...saved,nodes:[{...node,members:['Otro cambio']}]}}} layout="published"/>);
  expect(screen.getByText('Otro cambio')).toBeVisible();
  expect(rectangle).toHaveStyle({left:'430px',top:'35px',width:'216px',height:'108px'});
  expect(container.querySelector('polyline')).toHaveAttribute('points',points);
});
