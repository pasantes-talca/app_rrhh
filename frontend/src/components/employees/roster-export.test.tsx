import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterAll,afterEach,beforeAll,beforeEach,expect,test,vi} from 'vitest';
import {downloadRosterExcel,getRosterExportOptions} from '../../api/employees-export';
import {listEmployees} from '../../api/rrhh';
import {RosterExport} from './roster-export';

vi.mock('../../api/employees-export',()=>({downloadRosterExcel:vi.fn(),getRosterExportOptions:vi.fn()}));
vi.mock('../../api/rrhh',()=>({listEmployees:vi.fn()}));
const fields=[{key:'nombre_apellido',label:'Nombre y apellido',group:'Identificación'},{key:'legajo',label:'Legajo',group:'Identificación'},{key:'cbu',label:'CBU',group:'Datos bancarios'},{key:'estado_salud',label:'Estado de salud',group:'Salud y cobertura'}];
const scope={query:'Persona',state:'Activo',filters:{companies:['1'],plazas:['salta']}};
const person=(id:number)=>({id,display_name:`Persona ${id.toString()}`,employee_number:`00${id.toString()}`,company:'Oeste',sector:null,position:null,estado:'Activo',plaza:'Salta'});
beforeAll(()=>{
  Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(this:HTMLDialogElement){this.setAttribute('open','');}});
  Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(this:HTMLDialogElement){this.removeAttribute('open');}});
});
afterAll(()=>{Reflect.deleteProperty(HTMLDialogElement.prototype,'showModal');Reflect.deleteProperty(HTMLDialogElement.prototype,'close');});
beforeEach(()=>{
  vi.mocked(getRosterExportOptions).mockResolvedValue({fields,defaults:['nombre_apellido','legajo']});
  vi.mocked(downloadRosterExcel).mockResolvedValue();
  vi.mocked(listEmployees).mockImplementation((_query,page=1)=>Promise.resolve({page,total:26,page_size:25,items:[person(page===1?11:12)]}));
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.clearAllMocks();});
async function show(){
  const close=vi.fn();
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><RosterExport scope={scope} onClose={close}/></QueryClientProvider>);
  await screen.findByRole('checkbox',{name:'Nombre y apellido'});
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Descargar Excel'})).toBeEnabled();});
  return close;
}

test('descarga todos los filtrados y solo los campos marcados, sin datos sensibles por defecto',async()=>{
  await show();
  expect(screen.getByRole('dialog',{name:'Descargar nómina en Excel'})).toBeVisible();
  expect(screen.getByRole('radio',{name:/Todos los empleados filtrados/})).toBeChecked();
  expect(screen.getByText('26 empleados · 2 campos')).toBeVisible();
  expect(screen.getByRole('checkbox',{name:'CBU'})).not.toBeChecked();
  expect(screen.getByRole('checkbox',{name:'Estado de salud'})).not.toBeChecked();
  fireEvent.click(screen.getByRole('checkbox',{name:'Legajo'}));
  fireEvent.click(screen.getByRole('button',{name:'Descargar Excel'}));
  await screen.findByText('Excel descargado.');
  expect(downloadRosterExcel).toHaveBeenCalledWith(scope,{selection:'filtered',fields:['nombre_apellido']});
});

test('selección manual conserva empleados al paginar, buscar y quitar una selección',async()=>{
  await show();
  fireEvent.click(screen.getByRole('radio',{name:/Elegir empleados/}));
  const first=await screen.findByRole('checkbox',{name:/Persona 11/});
  expect(screen.getByRole('button',{name:'Descargar Excel'})).toBeDisabled();
  fireEvent.click(first);
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Página siguiente de selección'})).toBeEnabled();});
  fireEvent.click(screen.getByRole('button',{name:'Página siguiente de selección'}));
  fireEvent.click(await screen.findByRole('checkbox',{name:/Persona 12/}));
  fireEvent.change(screen.getByRole('searchbox',{name:'Buscar empleados para descargar'}),{target:{value:'Otra'}});
  await waitFor(()=>{expect(listEmployees).toHaveBeenLastCalledWith('Otra',1,'Activo',scope.filters);});
  fireEvent.click(screen.getByText('Ver empleados seleccionados (2)'));
  fireEvent.click(screen.getByRole('button',{name:'Quitar a Persona 11'}));
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Descargar Excel'})).toBeEnabled();});
  fireEvent.click(screen.getByRole('button',{name:'Descargar Excel'}));
  await screen.findByText('Excel descargado.');
  expect(downloadRosterExcel).toHaveBeenCalledWith(scope,{selection:'selected',fields:['nombre_apellido','legajo'],employee_ids:[12]});
});

test('seleccionar una página no selecciona las demás y desmarcar campos bloquea la descarga',async()=>{
  await show();
  fireEvent.click(screen.getByRole('radio',{name:/Elegir empleados/}));
  await screen.findByRole('checkbox',{name:/Persona 11/});
  await waitFor(()=>{expect(screen.getByRole('button',{name:'Seleccionar esta página'})).toBeEnabled();});
  fireEvent.click(screen.getByRole('button',{name:'Seleccionar esta página'}));
  expect(screen.getByText('1 seleccionados')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Desmarcar todos'}));
  expect(screen.getByRole('button',{name:'Descargar Excel'})).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox',{name:'CBU'}));
  expect(screen.getByRole('button',{name:'Descargar Excel'})).toBeEnabled();
  fireEvent.click(screen.getByRole('button',{name:'Solo campos básicos'}));
  expect(screen.getByRole('checkbox',{name:'CBU'})).not.toBeChecked();
  fireEvent.click(screen.getByRole('button',{name:'Quitar selección'}));
  expect(screen.getByRole('button',{name:'Descargar Excel'})).toBeDisabled();
});

test('un error de descarga conserva selección y permite reintentar',async()=>{
  await show();
  vi.mocked(downloadRosterExcel).mockRejectedValueOnce(new Error('No tenés permiso para descargar la nómina.'));
  fireEvent.click(screen.getByRole('button',{name:'Descargar Excel'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('No tenés permiso');
  expect(screen.getByRole('checkbox',{name:'Legajo'})).toBeChecked();
  fireEvent.click(screen.getByRole('button',{name:'Descargar Excel'}));
  await screen.findByText('Excel descargado.');
});

test('cierra por botón o Escape sin descargar',async()=>{
  const close=await show();
  const dialog=screen.getByRole('dialog');
  fireEvent(dialog,new Event('cancel',{bubbles:false,cancelable:true}));
  expect(close).toHaveBeenCalledTimes(1);
  fireEvent.click(within(dialog).getByRole('button',{name:'Cerrar descarga de nómina'}));
  expect(close).toHaveBeenCalledTimes(2);
  expect(downloadRosterExcel).not.toHaveBeenCalled();
});
