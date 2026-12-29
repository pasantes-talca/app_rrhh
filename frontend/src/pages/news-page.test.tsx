import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { getCurrentUser, getNews, getNewsRecipients, saveNews, type NewsItem } from "../api/rrhh";
import { NewsPage } from "./news-page";

vi.mock("../api/rrhh", () => ({getCurrentUser:vi.fn(),getNews:vi.fn(),getNewsRecipients:vi.fn(),saveNews:vi.fn(),deleteNews:vi.fn()}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function show(allowed: boolean, role='empleado', items: NewsItem[] = []) {
  vi.mocked(getCurrentUser).mockResolvedValue({id:1,username:"synthetic",display_name:"Persona",role,employee_id:null,employee2_id:null,must_change_password:false,permissions:[],can_publish_news:allowed});
  vi.mocked(getNews).mockResolvedValue(items);
  vi.mocked(saveNews).mockResolvedValue({id:20,title:'Aviso guardado',content:'Texto',visible_to_all:true,has_image:false,is_important_date:false,important_date:null,published_at:null,company_id:null,sector_id:null,publication_status:'published'});
  vi.mocked(getNewsRecipients).mockResolvedValue([{id:1,name:'Giuliana',employee_number:'10',company:'Oeste',plaza:'Salta',has_access:true},{id:2,name:'Adriano',employee_number:'11',company:'Oeste',plaza:'Mendoza',has_access:true}]);
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><NewsPage/></QueryClientProvider></MemoryRouter>);
}
test("sin autorización de publicación no muestra el botón", async () => {
  show(false);
  await screen.findByRole("heading", {name:"Noticias"});
  expect(screen.queryByRole("button",{name:"Publicar noticia"})).not.toBeInTheDocument();
});

test('selecciona empleados con buscador y explica la confirmación de lectura',async()=>{
  show(true,'recursos_humanos');
  fireEvent.click(await screen.findByRole('button',{name:'Publicar noticia'}));
  fireEvent.change(screen.getByLabelText('Tipo de noticia', { exact: true }), { target: { value: 'comunicado' } });
  fireEvent.click(screen.getByLabelText('Solo empleados seleccionados'));
  expect(screen.getByRole('button',{name:'Publicar ahora'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Buscar destinatarios'),{target:{value:'giuli'}});
  fireEvent.click(await screen.findByLabelText('Permitir a Giuliana'));
  expect(screen.queryByLabelText('Permitir a Adriano')).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Pedir que confirmen que leyeron la noticia'));
  expect(screen.getByText(/quién confirmó y quién tiene la lectura pendiente/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Título',{exact:true}),{target:{value:'Aviso'}});
  fireEvent.change(screen.getByLabelText('Contenido',{exact:true}),{target:{value:'Texto'}});
  fireEvent.click(screen.getByRole('button',{name:'Publicar ahora'}));
  await waitFor(()=>{expect(saveNews).toHaveBeenCalledWith(expect.objectContaining({audienceMode:'seleccion',includedEmployeeIds:[1],excludedEmployeeIds:[],requiresAcknowledgement:true,publishFrom:null,publishUntil:null}),undefined);});
});

test('permite excluir personas y programar un período en horario argentino',async()=>{
  vi.mocked(saveNews).mockResolvedValueOnce({id:10,title:'Aviso',content:'Texto',has_image:false,visible_to_all:true,is_important_date:false,important_date:null,published_at:'2030-02-10T12:00:00Z',company_id:null,sector_id:null,publication_status:'scheduled',publish_from:'2030-02-10T12:00:00Z'});
  show(true,'recursos_humanos');
  fireEvent.click(await screen.findByRole('button',{name:'Publicar noticia'}));
  fireEvent.change(screen.getByLabelText('Tipo de noticia', { exact: true }), { target: { value: 'comunicado' } });
  fireEvent.click(await screen.findByLabelText('Permitir a Adriano'));
  fireEvent.click(screen.getByLabelText('Programar fecha y hora'));
  fireEvent.click(screen.getByLabelText('Definir fecha y hora de finalización'));
  fireEvent.change(screen.getByLabelText('Fecha y hora de publicación'),{target:{value:'2030-02-10T09:00'}});
  fireEvent.change(screen.getByLabelText('Visible hasta'),{target:{value:'2030-02-10T08:00'}});
  expect(screen.getByRole('button',{name:'Guardar programación'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Visible hasta'),{target:{value:'2030-02-12T18:00'}});
  fireEvent.change(screen.getByLabelText('Título',{exact:true}),{target:{value:'Aviso'}});
  fireEvent.change(screen.getByLabelText('Contenido',{exact:true}),{target:{value:'Texto'}});
  fireEvent.click(screen.getByRole('button',{name:'Guardar programación'}));
  await waitFor(()=>{expect(saveNews).toHaveBeenCalledWith(expect.objectContaining({audienceMode:'todos',excludedEmployeeIds:[2],publishFrom:'2030-02-10T12:00:00.000Z',publishUntil:'2030-02-12T21:00:00.000Z'}),undefined);});
  expect(await screen.findByText(/Programación guardada.*09:00.*No necesitás volver a entrar/)).toBeVisible();
  expect(screen.queryByRole('heading',{name:'Nueva noticia'})).not.toBeInTheDocument();
});

test('ofrece publicar ahora o programar y no permite guardar sin una fecha futura',async()=>{
  show(true,'recursos_humanos');
  fireEvent.click(await screen.findByRole('button',{name:'Publicar noticia'}));
  fireEvent.change(screen.getByLabelText('Tipo de noticia',{exact:true}),{target:{value:'comunicado'}});
  expect(screen.getByRole('radio',{name:'Publicar ahora'})).toBeChecked();
  expect(screen.queryByLabelText('Fecha y hora de publicación')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio',{name:'Programar fecha y hora'}));
  expect(screen.getByRole('button',{name:'Guardar programación'})).toBeDisabled();
  expect(screen.getByText(/Hasta ese momento, los destinatarios no podrán verla/)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Fecha y hora de publicación'),{target:{value:'2020-01-01T09:00'}});
  expect(screen.getByRole('alert')).toHaveTextContent('Elegí una fecha y hora futuras');
  expect(screen.getByRole('button',{name:'Guardar programación'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Fecha y hora de publicación'),{target:{value:'2030-02-10T09:00'}});
  expect(screen.getByRole('button',{name:'Guardar programación'})).toBeEnabled();
  expect(screen.getByText(/no necesitás volver a entrar ni dejar esta pantalla abierta/)).toBeVisible();
  expect(screen.getByLabelText('Definir fecha y hora de finalización')).not.toBeChecked();
  expect(saveNews).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('radio',{name:'Publicar ahora'}));
  expect(screen.queryByLabelText('Fecha y hora de publicación')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Publicar ahora'})).toBeEnabled();
});

test('editar una noticia ya publicada conserva su fecha original sin presentarla como programada',async()=>{
  const item:NewsItem={id:14,title:'Ya publicada',content:'Mensaje anterior',visible_to_all:true,has_image:false,is_important_date:false,important_date:null,published_at:'2020-01-01T12:00:00Z',company_id:null,sector_id:null,publish_from:'2020-01-01T12:00:00Z',publication_status:'published'};
  vi.mocked(saveNews).mockResolvedValueOnce(item);
  show(true,'recursos_humanos',[item]);
  fireEvent.click(await screen.findByRole('button',{name:'Editar'}));
  expect(screen.getByRole('radio',{name:'Publicar ahora'})).toBeChecked();
  expect(screen.getByText(/La noticia ya está publicada/)).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Guardar cambios'}));
  await waitFor(()=>{expect(saveNews).toHaveBeenCalledWith(expect.objectContaining({publishFrom:item.publish_from,publishUntil:null}),item.id);});
  expect(await screen.findByText('Cambios guardados.')).toBeVisible();
});

test('guarda una programación sin exigir fecha de finalización',async()=>{
  vi.mocked(saveNews).mockResolvedValueOnce({id:10,title:'Aviso',content:'Texto',visible_to_all:true,has_image:false,is_important_date:false,important_date:null,published_at:null,company_id:null,sector_id:null,publication_status:'scheduled',publish_from:'2030-02-10T12:00:00Z'});
  show(true,'recursos_humanos');
  fireEvent.click(await screen.findByRole('button',{name:'Publicar noticia'}));
  fireEvent.change(screen.getByLabelText('Tipo de noticia',{exact:true}),{target:{value:'comunicado'}});
  fireEvent.change(screen.getByLabelText('Título',{exact:true}),{target:{value:'Aviso'}});
  fireEvent.change(screen.getByLabelText('Contenido',{exact:true}),{target:{value:'Texto'}});
  fireEvent.click(screen.getByRole('radio',{name:'Programar fecha y hora'}));
  fireEvent.change(screen.getByLabelText('Fecha y hora de publicación'),{target:{value:'2030-02-10T09:00'}});
  fireEvent.click(screen.getByRole('button',{name:'Guardar programación'}));
  await waitFor(()=>{expect(saveNews).toHaveBeenCalledWith(expect.objectContaining({publishFrom:'2030-02-10T12:00:00.000Z',publishUntil:null}),undefined);});
  expect(await screen.findByText(/Programación guardada/)).toBeVisible();
});
test.each(['recursos_humanos','gerencia','administrador'])("%s con autorización del servidor puede publicar", async role => {
  show(true,role);
  expect(await screen.findByRole("button",{name:"Publicar noticia"})).toBeInTheDocument();
});

test('crear o editar muestra solo la carga y reúne todos los datos a la izquierda de la vista previa', async () => {
  const item: NewsItem = { id: 5, title: 'Publicación anterior', content: 'Contenido anterior', visible_to_all: true, has_image: false, is_important_date: false, important_date: null, published_at: null, company_id: null, sector_id: null };
  show(true, 'recursos_humanos', [item]);
  await screen.findByRole('heading', { name: item.title });
  fireEvent.click(screen.getByRole('button', { name: 'Publicar noticia' }));
  expect(screen.getByRole('heading', { name: 'Nueva noticia' })).toHaveFocus();
  expect(screen.queryByLabelText('Título', { exact: true })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Tipo de noticia', { exact: true }), { target: { value: 'comunicado' } });
  expect(screen.queryByRole('heading', { name: item.title })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Publicar noticia' })).not.toBeInTheDocument();
  expect(screen.queryByText('Todavía no hay noticias publicadas.')).not.toBeInTheDocument();
  const fields = document.querySelector('.news-editor-fields');
  expect(fields).toContainElement(screen.getByLabelText('Título', { exact: true }));
  expect(fields).toContainElement(screen.getByRole('group', { name: '¿Quiénes pueden ver la noticia?' }));
  expect(fields).toContainElement(screen.getByRole('button', { name: 'Publicar ahora' }));
  expect(fields).not.toContainElement(screen.getByRole('complementary', { name: 'Vista previa de la noticia' }));
  fireEvent.change(screen.getByLabelText('Título', { exact: true }), { target: { value: 'Borrador sin publicar' } });
  expect(screen.getByRole('complementary')).toHaveTextContent('Borrador sin publicar');
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(await screen.findByRole('heading', { name: item.title })).toBeVisible();
  expect(saveNews).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  expect(screen.getByRole('heading', { name: 'Editar noticia' })).toHaveFocus();
  expect(document.querySelector('[data-notification-record]')).toBeNull();
  expect(screen.getByLabelText('Título', { exact: true })).toHaveValue(item.title);
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar formulario de noticia' }));
  expect(await screen.findByRole('heading', { name: item.title })).toBeVisible();
});
