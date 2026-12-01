import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getPasskeyStatus, registerPasskey, type PasskeyStatus } from "../api/passkeys";
import { PasskeyPanel } from "./PasskeyPanel";

vi.mock("../api/passkeys", () => ({ getPasskeyStatus: vi.fn(), registerPasskey: vi.fn() }));
const configured: PasskeyStatus = { enabled: true, schema_ready: true, ready: true, registered: false,
  origin: window.location.origin, rp_id: window.location.hostname };
function show(value = configured) {
  vi.mocked(getPasskeyStatus).mockResolvedValue(value);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><PasskeyPanel/></QueryClientProvider>);
}
beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { cleanup(); });

test("sin habilitación informa el motivo y no ofrece una firma alternativa", async () => {
  show({ ...configured, ready: false });
  expect(await screen.findByText(/No hay una firma alternativa por botón/)).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("un origen distinto no permite registrar una passkey", async () => {
  show({ ...configured, origin: "https://other.invalid" });
  expect(await screen.findByText(/pendiente de habilitación/)).toBeInTheDocument();
  expect(screen.queryByLabelText("Contraseña actual")).not.toBeInTheDocument();
});

test("una clave registrada no puede reemplazarse desde el perfil", async () => {
  show({ ...configured, registered: true });
  expect(await screen.findByText(/Ya tenés una passkey registrada/)).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("envía la contraseña para registro y la borra si se cancela", async () => {
  show();
  vi.mocked(registerPasskey).mockRejectedValue(new Error("La verificación se canceló."));
  const password = await screen.findByLabelText("Contraseña actual");
  fireEvent.change(password, { target: { value: "Synthetic!2026" } });
  fireEvent.click(screen.getByRole("button", { name: "Registrar Face ID / huella" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("se canceló");
  expect(registerPasskey).toHaveBeenCalledWith("Synthetic!2026");
  expect(password).toHaveValue("");
});

test("un registro exitoso actualiza el estado del dispositivo", async () => {
  show();
  vi.mocked(registerPasskey).mockResolvedValue();
  fireEvent.change(await screen.findByLabelText("Contraseña actual"), { target: { value: "Synthetic!2026" } });
  vi.mocked(getPasskeyStatus).mockResolvedValue({ ...configured, registered: true });
  fireEvent.click(screen.getByRole("button", { name: "Registrar Face ID / huella" }));
  await waitFor(() => { expect(screen.getByText(/Ya tenés una passkey registrada/)).toBeInTheDocument(); });
});
