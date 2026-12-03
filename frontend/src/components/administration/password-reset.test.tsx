import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getSecuritySettings, resetAdminPassword, type AdminUser } from "../../api/rrhh";
import { PasswordReset } from "./password-reset";

vi.mock("../../api/rrhh", () => ({ getSecuritySettings: vi.fn(), resetAdminPassword: vi.fn() }));
const user: AdminUser = {
  id: 7, username: "synthetic", display_name: "Prueba", email: null,
  employee_id: null, role_id: 1, role: "empleado", active: true,
  protected: false, editable: true, last_access: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(getSecuritySettings).mockResolvedValue({ password_min_length: 12, session_max_minutes: 480 });
  vi.mocked(resetAdminPassword).mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
async function show() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <PasswordReset user={user} onClose={vi.fn()}/>
  </QueryClientProvider>);
  await screen.findByText("Mínimo 12 caracteres.");
}
test("enfoca el formulario y respeta la longitud configurada", async () => {
  await show();
  const input = screen.getByLabelText("Nueva contraseña temporal");
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute("minlength", "12");
});
test("cancelar la confirmación no cambia la contraseña", async () => {
  await show();
  vi.spyOn(window, "confirm").mockReturnValue(false);
  fireEvent.change(screen.getByLabelText("Nueva contraseña temporal"), { target: { value: "Synthetic!NEW" } });
  fireEvent.submit(screen.getByRole("form"));
  expect(resetAdminPassword).not.toHaveBeenCalled();
});
test("restablece la cuenta elegida y limpia la contraseña temporal", async () => {
  await show();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.change(screen.getByLabelText("Nueva contraseña temporal"), { target: { value: "Synthetic!NEW" } });
  fireEvent.submit(screen.getByRole("form"));
  await screen.findByText("Contraseña restablecida y sesiones cerradas.");
  expect(resetAdminPassword).toHaveBeenCalledWith(7, "Synthetic!NEW");
  expect(screen.getByLabelText("Nueva contraseña temporal")).toHaveValue("");
});
test("muestra el rechazo del servidor y permite corregir la contraseña", async () => {
  await show();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  vi.mocked(resetAdminPassword).mockRejectedValue(new Error("La contraseña no cumple la política de seguridad."));
  fireEvent.change(screen.getByLabelText("Nueva contraseña temporal"), { target: { value: "Synthetic!NEW" } });
  fireEvent.submit(screen.getByRole("form"));
  expect(await screen.findByRole("alert")).toHaveTextContent("La contraseña no cumple");
  fireEvent.change(screen.getByLabelText("Nueva contraseña temporal"), { target: { value: "Synthetic!OTHER" } });
  await waitFor(() => { expect(screen.queryByRole("alert")).not.toBeInTheDocument(); });
});
