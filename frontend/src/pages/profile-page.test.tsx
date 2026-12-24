import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as api from '../api/rrhh';
import type { ProfileCatalogs, UserProfile } from '../api/rrhh';
import { ProfilePage } from './profile-page';
import { isProfileValueEmpty, profileCorrectionFields } from '../lib/profile-policy';

vi.mock('../components/PasskeyPanel', () => ({PasskeyPanel: () => null}));
vi.mock('../api/rrhh', () => ({
  getCurrentUser: vi.fn(() => Promise.resolve({must_change_password: false})),
  getProfile: vi.fn(), getProfileCatalogs: vi.fn(), updateProfile: vi.fn(), requestProfileCorrection: vi.fn(),
  downloadAddressDeclaration: vi.fn(), changePassword: vi.fn(), uploadProfilePhoto: vi.fn(), deleteProfilePhoto: vi.fn(),
}));

const profile: UserProfile = {
  username: 'persona', display_name: 'Persona de prueba', employee_id: 1, email: 'persona@example.invalid', has_photo: false,
  source_employee2: false, phone: null, birth_date: '1990-01-01', gender: null, address: null, province: null, postal_code: null,
  driver_license: null, document_number: 'TEST-1', cuil: null, employee_number: '1', company_id: 1, sector_id: null,
  position_id: null, supervisor_id: 2, schedule_id: null, workday_hours: 0, start_date: null, employee_state: 'Activo',
  employee_data: {banco: 'Banco vigente', salud_reporte: 'Reporte\nactual', plaza: null, supervisor: 'Jefa'},
};
const catalogs: ProfileCatalogs = {
  companies: [{id: 1, name: 'Oeste'}], sectors: [{id:1,name:'Administración'},{id:2,name:'Compras'}], positions: [], schedules: [], supervisors: [{id: 2, name: 'Jefa'}],
  employee_fields: [
    {column: 'banco', label: 'Banco', group: 'Datos bancarios', type: 'text', read_only: false},
    {column: 'salud_reporte', label: 'Reporte de salud', group: 'Salud', type: 'text', read_only: false},
    {column: 'plaza', label: 'Plaza / ciudad', group: 'Datos laborales', type: 'text', read_only: false},
    {column: 'supervisor', label: 'Supervisor de origen', group: 'Datos laborales', type: 'text', read_only: true},
  ],
};
let client: QueryClient;
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getProfile).mockResolvedValue(structuredClone(profile));
  vi.mocked(api.getProfileCatalogs).mockResolvedValue(catalogs);
  client = new QueryClient({defaultOptions: {queries: {retry: false}, mutations: {retry: false}}});
});
afterEach(() => {cleanup(); client.clear();});
function mount() {
  return render(<MemoryRouter><QueryClientProvider client={client}><ProfilePage/></QueryClientProvider></MemoryRouter>);
}

test('muestra los valores guardados bloqueados, incluso cero y textos multilínea', async () => {
  mount();
  const form = within(await screen.findByRole('form', {name: 'Datos del empleado'}));
  for (const label of ['Nombre y apellido', 'Correo', 'DNI', 'Legajo', 'Horas de jornada', 'Banco', 'Reporte de salud', 'Supervisor', 'Supervisor de origen']) {
    expect(form.getByLabelText(label, {exact: true})).toHaveAttribute('readonly');
  }
  expect(form.getByLabelText('Empresa', {exact: true})).toHaveAttribute('readonly');
  expect(form.getByLabelText('Empresa', {exact: true})).toHaveValue('Oeste');
  expect(form.queryByRole('combobox', {name:'Empresa'})).not.toBeInTheDocument();
  expect(form.getByLabelText('Sector', {exact: true})).not.toBeDisabled();
  expect(form.getByLabelText('Teléfono', {exact: true})).not.toHaveAttribute('readonly');
  expect(form.getByLabelText('Plaza / ciudad', {exact: true})).not.toHaveAttribute('readonly');
});

test('un dato registrado lleva al formulario de corrección sin desbloquearlo',async()=>{
  mount();
  const form=within(await screen.findByRole('form',{name:'Datos del empleado'}));
  const section=document.getElementById('profile-correction');
  if(!(section instanceof HTMLDetailsElement))throw new Error('Falta el formulario de corrección');
  section.scrollIntoView=vi.fn();
  fireEvent.click(form.getByRole('link',{name:'Solicitar corrección de Empresa'}));
  expect(section.open).toBe(true);
  expect(screen.getByLabelText('Dato a corregir')).toHaveFocus();
  expect(form.getByLabelText('Empresa',{exact:true})).toHaveAttribute('readonly');
  expect(api.updateProfile).not.toHaveBeenCalled();
});

test('no bloquea un campo vacío mientras se escribe; lo bloquea después de guardarlo', async () => {
  vi.mocked(api.updateProfile).mockResolvedValue({...profile, phone: '12345'});
  mount();
  const form = await screen.findByRole('form', {name: 'Datos del empleado'});
  const phone = within(form).getByLabelText('Teléfono', {exact: true});
  fireEvent.change(phone, {target: {value: '1'}});
  expect(phone).not.toHaveAttribute('readonly');
  fireEvent.change(phone, {target: {value: '12345'}});
  fireEvent.submit(form);
  await waitFor(() => {expect(phone).toHaveAttribute('readonly');});
  expect(phone).toHaveValue('12345');
  expect(api.updateProfile).toHaveBeenCalledWith(expect.objectContaining({phone: '12345'}), profile);
});

