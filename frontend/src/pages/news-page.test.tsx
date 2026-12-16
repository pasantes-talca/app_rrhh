import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { getCurrentUser, getNews } from "../api/rrhh";
import { NewsPage } from "./news-page";

vi.mock("../api/rrhh", () => ({getCurrentUser:vi.fn(),getNews:vi.fn(),saveNews:vi.fn(),deleteNews:vi.fn()}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
function show(allowed: boolean, role='empleado') {
  vi.mocked(getCurrentUser).mockResolvedValue({id:1,username:"synthetic",display_name:"Persona",role,employee_id:null,employee2_id:null,must_change_password:false,permissions:[],can_publish_news:allowed});
  vi.mocked(getNews).mockResolvedValue([]);
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><NewsPage/></QueryClientProvider></MemoryRouter>);
}
test("sin autorización de publicación no muestra el botón", async () => {
  show(false);
  await screen.findByRole("heading", {name:"Noticias"});
  expect(screen.queryByRole("button",{name:"Publicar noticia"})).not.toBeInTheDocument();
});
test.each(['recursos_humanos','gerencia','administrador'])("%s con autorización del servidor puede publicar", async role => {
  show(true,role);
  expect(await screen.findByRole("button",{name:"Publicar noticia"})).toBeInTheDocument();
});
