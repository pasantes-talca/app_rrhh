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
  fireEvent.click(screen.getByLabelText('Solo empleados seleccionados'));
  expect(screen.getByRole('button',{name:'Publicar'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Buscar destinatarios'),{target:{value:'giuli'}});
  fireEvent.click(await screen.findByLabelText('Permitir a Giuliana'));
  expect(screen.queryByLabelText('Permitir a Adriano')).not.toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Pedir que confirmen que leyeron la noticia'));
  expect(screen.getByText(/quién confirmó y quién tiene la lectura pendiente/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Título',{exact:true}),{target:{value:'Aviso'}});
  fireEvent.change(screen.getByLabelText('Contenido',{exact:true}),{target:{value:'Texto'}});
  fireEvent.click(screen.getByRole('button',{name:'Publicar'}));
  await waitFor(()=>{expect(saveNews).toHaveBeenCalledWith(expect.objectContaining({audienceMode:'seleccion',includedEmployeeIds:[1],excludedEmployeeIds:[],requiresAcknowledgement:true,publishFrom:null,publishUntil:null}),undefined);});
});

test('permite excluir personas y programar un período en horario argentino',async()=>{
  show(true,'recursos_humanos');
  fireEvent.click(await screen.findByRole('button',{name:'Publicar noticia'}));
  fireEvent.click(await screen.findByLabelText('Permitir a Adriano'));
  fireEvent.click(screen.getByLabelText('Elegir fecha y hora de inicio'));
  fireEvent.click(screen.getByLabelText('Definir fecha y hora de finalización'));
  fireEvent.change(screen.getByLabelText('Visible desde'),{target:{value:'2030-02-10T09:00'}});
  fireEvent.change(screen.getByLabelText('Visible hasta'),{target:{value:'2030-02-10T08:00'}});
  expect(screen.getByRole('button',{name:'Programar publicación'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Visible hasta'),{target:{value:'2030-02-12T18:00'}});
  fireEvent.change(screen.getByLabelText('Título',{exact:true}),{target:{value:'Aviso'}});
  fireEvent.change(screen.getByLabelText('Contenido',{exact:true}),{target:{value:'Texto'}});
  fireEvent.click(screen.getByRole('button',{name:'Programar publicación'}));
  await waitFor(()=>{expect(saveNews).toHaveBeenCalledWith(expect.objectContaining({audienceMode:'todos',excludedEmployeeIds:[2],publishFrom:'2030-02-10T12:00:00.000Z',publishUntil:'2030-02-12T21:00:00.000Z'}),undefined);});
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
  expect(screen.queryByRole('heading', { name: item.title })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Publicar noticia' })).not.toBeInTheDocument();
  expect(screen.queryByText('Todavía no hay noticias publicadas.')).not.toBeInTheDocument();
  const fields = document.querySelector('.news-editor-fields');
  expect(fields).toContainElement(screen.getByLabelText('Título', { exact: true }));
  expect(fields).toContainElement(screen.getByRole('group', { name: '¿Quiénes pueden ver la noticia?' }));
  expect(fields).toContainElement(screen.getByRole('button', { name: 'Publicar' }));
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
