import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getWorkerHandbook } from "../api/handbook";
import { WorkerHandbookPage } from "./worker-handbook-page";

vi.mock('../api/handbook',() => ({getWorkerHandbook:vi.fn()}));
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { cleanup(); });
function show() {
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><WorkerHandbookPage/></QueryClientProvider>);
}

test("muestra el texto completo y un índice sin esconder capítulos", async () => {
  vi.mocked(getWorkerHandbook).mockResolvedValue({title:'Manual del trabajador',content:'# 1. OBJETIVO\n\nPrimer párrafo.\n\n# 10. SANCIONES\n\nÚltimo párrafo sin modificaciones.',sha256:'a'.repeat(64)});
  show();
  expect(await screen.findByText('Último párrafo sin modificaciones.')).toBeVisible();
  expect(screen.getByText('Primer párrafo.')).toBeVisible();
  const link = screen.getByRole('link',{name:'10. SANCIONES'});
  fireEvent.click(link);
  expect(screen.getByRole('heading',{name:'10. SANCIONES'})).toHaveFocus();
  expect(screen.getByRole('region',{name:'Lectura del manual'})).toBeVisible();
  expect(screen.queryByRole('region',{name:'Acuse de lectura'})).not.toBeInTheDocument();
  expect(screen.queryByText('Constancia de lectura')).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Confirmar lectura'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Ver seguimiento de lectura'})).not.toBeInTheDocument();
});

test("permite reintentar un error sin mostrar un documento parcial", async () => {
  vi.mocked(getWorkerHandbook).mockRejectedValue(new Error('No fue posible cargar el manual.'));
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible cargar');
  expect(screen.getByRole('button',{name:'Reintentar'})).toBeVisible();
  expect(screen.queryByRole('region',{name:'Lectura del manual'})).not.toBeInTheDocument();
});
