import { expect, test } from "vitest";
import { hasRole, roleLabel } from "./roles";

test("combina Gerencia y RRHH sin administración y conserva compatibilidad", () => {
  const user = { role: "gerencia", roles: ["gerencia", "recursos_humanos"] };
  expect(hasRole(user, "recursos_humanos")).toBe(true);
  expect(hasRole(user, "gerencia")).toBe(true);
  expect(hasRole(user, "administrador")).toBe(false);
  expect(roleLabel(user)).toBe("Gerencia · Recursos Humanos");
  expect(hasRole({ role: "empleado" }, "recursos_humanos")).toBe(false);
  expect(hasRole({ role: "recursos_humanos" }, "recursos_humanos")).toBe(true);
});
