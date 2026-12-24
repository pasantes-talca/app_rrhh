import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter,Route,Routes} from 'react-router-dom';
import {afterEach,expect,test} from 'vitest';
import {BackButton} from './back-button';

afterEach(()=>{cleanup();window.history.replaceState(null,'');});
function show(entries:string[]){
  render(<MemoryRouter initialEntries={entries} initialIndex={entries.length-1}>
    <BackButton/>
    <Routes><Route path="/" element={<h1>Inicio de prueba</h1>}/><Route path="/nomina" element={<h1>Nómina de prueba</h1>}/><Route path="/perfil" element={<h1>Perfil de prueba</h1>}/></Routes>
  </MemoryRouter>);
}
test('vuelve a la pantalla anterior conservando el historial de navegación',async()=>{
  window.history.replaceState({idx:1},'');
  show(['/nomina','/perfil']);
  fireEvent.click(screen.getByRole('button',{name:'Volver a la pantalla anterior'}));
  expect(await screen.findByRole('heading',{name:'Nómina de prueba'})).toBeVisible();
});
test('un enlace directo sin historial interno vuelve al inicio',async()=>{
  window.history.replaceState({idx:0},'');
  show(['/perfil']);
  fireEvent.click(screen.getByRole('button',{name:'Volver a la pantalla anterior'}));
  expect(await screen.findByRole('heading',{name:'Inicio de prueba'})).toBeVisible();
  expect(screen.queryByRole('button',{name:'Volver a la pantalla anterior'})).not.toBeInTheDocument();
});
