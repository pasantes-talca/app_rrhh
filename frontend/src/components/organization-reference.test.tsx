import { cleanup,fireEvent,render,screen } from '@testing-library/react';
import { afterEach,test,expect } from 'vitest';
import { OrganizationReference } from './organization-reference';

afterEach(cleanup);
const reference={filename:'Documento recibido.pdf',sha256:'synthetic',matches_current:true,pages:[
  {title:'Vista general',url:'/api/v1/organization/reference/1?site=mendoza',width:2000,height:1000},
  {title:'Finanzas',url:'/api/v1/organization/reference/2?site=mendoza',width:1000,height:1600},
]};

test('conserva páginas, permite ampliar y desplaza dentro de la tarjeta',()=>{
  render(<OrganizationReference reference={reference} site="Mendoza"/>);
  const image=screen.getByRole('img');
  expect(image).toHaveAttribute('src',reference.pages[0]?.url);
  expect(image).toHaveStyle({width:'100%'});
  expect(screen.getByRole('button',{name:'Página anterior del organigrama'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Ampliar'}));
  expect(image).toHaveStyle({width:'2000px'});
  fireEvent.change(screen.getByRole('combobox',{name:'Ampliación del organigrama'}),{target:{value:'200'}});
  expect(image).toHaveStyle({width:'4000px'});
  fireEvent.click(screen.getByRole('button',{name:'Página siguiente del organigrama'}));
  expect(screen.getByRole('img')).toHaveAttribute('src',reference.pages[1]?.url);
  expect(screen.getByRole('button',{name:'Página siguiente del organigrama'})).toBeDisabled();
  expect(screen.getByRole('region',{name:'Organigrama con desplazamiento interno'})).toHaveAttribute('tabindex','0');
  fireEvent.change(screen.getByRole('combobox',{name:'Página o sección del documento'}),{target:{value:'0'}});
  expect(screen.getByRole('img')).toHaveAttribute('src',reference.pages[0]?.url);
});

test('un error de imagen no muestra una página incorrecta y se recupera al cambiar de sección',()=>{
  render(<OrganizationReference reference={reference} site="Mendoza"/>);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar esta página');
  fireEvent.click(screen.getByRole('button',{name:'Página siguiente del organigrama'}));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('img')).toHaveAttribute('src',reference.pages[1]?.url);
});
