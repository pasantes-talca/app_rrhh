export const employeeInactiveEvent = "talca:employee-inactive";
export const employeeInactiveMessage = "Fuiste dado de baja. Tu acceso al sistema está bloqueado. Contactá a Recursos Humanos.";
export class EmployeeInactiveError extends Error {
  constructor(message = employeeInactiveMessage) { super(message); this.name = "EmployeeInactiveError"; }
}

export const employmentStatusLabel = (state: string | null) => state === 'Baja' || state === 'Dado de baja' ? 'Inactivo' : state || 'Sin informar';
