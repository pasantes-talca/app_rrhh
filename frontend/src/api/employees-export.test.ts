import {afterEach,expect,test,vi} from 'vitest';
import {downloadRosterExcel,getRosterExportOptions} from './employees-export';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
const scope={query:'Persona',state:'Inactivo',filters:{companies:['1','unassigned'],plazas:['salta']}};
const selection={selection:'selected' as const,employee_ids:[11,12],fields:['legajo','nombre_apellido']};

test('descarga por POST con filtros, campos e IDs elegidos y libera el archivo temporal',async()=>{
  vi.useFakeTimers();
  const fetch=vi.fn().mockImplementation((path:string)=>Promise.resolve(path.includes('/auth/csrf')?Response.json({csrf_token:'synthetic-token'}):new Response('synthetic-xlsx',{headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}})));
  vi.stubGlobal('fetch',fetch);
  const create=vi.fn().mockReturnValue('blob:synthetic-roster'),revoke=vi.fn();
  vi.stubGlobal('URL',class extends URL{static createObjectURL=create;static revokeObjectURL=revoke;});
  let filename='';
  vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(function(this:HTMLAnchorElement){filename=this.download;});
  await downloadRosterExcel(scope,selection);
  const call=fetch.mock.calls.find(([path])=>String(path).includes('/employees/export?'));
  expect(call).toBeDefined();
  const params=new URL(String(call?.[0]),'https://example.invalid').searchParams;
  expect(params.getAll('companies')).toEqual(['1','unassigned']);
  expect(params.getAll('plazas')).toEqual(['salta']);
  expect(params.get('state')).toBe('Inactivo');
  expect(params.get('q')).toBe('Persona');
  expect(params.get('filter_context')).toBe('roster');
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/employees/export?'),expect.objectContaining({method:'POST',credentials:'include',body:JSON.stringify(selection)}));
  expect(filename).toBe('nomina.xlsx');
  vi.runAllTimers();
  expect(revoke).toHaveBeenCalledWith('blob:synthetic-roster');
  expect(document.querySelector('a[download]')).toBeNull();
});

test.each([400,403,500])('un error HTTP %s no se guarda como Excel',async(status)=>{
  vi.stubGlobal('fetch',vi.fn().mockImplementation((path:string)=>Promise.resolve(path.includes('/auth/csrf')?Response.json({csrf_token:'synthetic-token'}):Response.json({detail:'Selección inválida'},{status}))));
  await expect(downloadRosterExcel(scope,selection)).rejects.toThrow(status===403?'No tenés permiso':'Selección inválida');
});

test('HTML con estado 200 no se descarga como XLSX',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockImplementation((path:string)=>Promise.resolve(path.includes('/auth/csrf')?Response.json({csrf_token:'synthetic-token'}):new Response('<html>login</html>',{headers:{'content-type':'text/html'}}))));
  await expect(downloadRosterExcel(scope,selection)).rejects.toThrow('no devolvió un Excel válido');
});

test('consulta el catálogo permitido de campos',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({fields:[{key:'legajo',label:'Legajo',group:'Identificación'}],defaults:['legajo']})));
  expect((await getRosterExportOptions()).defaults).toEqual(['legajo']);
});
