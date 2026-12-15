import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCurrentUser, getReceipts, getDocumentEmployees, publishReceipt, type PayrollReceipt } from "../api/rrhh";
import { confirmReceiptName, getPasskeyStatus, signReceipt } from "../api/passkeys";
import { ReceiptsPage, ReceiptsWorkflow } from "./receipts-page";

vi.mock("../api/rrhh", () => ({ getCurrentUser: vi.fn(), getReceipts: vi.fn(), getDocumentEmployees: vi.fn(), publishReceipt: vi.fn() }));
vi.mock("../api/passkeys", () => ({ getPasskeyStatus: vi.fn(), signReceipt: vi.fn(), confirmReceiptName: vi.fn() }));
const receipt: PayrollReceipt = { id: 1, employee_id: 1, employee_name: "Persona sintética", employee_number: "TEST-1",
  period: "2026-11", deadline: null, state: "Pendiente", viewed_at: null, responded_at: null, response: null,
  employee_observation: null, original_filename: "prueba.pdf", file_hash: "a".repeat(64), created_at: "2026-11-01T00:00:00Z",
  signed: false, can_view: false, can_sign: true };
function show() {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><ReceiptsWorkflow/></QueryClientProvider></MemoryRouter>);
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCurrentUser).mockResolvedValue({ id: 1, username: "persona", display_name: "Persona", employee_id: 1,
    employee2_id: null, role: "empleado", must_change_password: false, permissions: [] });
  vi.mocked(getReceipts).mockResolvedValue({ total: 1, pending: 1, compliant: 0, non_compliant: 0, items: [receipt] });
  vi.mocked(getPasskeyStatus).mockResolvedValue({ enabled: true, schema_ready: true, ready: true,
    registered: true, origin: window.location.origin, rp_id: window.location.hostname });
  vi.mocked(getDocumentEmployees).mockResolvedValue([]);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test("la página vigente anuncia el lanzamiento sin consultar ni operar recibos", () => {
  render(<ReceiptsPage/>);
  expect(screen.getByRole("heading", {name:"Recibos de sueldo"})).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Pendiente");
  expect(screen.getByRole("heading", {name:"Próximamente su lanzamiento"})).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  for (const endpoint of [getReceipts, getPasskeyStatus, getDocumentEmployees, publishReceipt, signReceipt, confirmReceiptName]) expect(endpoint).not.toHaveBeenCalled();
});

test("el modo nominal exige nombre y consentimiento sin invocar biometría", async () => {
  vi.mocked(getPasskeyStatus).mockResolvedValue({mode:"name", enabled:true, schema_ready:true, ready:true, registered:false, origin:"https://example.test", rp_id:"example.test"});
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(confirmReceiptName).mockResolvedValue(undefined);
  show();
  fireEvent.click(await screen.findByRole("button", {name:"Confirmar recibo"}));
  const submit = screen.getByRole("button", {name:"Confirmar con mi nombre y apellido"});
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Nombre y apellido tal como figura en tu ficha"), {target:{value:"Persona sintética"}});
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(submit);
  await waitFor(() => { expect(confirmReceiptName).toHaveBeenCalledWith(1, "Persona sintética", true, "Conforme", ""); });
  expect(signReceipt).not.toHaveBeenCalled();
});

test("un recibo sin firma no presenta enlaces al PDF", async () => {
  show();
  expect(await screen.findByText("PDF bloqueado hasta firmar")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Descargar/ })).not.toBeInTheDocument();
});

test("la firma exige verificación del dispositivo antes de habilitar la descarga", async () => {
  show();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(signReceipt).mockResolvedValue();
  fireEvent.click(await screen.findByRole("button", { name: "Firmar recibo" }));
  expect(screen.getByText(/Vas a firmar sin vista previa/)).toBeInTheDocument();
  vi.mocked(getReceipts).mockResolvedValue({ total: 1, pending: 0, compliant: 1, non_compliant: 0,
    items: [{ ...receipt, state: "Conforme", signed: true, can_view: true, can_sign: false }] });
  fireEvent.click(screen.getByRole("button", { name: "Verificar identidad y firmar" }));
  expect(await screen.findByRole("link", { name: "Descargar firmado" })).toHaveAttribute("href", "/api/v1/documents/receipts/1/file?download=true");
  expect(signReceipt).toHaveBeenCalledWith(1, "Conforme", "");
});

test("un fallo de verificación no habilita descarga ni confirma el recibo", async () => {
  show();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(signReceipt).mockRejectedValue(new Error("Se canceló la verificación."));
  fireEvent.click(await screen.findByRole("button", { name: "Firmar recibo" }));
  fireEvent.click(screen.getByRole("button", { name: "Verificar identidad y firmar" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Se canceló");
  expect(screen.queryByRole("link", { name: /Descargar/ })).not.toBeInTheDocument();
});

test("sin passkey registrada conduce al perfil y no ofrece conformidad simple", async () => {
  vi.mocked(getPasskeyStatus).mockResolvedValue({ enabled: true, schema_ready: true, ready: true,
    registered: false, origin: window.location.origin, rp_id: window.location.hostname });
  show();
  expect(await screen.findByRole("link", { name: /Mi perfil/ })).toHaveAttribute("href", "/perfil");
  expect(await screen.findByRole("button", { name: "Firmar recibo" })).toBeDisabled();
  expect(signReceipt).not.toHaveBeenCalled();
});

test("la confirmación histórica sin passkey se presenta para ratificar", async () => {
  vi.mocked(getReceipts).mockResolvedValue({ total: 1, pending: 0, compliant: 1, non_compliant: 0,
    items: [{ ...receipt, state: "Conforme" }] });
  show();
  expect(await screen.findByRole("button", { name: "Ratificar con passkey" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Descargar/ })).not.toBeInTheDocument();
});

test("RRHH ve el original ajeno y utiliza destinatarios del módulo documentos", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue({ id: 2, username: "rrhh", display_name: "RRHH", employee_id: null,
    employee2_id: null, role: "recursos_humanos", must_change_password: false, permissions: [] });
  vi.mocked(getReceipts).mockResolvedValue({ total: 1, pending: 1, compliant: 0, non_compliant: 0,
    items: [{ ...receipt, can_view: true, can_sign: false }] });
  show();
  expect(await screen.findByRole("link", { name: "Descargar original (RRHH)" })).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Publicar recibo" })).toBeInTheDocument();
  expect(getDocumentEmployees).toHaveBeenCalledOnce();
  expect(publishReceipt).not.toHaveBeenCalled();
});
