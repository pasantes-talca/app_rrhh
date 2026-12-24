import {useState} from 'react';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,beforeEach,expect,test,vi} from 'vitest';
import type {Organization} from '../api/rrhh';
import {previewOrganization} from '../api/organization';
import {editorDraft} from '../lib/organization-editor';
import {OrganizationVisualEditor} from './organization-visual-editor';

vi.mock('../api/organization',()=>({previewOrganization:vi.fn()}));
const publish=vi.fn(),changed=vi.fn();
const chart:Organization={site:'salta',site_label:'Salta',sites:[],version:'initial',updated_at:'2026-12-23',can_edit:true,editor_ready:true,total_people:3,
  leadership:[{title:'Dirección',name:'Uno'},{title:'Operaciones',name:'Dos'}],areas:[{name:'Área A',color:'red',icon:'bi-people',manager:{title:'Responsable',name:'Tres'},teams:[]}]};
function Harness(){const [value,setValue]=useState(()=>editorDraft(chart));return <OrganizationVisualEditor value={value} onChange={next=>{changed(next);setValue(next);}} onPublish={publish} onCancel={vi.fn()} onForms={vi.fn()} saving={false}/>;}
beforeEach(()=>{vi.clearAllMocks();vi.mocked(previewOrganization).mockImplementation(value=>Promise.resolve(value));});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

test('selecciona un cuadro, edita desde el panel y deshace/rehace antes de publicar',async()=>{
  render(<Harness/>);
  expect(screen.getByRole('region',{name:'Lienzo editable del organigrama'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Área A'}));
  fireEvent.change(screen.getByLabelText('Área'),{target:{value:'Área modificada'}});
  expect(publish).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Deshacer cambio'}));
  expect(screen.getByLabelText('Área')).toHaveValue('Área A');
  fireEvent.click(screen.getByRole('button',{name:'Rehacer cambio'}));
  expect(screen.getByLabelText('Área')).toHaveValue('Área modificada');
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Publicar cambios'})).toBeEnabled();});
  vi.spyOn(window,'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button',{name:'Publicar cambios'}));
  expect(publish).toHaveBeenCalledOnce();
});

test('agrega un dependiente con sus integrantes y conserva el borrador si falla la validación',async()=>{
  render(<Harness/>);
  fireEvent.click(screen.getByRole('button',{name:'Área A'}));
  fireEvent.click(screen.getByRole('button',{name:'Agregar dependiente'}));
  fireEvent.change(screen.getByLabelText('Equipo / rama'),{target:{value:'Equipo nuevo'}});
  fireEvent.change(screen.getByLabelText('Integrantes (uno por línea)'),{target:{value:'Giuliana\nAdriano'}});
  const latest=vi.mocked(changed).mock.calls.at(-1)?.[0] as Organization;
  expect(latest.areas[0]?.teams[0]?.members).toEqual(['Giuliana','Adriano']);
  vi.mocked(previewOrganization).mockRejectedValue(new Error('Revisá la distribución.'));
  await waitFor(()=>{expect(screen.getByRole('alert')).toHaveTextContent('Revisá la distribución.');});
  expect(screen.getByRole('button',{name:'Publicar cambios'})).toBeDisabled();
  expect(screen.getByLabelText('Equipo / rama')).toHaveValue('Equipo nuevo');
  expect(publish).not.toHaveBeenCalled();
});