test('Sector vacío permite buscar y completar desde el catálogo',async()=>{
  mount();
  const form=within(await screen.findByRole('form',{name:'Datos del empleado'}));
  fireEvent.click(form.getByRole('combobox',{name:'Sector'}));
  fireEvent.change(screen.getByRole('combobox',{name:'Buscar opciones de Sector'}),{target:{value:'compr'}});
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option',{name:'Compras'}));
  expect(form.getByRole('combobox',{name:'Sector'})).toHaveValue('2');
  expect(api.requestProfileCorrection).not.toHaveBeenCalled();
});

test('Sector cargado sigue siendo desplegable y prepara una solicitud sin cambiar el vigente',async()=>{
  vi.mocked(api.getProfile).mockResolvedValue({...profile,sector_id:1});
  vi.mocked(api.requestProfileCorrection).mockResolvedValue({id:43,status:'Pendiente'});
  mount();
  const form=within(await screen.findByRole('form',{name:'Datos del empleado'}));
  const section=document.getElementById('profile-correction');
  if(!(section instanceof HTMLDetailsElement))throw new Error('Falta el formulario de corrección');
  section.scrollIntoView=vi.fn();
  fireEvent.click(form.getByRole('combobox',{name:'Sector'}));
  fireEvent.click(within(screen.getByRole('listbox')).getByRole('option',{name:'Compras'}));
  expect(section.open).toBe(true);
  expect(form.getByRole('combobox',{name:'Sector'})).toHaveValue('1');
  const correction=within(screen.getByRole('form',{name:'Solicitud de corrección de datos'}));
  expect(correction.getByLabelText('Dato a corregir')).toHaveValue('sector_id');
  expect(correction.getByLabelText('Nuevo valor propuesto')).toHaveValue('2');
  expect(api.updateProfile).not.toHaveBeenCalled();
  expect(api.requestProfileCorrection).not.toHaveBeenCalled();
  fireEvent.change(correction.getByLabelText('Motivo del cambio'),{target:{value:'Cambio de sector informado'}});
  fireEvent.click(correction.getByRole('button',{name:'Enviar solicitud de cambio'}));
  await waitFor(()=>{expect(api.requestProfileCorrection).toHaveBeenCalledWith({field:'sector_id',value:2,reason:'Cambio de sector informado'});});
  expect(form.getByRole('combobox',{name:'Sector'})).toHaveValue('1');
});

test('envía el valor propuesto y el motivo sin cambiar ni desbloquear el valor vigente', async () => {
  vi.mocked(api.requestProfileCorrection).mockResolvedValue({id: 42, status: 'Pendiente'});
  mount();
  await screen.findByRole('form', {name: 'Datos del empleado'});
  fireEvent.click(screen.getByText('Solicitar cambio a RRHH', {exact: true}));
  const correction = within(screen.getByRole('form', {name: 'Solicitud de corrección de datos'}));
  const fields = correction.getByLabelText('Dato a corregir');
  expect(within(fields).queryByRole('option', {name: 'Teléfono'})).toBeNull();
  expect(within(fields).queryByRole('option', {name: /Supervisor/})).toBeNull();
  fireEvent.change(fields, {target: {value: 'employee_data.banco'}});
  fireEvent.change(correction.getByLabelText('Nuevo valor propuesto'), {target: {value: 'Banco nuevo'}});
  fireEvent.change(correction.getByLabelText('Motivo del cambio'), {target: {value: 'Cambio de entidad bancaria'}});
  fireEvent.click(correction.getByRole('button', {name: 'Enviar solicitud de cambio'}));
  await waitFor(() => {expect(correction.getByRole('status')).toHaveTextContent('Tu dato actual sigue sin cambios');});
  expect(api.requestProfileCorrection).toHaveBeenCalledWith({field: 'employee_data.banco', value: 'Banco nuevo', reason: 'Cambio de entidad bancaria'});
  expect(correction.getByRole('link', {name: 'Ver solicitud'})).toHaveAttribute('href', '/mis-solicitudes?tramite=42');
  expect(screen.getByLabelText('Banco', {exact: true})).toHaveValue('Banco vigente');
  expect(screen.getByLabelText('Banco', {exact: true})).toHaveAttribute('readonly');
  expect(api.updateProfile).not.toHaveBeenCalled();
});

test('muestra el rechazo del servidor sin modificar el dato', async () => {
  vi.mocked(api.requestProfileCorrection).mockRejectedValue(new Error('Ya tenés una actualización pendiente.'));
  mount();
  await screen.findByRole('form', {name: 'Datos del empleado'});
  fireEvent.click(screen.getByText('Solicitar cambio a RRHH', {exact: true}));
  const form = screen.getByRole('form', {name: 'Solicitud de corrección de datos'});
  fireEvent.change(within(form).getByLabelText('Dato a corregir'), {target: {value: 'document_number'}});
  fireEvent.change(within(form).getByLabelText('Nuevo valor propuesto'), {target: {value: 'TEST-NEW'}});
  fireEvent.change(within(form).getByLabelText('Motivo del cambio'), {target: {value: 'Documento correcto'}});
  fireEvent.submit(form);
  expect(await within(form).findByRole('alert')).toHaveTextContent('Ya tenés una actualización pendiente.');
  expect(screen.getByLabelText('DNI', {exact: true})).toHaveValue('TEST-1');
});

test('sólo considera vacíos null, undefined y texto en blanco; no cero ni false', () => {
  for (const value of [null, undefined, '', '   ']) expect(isProfileValueEmpty(value)).toBe(true);
  for (const value of [0, '0', false, 'Dato']) expect(isProfileValueEmpty(value)).toBe(false);
  const fields = profileCorrectionFields(profile, catalogs);
  expect(fields.find(item => item.key === 'workday_hours')?.value).toBe(0);
  expect(fields.some(item => item.key === 'employee_data.supervisor' || item.key === 'supervisor_id' || item.key === 'employee_state')).toBe(false);
});
