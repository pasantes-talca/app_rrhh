import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { request } from "../../api/rrhh";
import { CompanyFilter } from "./company-filter";

vi.mock("../../api/rrhh", () => ({ request: vi.fn() }));
const companies = [{ value: "oeste", label: "Oeste" }, { value: "consultora", label: "Consultora" }, { value: "pcm", label: "PCM" }, { value: "oelsa", label: "OELSA" }];
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { cleanup(); });
function show() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><CompanyFilter/></QueryClientProvider>);
}
test("muestra las cuatro empresas y permite volver a todas", async () => {
  vi.mocked(request).mockImplementation((_path, init) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as { company: string } : { company: "" };
    return Promise.resolve(Response.json({ selected: body.company, companies }));
  });
  show();
  await screen.findByRole("option", { name: "OELSA" });
  const select = screen.getByLabelText("Filtrar por empresa");
  fireEvent.change(select, { target: { value: "oeste" } });
  await waitFor(() => { expect(select).toHaveValue("oeste"); });
  expect(request).toHaveBeenCalledWith("/api/v1/company-scope", { method: "POST", body: JSON.stringify({ company: "oeste" }) });
  fireEvent.change(select, { target: { value: "" } });
  await waitFor(() => { expect(select).toHaveValue(""); });
});
test("si el servidor rechaza el cambio mantiene la selección anterior y muestra error", async () => {
  vi.mocked(request).mockResolvedValueOnce(Response.json({ selected: "oeste", companies })).mockResolvedValueOnce(new Response(null, { status: 403 }));
  show();
  await screen.findByRole("option", { name: "OELSA" });
  fireEvent.change(screen.getByLabelText("Filtrar por empresa"), { target: { value: "pcm" } });
  expect(await screen.findByRole("alert")).toHaveTextContent("No fue posible cambiar");
  expect(screen.getByLabelText("Filtrar por empresa")).toHaveValue("oeste");
});
