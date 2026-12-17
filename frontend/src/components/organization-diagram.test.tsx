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
