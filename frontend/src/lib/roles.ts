import type { SessionUser } from "../api/rrhh";

type UserRoles = Pick<SessionUser, "role" | "roles">;
export function hasRole(user: UserRoles | undefined, ...names: string[]) {
  if (!user) return false;
  return names.some(name => name === user.role || user.roles?.includes(name));
}

export function roleLabel(user: UserRoles | undefined) {
  if (!user) return "";
  const labels: Record<string, string> = { administrador: "Administrador", gerencia: "Gerencia", recursos_humanos: "Recursos Humanos", empleado: "Empleado", supervisor: "Supervisor" };
  return [...new Set([user.role, ...(user.roles ?? [])])].map(role => labels[role] ?? role).join(" · ");
}
