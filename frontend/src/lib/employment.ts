export const employeeInactiveEvent = "talca:employee-inactive";
export const employeeInactiveMessage = "Fuiste dado de baja. Tu acceso al sistema está bloqueado. Contactá a Recursos Humanos.";
export class EmployeeInactiveError extends Error {
  constructor() { super(employeeInactiveMessage); this.name = "EmployeeInactiveError"; }
}
