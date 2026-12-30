import { z } from "zod";
import { newsDesignSchema, type NewsDesign } from '../lib/news-design';
import { EmployeeInactiveError, employeeInactiveEvent } from "../lib/employment";

const healthSchema = z.object({ status: z.literal("ok"), service: z.string(), version: z.string() });
export type Health = z.infer<typeof healthSchema>;

const userSchema = z.object({
  id: z.number(), username: z.string(), display_name: z.string().nullable(), role: z.string(),
  roles: z.array(z.string()).optional(),
  employee_id: z.number().nullable(), employee2_id: z.number().nullable(),
  must_change_password: z.boolean(), permissions: z.array(z.string()),
  can_publish_news: z.boolean().optional(),
  can_supervise: z.boolean().optional(),
  can_request_overtime: z.boolean().optional(),
  can_review_overtime: z.boolean().optional(),
  can_export_vacations: z.boolean().optional(),
  can_export_employees: z.boolean().optional(),
  can_register_vacations: z.boolean().optional(),
  vacation_blocked_months: z.array(z.number().int().min(1).max(12)).optional(),
});
export type SessionUser = z.infer<typeof userSchema>;

const overtimeIndicatorsSchema = z.object({year:z.number(), month:z.number(), hours:z.coerce.number(), employees:z.number(), records:z.number(), by_region:z.record(z.string(),z.coerce.number()), by_sector:z.record(z.string(),z.coerce.number()), amount:z.null(), notice:z.string()});
export async function getOvertimeIndicators(year: number, month: number) {
  const response = await request(`/api/v1/indicators/overtime?year=${String(year)}&month=${String(month)}`);
  if (!response.ok) throw new Error("No fue posible consultar los indicadores de horas extra.");
  return overtimeIndicatorsSchema.parse(await response.json());
}

export async function downloadAddressDeclaration() {
  const response = await request("/api/v1/profile/address-declaration");
  if (!response.ok) throw new Error("Guardá tu nombre, DNI, domicilio y provincia antes de descargar la declaración.");
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = "declaracion-jurada-domicilio.pdf";
  link.click();
  window.setTimeout(() => { URL.revokeObjectURL(url); }, 1000);
}

const loginSchema = z.object({ user: userSchema, csrf_token: z.string() });
const employeePageSchema = z.object({
  items: z.array(z.object({ id: z.number(), estado: z.string().nullable(), employee_number: z.string().nullable(), display_name: z.string(), company: z.string().nullable(), sector: z.string().nullable(), position: z.string().nullable(), photo_url: z.string().nullable().optional(), plaza: z.string().nullable().optional() })),
  total: z.number(), page: z.number(), page_size: z.number(),
  includes_unassigned: z.boolean().optional(),
});
export type EmployeePage = z.infer<typeof employeePageSchema>;
export const employmentMovementSchema = z.object({ movimiento: z.enum(['egreso', 'reingreso', 'correccion_egreso']), fecha: z.string(), ingreso_original: z.string().nullable(), ingreso_periodo: z.string().nullable(), egreso_anterior: z.string().nullable() });
export type EmploymentMovement = z.infer<typeof employmentMovementSchema>;
const employeeDetailSchema = z.object({ id:z.number(), estado:z.string().nullable(), numero_legajo:z.string().nullable(), numero_documento:z.string().nullable(), nombre:z.string().nullable(), apellido:z.string().nullable(), nombre_completo:z.string().nullable(), empresa:z.string().nullable(), sector:z.string().nullable(), puesto:z.string().nullable(), fecha_ingreso:z.string().nullable(), fecha_egreso:z.string().nullable().optional(), fecha_reingreso:z.string().nullable().optional(), historial_laboral:z.array(employmentMovementSchema).optional(), correo:z.string().nullable(), telefono:z.string().nullable(), fecha_nacimiento:z.string().nullable(), sexo:z.string().nullable(), domicilio:z.string().nullable(), provincia:z.string().nullable(), codigo_postal:z.string().nullable(), cuil:z.string().nullable(), licencia_conducir:z.string().nullable() });
export type EmployeeDetail = z.infer<typeof employeeDetailSchema>;

const vacationSummarySchema = z.object({
  year: z.number(), employee_name: z.string(), employee_number: z.string().nullable(), start_date: z.string().nullable(),
  seniority_months: z.number().nullable(), entitled_days: z.coerce.number().nullable(), used_days: z.coerce.number(),
  reserved_days: z.coerce.number(), current_balance: z.coerce.number(), available_to_request: z.coerce.number(), source: z.string(),
});
export type VacationSummary = z.infer<typeof vacationSummarySchema>;

const vacationCalendarSchema = z.object({
  year: z.number(), month: z.number(), management_view: z.boolean(), people_count: z.number(),
  events: z.array(z.object({ key: z.string(), employee2_id: z.number().nullable(), employee_name: z.string(), employee_number: z.string().nullable(), date_from: z.string(), date_to: z.string(), original_date_to: z.string().nullable().optional(), inconsistent_date: z.boolean().optional(), days: z.coerce.number().nullable(), status: z.string(), kind: z.string(), detail: z.string().nullable() })),
});
export type VacationCalendar = z.infer<typeof vacationCalendarSchema>;

const absenceViewSchema = z.object({ id: z.number(), employee_number: z.string(), employee_name: z.string(), area: z.string().nullable(), plant: z.string().nullable(), type_code: z.number(), category: z.string(), description: z.string(), date_from: z.string(), date_to: z.string(), calendar_days: z.number() });
const absencePageSchema = z.object({ items: z.array(absenceViewSchema), total_records: z.number(), total_people: z.number(), total_days: z.number(), page: z.number(), page_size: z.number(), can_create: z.boolean().default(false) });
export type AbsencePage = z.infer<typeof absencePageSchema>;
const seriesSchema = z.object({ labels: z.array(z.string()), values: z.array(z.coerce.number()) });
const absenceIndicatorsSchema = z.object({ date_from: z.string(), date_to: z.string(), active_employees: z.number(), absent_employees: z.number(), absent_workdays: z.number(), rate: z.number(), unjustified_days: z.number(), average_per_absent_employee: z.number(), variation: z.number().nullable(), categories: seriesSchema, people: seriesSchema, areas: seriesSchema, weekdays: seriesSchema, detail: z.array(absenceViewSchema) });
export type AbsenceIndicators = z.infer<typeof absenceIndicatorsSchema>;
const newsSchema = z.object({ id: z.number(), title: z.string(), content: z.string(), has_image: z.boolean(), visible_to_all: z.boolean(), is_important_date: z.boolean(), important_date: z.string().nullable(), company_id: z.number().nullable(), sector_id: z.number().nullable(), published_at: z.string().nullable(), requires_acknowledgement: z.boolean().optional(), audience_mode:z.enum(['todos','seleccion','legacy']).optional(), included_employee_ids:z.array(z.number()).optional(), excluded_employee_ids:z.array(z.number()).optional(), publish_from:z.string().nullable().optional(),publish_until:z.string().nullable().optional(),publication_status:z.enum(['scheduled','published','expired']).optional(),can_read:z.boolean().optional(),design:newsDesignSchema.nullable().optional() });
export type NewsItem = z.infer<typeof newsSchema>;
const sanctionSchema = z.object({ id: z.number(), employee_id: z.number(), employee_name: z.string(), employee_number: z.string().nullable(), kind: z.string(), date: z.string(), date_from: z.string().nullable(), date_to: z.string().nullable(), days: z.coerce.number().nullable(), remaining_days: z.number().nullable(), reason: z.string(), description: z.string().nullable(), observations: z.string().nullable(), state: z.string(), has_file: z.boolean(), original_filename: z.string().nullable(), notified_at: z.string().nullable() });
export type Sanction = z.infer<typeof sanctionSchema>;
const sanctionSummarySchema = z.object({ total: z.number(), drafts: z.number(), notified: z.number(), suspensions: z.number(), items: z.array(sanctionSchema) });
const sanctionEmployeeSchema = z.object({ id: z.number(), display_name: z.string(), employee_number: z.string().nullable() });
export type SanctionEmployee = z.infer<typeof sanctionEmployeeSchema>;
const overtimeSchema = z.object({ id: z.number(), employee_id: z.number(), employee_name: z.string(), employee_number: z.string().nullable(), date: z.string(), time_from: z.string().nullable(), time_to: z.string().nullable(), hours: z.coerce.number().nullable(), reason: z.string().nullable(), state: z.string(), observations: z.string().nullable(), manually_loaded_by_employee: z.boolean(), created_at: z.string(), origin:z.enum(['manual','veotime']).optional(), supervisor_id:z.number().nullable().optional(), can_supervisor_resolve:z.boolean().optional(), can_hr_resolve:z.boolean().optional() });
export type Overtime = z.infer<typeof overtimeSchema>;
const overtimeSummarySchema = z.object({ items: z.array(overtimeSchema), pending_manual: z.number() });
const documentTypeSchema = z.object({ id: z.number(), name: z.string() });
export type DocumentType = z.infer<typeof documentTypeSchema>;
const documentSchema = z.object({ id: z.number(), employee_id: z.number().nullable(), employee_name: z.string().nullable(), employee_number: z.string().nullable(), type_id: z.number(), type_name: z.string(), name: z.string(), original_filename: z.string().nullable(), visible_to_employee: z.boolean(), observations: z.string().nullable(), state: z.string(), source: z.string(), created_at: z.string(), review_request_id: z.number().nullable().optional(), review_status: z.string().nullable().optional() });
export type HrDocument = z.infer<typeof documentSchema>;
const documentFolderSchema = z.object({ employee_id: z.number(), employee_name: z.string(), employee_number: z.string().nullable(), employee_sent: z.number(), shared_by_hr: z.number(), total: z.number(), last_document_at: z.string() });
export type DocumentFolder = z.infer<typeof documentFolderSchema>;
const receiptSchema = z.object({ id: z.number(), employee_id: z.number(), employee_name: z.string(), employee_number: z.string().nullable(), period: z.string(), deadline: z.string().nullable(), state: z.string(), viewed_at: z.string().nullable(), responded_at: z.string().nullable(), response: z.string().nullable(), employee_observation: z.string().nullable(), original_filename: z.string().nullable(), file_hash: z.string(), created_at: z.string(), signed: z.boolean(), can_view: z.boolean(), can_sign: z.boolean() });
export type PayrollReceipt = z.infer<typeof receiptSchema>;
const receiptSummarySchema = z.object({ total: z.number(), pending: z.number(), compliant: z.number(), non_compliant: z.number(), items: z.array(receiptSchema) });
const catalogItemSchema = z.object({ id: z.number(), name: z.string() });
const profileEmployeeFieldSchema = z.object({ column: z.string(), label: z.string(), group: z.string(), type: z.enum(["text", "date", "datetime", "number"]), read_only: z.boolean() });
export type ProfileEmployeeField = z.infer<typeof profileEmployeeFieldSchema>;
export const profileCatalogsSchema = z.object({ companies: z.array(catalogItemSchema), sectors: z.array(catalogItemSchema), positions: z.array(catalogItemSchema), schedules: z.array(catalogItemSchema), supervisors: z.array(catalogItemSchema), employee_fields: z.array(profileEmployeeFieldSchema).default([]) });
export type ProfileCatalogs = z.infer<typeof profileCatalogsSchema>;
const profileSchema = z.object({ username: z.string(), display_name: z.string(), email: z.string().nullable(), has_photo: z.boolean(), employee_id: z.number().nullable(), source_employee2: z.boolean(), phone: z.string().nullable(), birth_date: z.string().nullable(), gender: z.string().nullable(), address: z.string().nullable(), province: z.string().nullable(), postal_code: z.string().nullable(), driver_license: z.string().nullable(), document_number: z.string().nullable(), cuil: z.string().nullable(), employee_number: z.string().nullable(), company_id: z.number().nullable(), sector_id: z.number().nullable(), position_id: z.number().nullable(), supervisor_id: z.number().nullable(), schedule_id: z.number().nullable(), workday_hours: z.coerce.number().nullable(), start_date: z.string().nullable(), employee_state: z.string().nullable(), employee_data: z.record(z.string(), z.string().nullable()).default({}), pending_review: z.boolean().optional(), change_request_id: z.number().nullable().optional() });
export type UserProfile = z.infer<typeof profileSchema>;
const adminSummarySchema = z.object({ users: z.number(), active_users: z.number(), operations_30_days: z.number(), unreviewed_errors: z.number(), open_sessions: z.number() });
const adminUserSchema = z.object({ id: z.number(), username: z.string(), display_name: z.string().nullable(), email: z.string().nullable(), employee_id: z.number().nullable(), role_id: z.number(), role: z.string(), roles: z.array(z.string()).optional(), active: z.boolean(), protected: z.boolean(), editable: z.boolean(), can_reset_password: z.boolean().optional(), last_access: z.string().nullable() });
export type AdminUser = z.infer<typeof adminUserSchema>;
const adminRoleSchema = z.object({ id: z.number(), name: z.string() }); export type AdminRole = z.infer<typeof adminRoleSchema>;
const auditSchema = z.object({ id: z.number(), username: z.string().nullable(), module: z.string(), action: z.string(), endpoint: z.string().nullable(), method: z.string().nullable(), detail: z.string().nullable(), ip: z.string().nullable(), http_status: z.number().nullable(), created_at: z.string() });
const activityReportSchema = z.object({ username: z.string().nullable(), module: z.string(), action: z.string(), total: z.number() });
const systemErrorSchema = z.object({ id: z.number(), code: z.number().nullable(), endpoint: z.string().nullable(), method: z.string().nullable(), message: z.string(), ip: z.string().nullable(), reviewed: z.boolean(), review_reason: z.string().nullable(), created_at: z.string() });
const securitySettingsSchema = z.object({ password_min_length: z.number(), session_max_minutes: z.number() }); export type SecuritySettings = z.infer<typeof securitySettingsSchema>;
const sessionSchema = z.object({ id: z.string(), username: z.string(), ip: z.string().nullable(), started_at: z.string(), last_activity: z.string() });
const systemStatusSchema = z.object({ database_version: z.string(), database_latency_ms: z.number(), database_name: z.string(), schema_name: z.string(), python_version: z.string(), environment: z.string(), controls: z.record(z.string(), z.boolean()) });
const leaveTypeSchema = z.object({
  id: z.number(), name: z.string(), description: z.string().nullable(), attachment_required: z.boolean(),
  max_days_per_request: z.number().nullable().optional(), annual_allowance: z.number().nullable().optional(),
  exceptional_annual_allowance: z.number().nullable().optional(), day_type: z.string().nullable().optional(),
  requested_days: z.number().nullable().optional(),
  balance: z.object({ year: z.number(), used_days: z.coerce.number(), pending_days: z.coerce.number(), available_days: z.coerce.number().nullable() }).optional(),
}); export type LeaveType = z.infer<typeof leaveTypeSchema>;
const leaveSchema = z.object({ id: z.number(), employee_id: z.number(), employee_name: z.string(), type_id: z.number(), type_name: z.string(), date_from: z.string(), date_to: z.string(), days: z.coerce.number().nullable(), reason: z.string().nullable(), status: z.string(), supervisor_status: z.string(), hr_observation: z.string().nullable(), supervisor_observation: z.string().nullable(), has_attachment: z.boolean(), created_at: z.string(), can_supervisor_resolve:z.boolean().optional(), can_hr_resolve:z.boolean().optional(),vacation_details:z.object({calculation:z.object({return_date:z.string(),requested_date_to:z.string(),holiday_days:z.number(),balance_year:z.number()}).nullable(),registration:z.object({mode:z.string()}).nullable()}).nullable().optional() }); export type Leave = z.infer<typeof leaveSchema>;
export function parseVacation(body:unknown){return leaveSchema.parse(body);}
const organizationPersonSchema = z.object({ title: z.string(), name: z.string() });
export type OrganizationTeam = {title:string;members:string[];layout_id?:string | undefined;children?:OrganizationTeam[] | undefined};
const organizationTeamSchema: z.ZodType<OrganizationTeam> = z.lazy(()=>z.object({ title: z.string(), members: z.array(z.string()), layout_id:z.string().optional(), children:z.array(organizationTeamSchema).optional() }));
const organizationDiagramSchema = z.object({source:z.string(),sha256:z.string(),width:z.number().positive(),height:z.number().positive(),focus_id:z.string(),
  nodes:z.array(z.object({id:z.string(),title:z.string(),members:z.array(z.string()),x:z.number(),y:z.number(),width:z.number().positive(),height:z.number().positive()})),
  edges:z.array(z.object({id:z.string(),source:z.string().nullable(),target:z.string().nullable(),points:z.array(z.tuple([z.number(),z.number()])),dashed:z.boolean(),arrow:z.boolean()}))});
export const organizationSchema = z.object({
  site: z.enum(["mendoza", "salta"]), site_label: z.string(),
  sites: z.array(z.object({value:z.enum(["mendoza", "salta"]),label:z.string()})),
  updated_at: z.string(), version: z.string(), can_edit: z.boolean(), editor_ready: z.boolean(),
  leadership: z.array(organizationPersonSchema),
  areas: z.array(z.object({ name: z.string(), color: z.string(), icon: z.string(), layout_id:z.string().optional(), manager: organizationPersonSchema, teams: z.array(organizationTeamSchema), reports_to:z.enum(['direccion','operaciones']).optional(), reporting_style:z.enum(['jerarquica','funcional']).optional(), operations_link:z.array(z.number().int().nonnegative()).optional() })),
  reference:z.object({filename:z.string(),sha256:z.string(),matches_current:z.boolean(),pages:z.array(z.object({title:z.string(),url:z.string(),width:z.number(),height:z.number()}))}).optional(),
  diagram:organizationDiagramSchema.optional(),
  reference_diagram:organizationDiagramSchema.optional(),
  layout_diagram:organizationDiagramSchema.optional(),
  layout_bindings:z.record(z.string(),z.array(z.string())).optional(),
  layout_overrides:z.record(z.string(),z.object({x:z.number(),y:z.number(),width:z.number(),height:z.number()})).optional(),
  total_people: z.number(),
});
export type Organization = z.infer<typeof organizationSchema>;
export type OrganizationSite = Organization["site"];
const notificationSchema=z.object({id:z.number(),title:z.string(),message:z.string(),kind:z.string(),read:z.boolean(),created_at:z.string(),target_url:z.string().nullable().optional(),target_label:z.string().nullable().optional(),hidden_in_bell:z.boolean().optional()});export type NotificationItem=z.infer<typeof notificationSchema>;const checklistSchema=z.object({id:z.number(),description:z.string(),completed:z.boolean(),created_at:z.string(),completed_at:z.string().nullable()});export type ChecklistItem=z.infer<typeof checklistSchema>;const calendarEventSchema=z.object({date:z.string(),title:z.string(),kind:z.string(),url:z.string().optional()});const dashboardActivitySchema=z.object({id:z.number(),name:z.string(),detail:z.string(),status:z.string().nullable()});const dashboardSchema=z.object({recent_licenses:z.array(dashboardActivitySchema).default([]),recent_overtime:z.array(dashboardActivitySchema).default([]),recent_documents:z.array(dashboardActivitySchema).default([]),missing_birth_dates:z.number().default(0),review_birth_dates:z.number().default(0),missing_start_dates:z.number().default(0),work_anniversaries:z.array(z.object({employee_id:z.number(),employee_name:z.string(),date:z.string(),days:z.number(),years:z.number()})).default([]),name:z.string(),management:z.boolean(),birthday_today:z.boolean(),counts:z.object({active_employees:z.number().nullable(),pending_vacations:z.number().default(0),pending_licenses:z.number(),pending_overtime:z.number(),received_documents:z.number(),pending_receipts:z.number()}),birthdays:z.array(z.object({employee_name:z.string(),date:z.string(),days:z.number(),age:z.number().nullable()})),upcoming_events:z.array(calendarEventSchema),calendar_events:z.array(calendarEventSchema),year:z.number(),month:z.number()});export type DashboardOverview=z.infer<typeof dashboardSchema>;
const importantDateSchema = z.object({ id: z.number(), date: z.string(), description: z.string().nullable() });
export type ImportantDate = z.infer<typeof importantDateSchema>;

let csrfToken = "";

export async function request(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  if (init?.method && init.method !== "GET") {
    if (!csrfToken) {
      const csrfResponse = await fetch("/api/v1/auth/csrf", { credentials: "include" });
      if (csrfResponse.ok) csrfToken = z.object({ csrf_token: z.string() }).parse(await csrfResponse.json()).csrf_token;
    }
    if (csrfToken) headers.set("X-CSRF-Token", csrfToken);
  }
  const response = await fetch(path, { ...init, headers, credentials: "include" });
  if (response.status === 403) {
    const payload: unknown = await response.clone().json().catch(() => null);
    if (z.object({ detail: z.literal("external_employee") }).safeParse(payload).success) {
      throw new Error("El personal de consultoras externas no tiene acceso a este portal. Contactá a Recursos Humanos.");
    }
    if (z.object({ detail: z.literal("employee_inactive") }).safeParse(payload).success) {
      const message = z.object({message:z.string()}).safeParse(payload);
      const error = new EmployeeInactiveError(message.success ? message.data.message : undefined);
      window.dispatchEvent(new CustomEvent(employeeInactiveEvent,{detail:error.message}));
      throw error;
    }
  }
  return response;
}

export async function getHealth(): Promise<Health> {
  const response = await request("/api/v1/health");
  if (!response.ok) throw new Error("No fue posible consultar el backend");
  return healthSchema.parse(await response.json());
}

export async function login(username: string, password: string): Promise<SessionUser> {
  const response = await request("/api/v1/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
  if (!response.ok) throw new Error("Usuario o contraseña incorrectos");
  const parsed = loginSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("El servidor devolvió una sesión inválida. Actualizá la página e intentá nuevamente.");
  const result = parsed.data;
  csrfToken = result.csrf_token;
  return result.user;
}

export async function getCurrentUser(): Promise<SessionUser> {
  const response = await request("/api/v1/auth/me");
  if (!response.ok) throw new Error("authentication_required");
  return userSchema.parse(await response.json());
}

export async function logout(): Promise<void> {
  const response = await request("/api/v1/auth/logout", { method: "POST" });
  if (!response.ok) throw new Error("No fue posible cerrar la sesión");
  csrfToken = "";
}

export async function getImportantDates(): Promise<ImportantDate[]> {
  const response = await request("/api/v1/important-dates");
  if (!response.ok) throw new Error("No fue posible cargar las fechas importantes");
  return z.array(importantDateSchema).parse(await response.json());
}

export async function createImportantDate(date: string, description: string): Promise<ImportantDate> {
  const response = await request("/api/v1/important-dates", { method: "POST", body: JSON.stringify({ date, description }) });
  if (!response.ok) throw new Error(response.status === 409 ? "Ya existe una fecha registrada para ese día" : "No fue posible guardar la fecha");
  return importantDateSchema.parse(await response.json());
}

export async function deleteImportantDate(id: number): Promise<void> {
  const response = await request(`/api/v1/important-dates/${String(id)}`, { method: "DELETE" });
  if (!response.ok) throw new Error("No fue posible eliminar la fecha");
}

export type RosterFilters = {companies:string[];plazas:string[]};
export function employeeRosterParams(query = '', state = '', filters?:RosterFilters) {
  const params = new URLSearchParams({q:query});
  if (state) params.set("state",state);
  if (filters) {
    params.set('filter_context','roster');
    if(filters.companies.length) filters.companies.forEach(value=>{params.append('companies',value);});
    else params.set('company','');
    if(filters.plazas.length) filters.plazas.forEach(value=>{params.append('plazas',value);});
    else params.set('plazas','');
  }
  return params;
}
export async function listEmployees(query = "", page = 1, state = "", filters?:RosterFilters): Promise<EmployeePage> {
  const params = employeeRosterParams(query,state,filters);
  params.set('page',String(page));
  params.set('page_size','25');
  const response = await request("/api/v1/employees?" + params.toString());
  if (!response.ok) throw new Error(response.status === 403 ? "No tenés permiso para consultar empleados" : "No fue posible cargar los empleados");
  return employeePageSchema.parse(await response.json());
}

export async function getEmployee(id: number, company?: string): Promise<EmployeeDetail> {
  // El alta abre la ficha creada sin los filtros de consulta de la pantalla anterior.
  const response = await request(`/api/v1/employees/${String(id)}${company === undefined ? "" : "?" + new URLSearchParams(company === "" ? { company, plaza: "", regions: "", plazas: "" } : { company }).toString()}`);
  if (!response.ok) throw new Error(response.status === 404 ? "Empleado no encontrado" : "No fue posible cargar la ficha");
  return employeeDetailSchema.parse(await response.json());
}

export async function setEmployeeStatus(id: number, estado: 'Activo' | 'Inactivo', fechaEgreso?: string, fechaReingreso?: string): Promise<EmployeeDetail> {
  const response = await request(`/api/v1/employees/${String(id)}/employment-status`, { method: "PATCH", body: JSON.stringify({ estado, ...(estado === 'Inactivo' ? { fecha_egreso: fechaEgreso } : fechaReingreso ? { fecha_reingreso: fechaReingreso } : {}) }) });
  if (!response.ok) {
    const error = z.object({ fecha_egreso: z.array(z.string()).optional(), fecha_reingreso: z.array(z.string()).optional() }).safeParse(await response.json().catch(() => null));
    const message = error.success ? [...(error.data.fecha_egreso ?? []), ...(error.data.fecha_reingreso ?? [])].join(' · ') : '';
    throw new Error(response.status === 403 ? "No tenés permiso para cambiar este estado, o se trata de tu propia cuenta o una cuenta protegida." : message || "No fue posible actualizar el estado del empleado.");
  }
  return employeeDetailSchema.parse(await response.json());
}

export async function getVacationSummary(year: number, employeeId?: number): Promise<VacationSummary> {
  const response = await request("/api/v1/vacations/summary?year=" + year.toString() + (employeeId ? "&employee_id=" + String(employeeId) : ""));
  if (!response.ok) throw new Error("No fue posible consultar el saldo de vacaciones");
  return vacationSummarySchema.parse(await response.json());
}

export type EmployeeInput = {
  nombre_apellido: string; dni: string; legajo?: string | null; cuil?: string | null;
  empresa_id?: number | null; sector_id?: number | null; puesto_id?: number | null;
  supervisor_id?: number | null; jornada_id?: number | null; jornada_horas?: number | null;
  correo?: string | null; telefono?: string | null; domicilio?: string | null;
  provincia?: string | null; codigo_postal?: string | null; licencia_conducir?: string | null;
  genero?: string | null; fecha_nacimiento?: string | null; fecha_ingreso?: string | null; fecha_egreso?: string | null; estado?: string;
};

export async function createEmployee(data: EmployeeInput): Promise<EmployeeDetail> {
  const response = await request("/api/v1/employees", { method: "POST", body: JSON.stringify(data) });
  if (!response.ok) {
    if (response.status === 400) {
      const errors = z.record(z.string(), z.union([z.string(), z.array(z.string())])).safeParse(await response.json());
      if (errors.success) throw new Error(Object.entries(errors.data).map(([field, messages]) => `${field}: ${Array.isArray(messages) ? messages.join(" ") : messages}`).join(" · "));
    }
    throw new Error(response.status === 403 ? "No tenés permiso para dar de alta empleados." : response.status === 409 ? "Revisá que DNI, CUIL y legajo no estén registrados." : "No fue posible guardar el empleado. Intentá nuevamente.");
  }
  return employeeDetailSchema.parse(await response.json());
}

export async function getVacationCalendar(year: number, month: number, scope = "all"): Promise<VacationCalendar> {
  const params = new URLSearchParams({ year: String(year), month: String(month) });
  params.set("scope",scope);
  const response = await request("/api/v1/vacations/calendar?" + params.toString());
  if (!response.ok) throw new Error("No fue posible consultar el calendario de vacaciones");
  return vacationCalendarSchema.parse(await response.json());
}

export async function getVacationPeople() {
  const response = await request("/api/v1/vacations/people");
  if (!response.ok) throw new Error("No fue posible consultar el personal.");
  return z.array(z.object({id:z.number(),name:z.string(),employee_number:z.string().nullable()})).parse(await response.json());
}
export async function downloadVacationsExcel(year: number, employeeId?: number): Promise<void> {
  const params = new URLSearchParams({year: String(year)});
  if (employeeId !== undefined) params.set('employee_id', String(employeeId));
  const response = await request('/api/v1/vacations/export?' + params.toString());
  if (!response.ok) throw new Error(response.status === 403
    ? 'No tenés permiso para descargar las vacaciones en Excel.'
    : response.status === 404 ? 'El empleado no está disponible dentro del filtro actual.'
    : 'No fue posible descargar el Excel de vacaciones. Intentá nuevamente.');
  if (!response.headers.get('content-type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) {
    throw new Error('El servidor no devolvió un Excel válido. Actualizá la página e intentá nuevamente.');
  }
  const href = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = `vacaciones-${String(year)}.xlsx`;
  document.body.append(anchor);
  try { anchor.click(); }
  finally { anchor.remove(); window.setTimeout(() => { URL.revokeObjectURL(href); }, 1000); }
}
export async function getVacationRequests(scope:string, employeeId?:number) {
  const response = await request("/api/v1/vacations/requests?scope="+scope+(employeeId?"&employee_id="+String(employeeId):""));
  if (!response.ok) throw new Error("No fue posible consultar las solicitudes.");
  return z.array(leaveSchema).parse(await response.json());
}
function vacationErrors(value: unknown, depth = 0): string[] {
  if (depth > 5) return [];
  if (typeof value === 'string') return value.trim() ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(item => vacationErrors(item, depth + 1));
  if (!value || typeof value !== 'object') return [];
  const labels: Record<string, string> = {date_from: 'Desde', date_to: 'Hasta', reason: 'Motivo', attachment: 'Adjunto', detail: '', non_field_errors: ''};
  return Object.entries(value).flatMap(([key, item]) => vacationErrors(item, depth + 1).map(message => {
    const label = labels[key] ?? key;
    return label ? `${label}: ${message}` : message;
  }));
}

async function vacationResult(response:Response) {
  if (!response.ok) {
    const body:unknown=await response.json().catch(()=>null);
    if (response.status === 401) throw new Error('Tu sesión no es válida. Volvé a iniciar sesión antes de enviar la solicitud.');
    const messages = vacationErrors(body);
    throw new Error(messages.length ? messages.join(' · ') : `No fue posible guardar las vacaciones (HTTP ${String(response.status)}). Si el problema continúa, informá este código a Sistemas.`);
  }
  return leaveSchema.parse(await response.json());
}
export async function requestVacation(dateFrom:string,dateTo:string,reason:string,attachment?:File) {
  const body=new FormData();body.set("date_from",dateFrom);body.set("date_to",dateTo);body.set("reason",reason);
  if(attachment)body.set("attachment",attachment);
  return vacationResult(await request("/api/v1/vacations/requests",{method:"POST",body}));
}
export async function resolveVacation(id:number,decision:"Aprobada"|"Rechazada",observation:string) {
  return vacationResult(await request(`/api/v1/vacations/requests/${String(id)}/hr-resolution`,{method:"POST",body:JSON.stringify({decision,observation})}));
}

export async function getAbsencePage(query = "", year = Number(new Date().toLocaleDateString('sv-SE', {timeZone:'America/Argentina/Buenos_Aires'}).slice(0,4)), page = 1): Promise<AbsencePage> {
  const params = new URLSearchParams({ q: query, date_from: `${String(year)}-01-01`, date_to: `${String(year)}-12-31`, page: String(page) });
  const response = await request("/api/v1/absence?" + params.toString());
  if (!response.ok) throw new Error(response.status === 403 ? "No tenés permiso para consultar ausentismo" : "No fue posible cargar ausentismo");
  return absencePageSchema.parse(await response.json());
}

export async function getAbsenceTypes() {
  const response = await request('/api/v1/absence/types');
  if(!response.ok) throw new Error('No fue posible cargar los tipos de ausentismo.');
  return z.array(z.object({code:z.number(),category:z.string(),description:z.string()})).parse(await response.json());
}

export async function getAbsenceEmployees() {
  const response = await request('/api/v1/absence/employees');
  if(!response.ok) throw new Error('No fue posible cargar los empleados habilitados.');
  return z.array(z.object({id:z.number(),display_name:z.string(),employee_number:z.string().nullable(),state:z.string().nullable()})).parse(await response.json());
}

export async function createAbsence(input:{employee_id:number;type_code:number;date_from:string;days:number;reference:string}) {
  const response = await request('/api/v1/absence',{method:'POST',body:JSON.stringify(input)});
  if(!response.ok) {
    const body:unknown=await response.json().catch(()=>null);
    const messages=vacationErrors(body);
    throw new Error(messages.length?messages.join(' · '):'No fue posible guardar el ausentismo. Intentá nuevamente.');
  }
  return absenceViewSchema.parse(await response.json());
}

export async function getAbsenceIndicators(year: number, month: number, plant = ""): Promise<AbsenceIndicators> {
  const params = new URLSearchParams({ year: String(year), month: String(month), plant });
  const response = await request("/api/v1/indicators/absence?" + params.toString());
  if (!response.ok) throw new Error(response.status === 403 ? "No tenés permiso para consultar indicadores" : "No fue posible cargar indicadores");
  return absenceIndicatorsSchema.parse(await response.json());
}

export async function getNews(management=false): Promise<NewsItem[]> {
  const response = await request("/api/v1/news"+(management?'?manage=1':''));
  if (!response.ok) throw new Error("No fue posible cargar las noticias");
  return z.array(newsSchema).parse(await response.json());
}
export async function getFeaturedNews(): Promise<NewsItem[]> { const response=await request("/api/v1/news/featured");if(!response.ok)throw new Error("No fue posible cargar las novedades");return z.array(newsSchema).parse(await response.json()); }

export type NewsInput = { design?: NewsDesign; title: string; content: string; visibleToAll: boolean; isImportantDate: boolean; importantDate: string; requiresAcknowledgement?: boolean; image?: File; audienceMode?:'todos'|'seleccion';includedEmployeeIds?:number[];excludedEmployeeIds?:number[];publishFrom?:string|null;publishUntil?:string|null };
const newsRecipientSchema=z.object({id:z.number(),name:z.string(),employee_number:z.string().nullable(),company:z.string().nullable(),plaza:z.string().nullable(),has_access:z.boolean()});
export type NewsRecipient=z.infer<typeof newsRecipientSchema>;
export async function getNewsRecipients(){const response=await request('/api/v1/news/recipients');if(!response.ok)throw new Error('No fue posible cargar los destinatarios.');return z.array(newsRecipientSchema).parse(await response.json());}

export async function saveNews(input: NewsInput, id?: number): Promise<NewsItem> {
  const data = new FormData();
  data.set("title", input.title); data.set("content", input.content);
  data.set("requires_acknowledgement", String(input.requiresAcknowledgement ?? false));
  data.set("visible_to_all", String(input.visibleToAll)); data.set("is_important_date", String(input.isImportantDate));
  if (input.isImportantDate && input.importantDate) data.set("important_date", input.importantDate);
  if (input.image) data.set("image", input.image);
  if (input.design) data.set('design', JSON.stringify(input.design));
  if(input.audienceMode){
    data.set('audience_mode',input.audienceMode);
    data.set('included_employee_ids',JSON.stringify(input.includedEmployeeIds??[]));
    data.set('excluded_employee_ids',JSON.stringify(input.excludedEmployeeIds??[]));
    data.set('publish_from',input.publishFrom??'');
    data.set('publish_until',input.publishUntil??'');
  }
  const path = id ? "/api/v1/news/" + id.toString() : "/api/v1/news";
  const response = await request(path, { method: id ? "PUT" : "POST", body: data });
  if (!response.ok) {const error:unknown=await response.json().catch(()=>null);const messages=(value:unknown):string[]=>typeof value==='string'?[value]:Array.isArray(value)?value.flatMap(messages):value&&typeof value==='object'?Object.values(value).flatMap(messages):[];throw new Error(messages(error).join(' ')||'No fue posible guardar la noticia');}
  return newsSchema.parse(await response.json());
}

export async function deleteNews(id: number): Promise<void> {
  const response = await request("/api/v1/news/" + id.toString(), { method: "DELETE" });
  if (!response.ok) throw new Error("No fue posible eliminar la noticia");
}

export async function getActiveSanctions(): Promise<Sanction[]> {
  const response = await request("/api/v1/sanctions/active");
  if (!response.ok) throw new Error("No fue posible cargar las sanciones vigentes");
  return z.array(sanctionSchema).parse(await response.json());
}

export async function getSanctions() {
  const response = await request("/api/v1/sanctions");
  if (!response.ok) throw new Error("No fue posible cargar las sanciones");
  return sanctionSummarySchema.parse(await response.json());
}

export async function getSanctionEmployees(): Promise<SanctionEmployee[]> {
  const response = await request("/api/v1/sanctions/employees");
  if (!response.ok) throw new Error("No fue posible cargar los empleados");
  return z.array(sanctionEmployeeSchema).parse(await response.json());
}

export type SanctionInput = { employeeId: number; kind: string; date: string; dateFrom: string; dateTo: string; days: string; reason: string; description: string; observations: string; state: string; attachment?: File };

export async function saveSanction(input: SanctionInput, id?: number): Promise<Sanction> {
  const data = new FormData();
  data.set("employee_id", String(input.employeeId)); data.set("kind", input.kind); data.set("sanction_date", input.date);
  if (input.kind === "Suspensión") { data.set("date_from", input.dateFrom); data.set("date_to", input.dateTo); data.set("days", input.days); }
  data.set("reason", input.reason); data.set("description", input.description); data.set("observations", input.observations); data.set("state", input.state);
  if (input.attachment) data.set("attachment", input.attachment);
  const response = await request(id ? "/api/v1/sanctions/" + id.toString() : "/api/v1/sanctions", { method: id ? "PUT" : "POST", body: data });
  if (!response.ok) throw new Error("No fue posible guardar la medida disciplinaria");
  return sanctionSchema.parse(await response.json());
}

export async function getOvertime() {
  const response = await request("/api/v1/overtime");
  if (!response.ok) throw new Error("No fue posible cargar las horas extra");
  return overtimeSummarySchema.parse(await response.json());
}

export async function createOvertime(date: string, hours: number, reason: string): Promise<Overtime> {
  const response = await request("/api/v1/overtime", { method: "POST", body: JSON.stringify({ date, hours, reason: reason || null }) });
  if (!response.ok) throw new Error(response.status === 409 ? "Ya enviaste horas extra para esa fecha" : "No fue posible enviar las horas extra");
  return overtimeSchema.parse(await response.json());
}

export async function decideOvertime(id: number, decision: "approve" | "reject", observation = "", stage: "supervisor"|"hr" = "hr"): Promise<Overtime> {
  const init: RequestInit = decision === "reject" ? { method: "POST", body: JSON.stringify({ observation: observation || null }) } : { method: "POST" };
  const response = await request("/api/v1/overtime/" + id.toString() + "/" + (stage==="supervisor"?"supervisor-":"") + decision, init);
  if (!response.ok) throw new Error("No fue posible resolver la solicitud");
  return overtimeSchema.parse(await response.json());
}

export async function importOvertime(file: File) {
  const data = new FormData(); data.set("report", file);
  const response = await request("/api/v1/overtime/import", { method: "POST", body: data });
  if (!response.ok) throw new Error("El reporte no tiene el formato esperado");
  return z.object({ created: z.number(), skipped: z.number(), errors: z.array(z.string()), download_url:z.string().optional(),
    issues: z.array(z.object({ employee_name: z.string(), reason: z.string(), count: z.number(), rows: z.array(z.number()) })).default([]),
  }).parse(await response.json());
}

export async function downloadOvertimeSheets(url: string) {
  const target=new URL(url,window.location.origin);
  if(!url.startsWith('/')||target.origin!==window.location.origin||target.pathname!=='/api/v1/overtime/export')throw new Error('Descarga de planillas inválida.');
  const response=await request(url);
  if(!response.ok){
    const body:unknown=await response.json().catch(()=>null);
    const detail=Array.isArray(body)&&body.every(value=>typeof value==='string')?body.join(' '):body&&typeof body==='object'&&'detail' in body?body.detail:null;
    throw new Error(typeof detail==='string'?detail:'No fue posible generar las planillas. Revisá el período, las plantillas y las tarifas.');
  }
  const objectUrl=URL.createObjectURL(await response.blob());
  const anchor=document.createElement('a');
  anchor.href=objectUrl;anchor.download='Planillas_horas_extra.zip';document.body.append(anchor);anchor.click();anchor.remove();
  window.setTimeout(()=>{URL.revokeObjectURL(objectUrl);},1000);
}

export async function deleteOvertime(ids: number[]): Promise<void> {
  const response = await request("/api/v1/overtime/delete", { method: "POST", body: JSON.stringify({ ids }) });
  if (!response.ok) throw new Error("No fue posible eliminar los registros");
}

export async function clearOvertime(confirmation: string): Promise<void> {
  const response = await request("/api/v1/overtime/clear", { method: "POST", body: JSON.stringify({ confirmation }) });
  if (!response.ok) throw new Error("No fue posible vaciar los registros");
}

export async function getDocumentTypes(): Promise<DocumentType[]> {
  const response = await request("/api/v1/documents/types");
  if (!response.ok) throw new Error("No fue posible cargar los tipos de documento");
  return z.array(documentTypeSchema).parse(await response.json());
}

export async function getDocuments(employeeId?: number, privateOnly = false, documentId?:number, state = "Activo"): Promise<HrDocument[]> {
  const params = new URLSearchParams();
  if (employeeId) params.set("employee_id", String(employeeId));
  if (privateOnly) params.set("private_only", "true");
  if(documentId)params.set("document_id",String(documentId));
  params.set("state",state);
  const response = await request("/api/v1/documents?" + params.toString());
  if (!response.ok) throw new Error("No fue posible cargar los documentos");
  return z.array(documentSchema).parse(await response.json());
}

export async function getDocumentFolders(): Promise<DocumentFolder[]> {
  const response = await request("/api/v1/documents/folders");
  if (!response.ok) throw new Error("No fue posible cargar las carpetas por empleado");
  return z.array(documentFolderSchema).parse(await response.json());
}

export type DocumentInput = { typeId: number; name: string; employeeId?: number; visibleToEmployee: boolean; observations: string; attachment: File };
export async function uploadDocument(input: DocumentInput): Promise<HrDocument> {
  const data = new FormData(); data.set("type_id", String(input.typeId)); data.set("name", input.name); data.set("visible_to_employee", String(input.visibleToEmployee)); data.set("observations", input.observations); data.set("attachment", input.attachment);
  if (input.employeeId) data.set("employee_id", String(input.employeeId));
  const response = await request("/api/v1/documents", { method: "POST", body: data });
  if (!response.ok) throw new Error("No fue posible enviar el documento");
  return documentSchema.parse(await response.json());
}

export type DocumentUpdateInput = Omit<DocumentInput, "attachment"> & { attachment?: File };
export async function updateDocument(id: number, input: DocumentUpdateInput): Promise<HrDocument> {
  const data = new FormData(); data.set("type_id", String(input.typeId)); data.set("name", input.name); data.set("visible_to_employee", String(input.visibleToEmployee)); data.set("observations", input.observations);
  if (input.employeeId) data.set("employee_id", String(input.employeeId));
  if (input.attachment) data.set("attachment", input.attachment);
  const response = await request(`/api/v1/documents/items/${String(id)}`, { method: "PUT", body: data });
  if (!response.ok) throw new Error("No fue posible actualizar el documento");
  return documentSchema.parse(await response.json());
}

export async function setDocumentState(id: number, state: "Activo" | "Archivado"): Promise<HrDocument> {
  const response = await request("/api/v1/documents/items/" + id.toString() + "/state?state=" + state, { method: "PATCH" });
  if (!response.ok) throw new Error("No fue posible cambiar el estado");
  return documentSchema.parse(await response.json());
}

export async function getReceipts() {
  const response = await request("/api/v1/documents/receipts/list");
  if (!response.ok) throw new Error("No fue posible cargar los recibos");
  return receiptSummarySchema.parse(await response.json());
}

export async function getDocumentEmployees(): Promise<SanctionEmployee[]> {
  const response = await request("/api/v1/documents/employees");
  if (!response.ok) throw new Error("No fue posible consultar destinatarios.");
  return z.array(sanctionEmployeeSchema).parse(await response.json());
}

export type ReceiptInput = { employeeId: number; period: string; deadline: string; observations: string; attachment: File };
export async function publishReceipt(input: ReceiptInput): Promise<PayrollReceipt> {
  const data = new FormData(); data.set("employee_id", String(input.employeeId)); data.set("period", input.period); data.set("observations", input.observations); data.set("attachment", input.attachment); if (input.deadline) data.set("deadline", input.deadline);
  const response = await request("/api/v1/documents/receipts", { method: "POST", body: data });
  if (!response.ok) throw new Error(response.status === 409 ? "Ya existe un recibo para ese empleado y período" : "No fue posible publicar el recibo");
  return receiptSchema.parse(await response.json());
}

export async function respondReceipt(id: number, responseValue: "Conforme" | "Disconforme", observation: string): Promise<PayrollReceipt> {
  const response = await request("/api/v1/documents/receipts/" + id.toString() + "/respond", { method: "POST", body: JSON.stringify({ response: responseValue, observation: observation || null }) });
  if (!response.ok) throw new Error("No fue posible registrar la respuesta");
  return receiptSchema.parse(await response.json());
}

export async function getProfile(): Promise<UserProfile> {
  const response = await request("/api/v1/profile"); if (!response.ok) throw new Error("No fue posible cargar el perfil"); return profileSchema.parse(await response.json());
}

export async function getProfileCatalogs(): Promise<ProfileCatalogs> {
  const response = await request("/api/v1/profile/catalogs"); if (!response.ok) throw new Error("No fue posible cargar las opciones"); return profileCatalogsSchema.parse(await response.json());
}

export async function updateProfile(profile: UserProfile, baseline?: UserProfile): Promise<UserProfile> {
  const protectedColumns = new Set(["id", "id_empleado", "usuario_trilay", "creado_en", "actualizado_en", "supervisor"]);
  const employee_data = Object.fromEntries(Object.entries(profile.employee_data).filter(([key]) => !protectedColumns.has(key)));
const body = { employee_data, display_name: profile.display_name, email: profile.email, phone: profile.phone, birth_date: profile.birth_date, gender: profile.gender, address: profile.address, province: profile.province, postal_code: profile.postal_code, driver_license: profile.driver_license, document_number: profile.document_number, cuil: profile.cuil, employee_number: profile.employee_number, company_id: profile.company_id, sector_id: profile.sector_id, position_id: profile.position_id, schedule_id: profile.schedule_id, workday_hours: profile.workday_hours, start_date: profile.start_date, employee_state: profile.employee_state };
  const changed: Record<string, unknown> = {display_name: profile.display_name};
  if (baseline) {
    for (const [key, value] of Object.entries(body)) {
      if (key === 'employee_data') {
        const extra = Object.fromEntries(Object.entries(employee_data).filter(([column, item]) => item !== baseline.employee_data[column]));
        if (Object.keys(extra).length) changed.employee_data = extra;
      } else if (value !== baseline[key as keyof UserProfile]) changed[key] = value;
    }
  }
  const response = await request("/api/v1/profile", { method: "PUT", body: JSON.stringify(baseline ? changed : body) });
  if (!response.ok) {
    const error = z.object({detail: z.string()}).safeParse(await response.json().catch(() => null));
    throw new Error(error.success ? error.data.detail : response.status === 409 ? "Hay un correo, DNI, CUIL o legajo ya utilizado" : "No fue posible guardar el perfil");
  }
  return profileSchema.parse(await response.json());
}

export async function requestProfileCorrection(data: {field: string; value: string | number | null; reason: string}): Promise<{id: number; status: string}> {
  const response = await request('/api/v1/profile/change-request', {method: 'POST', body: JSON.stringify(data)});
  const body: unknown = await response.json();
  if (!response.ok) {
    const messages = (value: unknown): string[] => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(messages) : value && typeof value === 'object' ? Object.values(value).flatMap(messages) : [];
    throw new Error(messages(body).join(' ') || 'No fue posible solicitar el cambio.');
  }
  return z.object({id: z.number(), status: z.string()}).parse(body);
}

export async function uploadProfilePhoto(photo: File): Promise<UserProfile> { const data = new FormData(); data.set("photo", photo); const response = await request("/api/v1/profile/photo", { method: "POST", body: data }); if (!response.ok) throw new Error("No fue posible guardar la foto"); return profileSchema.parse(await response.json()); }
export async function deleteProfilePhoto(): Promise<void> { const response = await request("/api/v1/profile/photo", { method: "DELETE" }); if (!response.ok) throw new Error("No fue posible eliminar la foto"); }
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const response = await request("/api/v1/auth/password", { method: "POST", body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }) });
  if (!response.ok) {
    const error = z.object({ detail: z.string() }).safeParse(await response.json());
    if (error.success && error.data.detail === "current_password_invalid") throw new Error("La contraseña actual no es correcta.");
    if (error.success && error.data.detail === "password_must_change") throw new Error("La nueva contraseña debe ser diferente de la actual.");
    throw new Error("No se pudo cambiar la contraseña. Usá entre 8 y 128 caracteres.");
  }
}

export async function getAdminSummary() { const response = await request("/api/v1/administration/summary"); if (!response.ok) throw new Error("Acceso administrativo requerido"); return adminSummarySchema.parse(await response.json()); }
export async function getAdminUsers() { const response = await request("/api/v1/administration/users"); if (!response.ok) throw new Error("No fue posible cargar usuarios"); return z.array(adminUserSchema).parse(await response.json()); }
export async function getAdminEmployees() { const response = await request("/api/v1/administration/employees"); if (!response.ok) throw new Error("No fue posible cargar empleados"); return z.array(sanctionEmployeeSchema).parse(await response.json()); }
export async function getAdminRoles() { const response = await request("/api/v1/administration/roles"); if (!response.ok) throw new Error("No fue posible cargar roles"); return z.array(adminRoleSchema).parse(await response.json()); }
export type AdminUserInput = { username: string; display_name: string; email: string | null; employee_id: number | null; role_id: number; active: boolean; password?: string | null };
export async function saveAdminUser(input: AdminUserInput, id?: number) { const response = await request(id ? `/api/v1/administration/users/${String(id)}` : "/api/v1/administration/users", { method: id ? "PUT" : "POST", body: JSON.stringify(input) }); if (!response.ok) throw new Error(response.status === 403 ? "La cuenta está protegida" : response.status === 409 ? "El usuario ya existe" : "No fue posible guardar la cuenta"); return adminUserSchema.parse(await response.json()); }
export async function resetAdminPassword(id: number, password: string) {
  const response = await request(`/api/v1/administration/users/${String(id)}/password`, { method: "POST", body: JSON.stringify({ password }) });
  if (!response.ok) {
    const messages: Record<number, string> = {
      400: "La contraseña no cumple la política de seguridad. Revisá la longitud mínima indicada.",
      401: "Tu sesión venció. Volvé a iniciar sesión como administrador.",
      403: "No tenés autorización para restablecer esta cuenta. Tu propia contraseña se cambia en Mi perfil; las cuentas de administración y consultoras mantienen sus restricciones.",
      404: "La cuenta ya no está disponible. Actualizá la lista de usuarios.",
      429: "Demasiados intentos. Esperá unos minutos antes de volver a intentar.",
    };
    throw new Error(messages[response.status] ?? "No fue posible restablecer la contraseña. Intentá nuevamente; si persiste, revisá la incidencia en Administración.");
  }
}
export async function getUserPermissions(id: number) { const response = await request(`/api/v1/administration/users/${String(id)}/permissions`); if (!response.ok) throw new Error("No fue posible cargar permisos"); return z.array(z.string()).parse(await response.json()); }
export async function saveUserPermissions(id: number, permissions: string[]) { const response = await request(`/api/v1/administration/users/${String(id)}/permissions`, { method: "PUT", body: JSON.stringify({ permissions }) }); if (!response.ok) throw new Error("No fue posible guardar permisos"); }
export async function getAudit() { const response = await request("/api/v1/administration/audit"); if (!response.ok) throw new Error("No fue posible cargar auditoría"); return z.array(auditSchema).parse(await response.json()); }
export async function getActivityReport() { const response = await request("/api/v1/administration/reports/activity"); if (!response.ok) throw new Error("No fue posible cargar el reporte"); return z.array(activityReportSchema).parse(await response.json()); }
export async function getSystemErrors() { const response = await request("/api/v1/administration/errors"); if (!response.ok) throw new Error("No fue posible cargar incidencias"); return z.array(systemErrorSchema).parse(await response.json()); }
export async function reviewSystemError(id: number, reason: string) { const response = await request(`/api/v1/administration/errors/${String(id)}/review`, { method: "POST", body: JSON.stringify({ reason }) }); if (!response.ok) throw new Error("No fue posible marcar la incidencia"); return systemErrorSchema.parse(await response.json()); }
export async function getSecuritySettings() { const response = await request("/api/v1/administration/security"); if (!response.ok) throw new Error("No fue posible cargar seguridad"); return securitySettingsSchema.parse(await response.json()); }
export async function saveSecuritySettings(input: SecuritySettings) { const response = await request("/api/v1/administration/security", { method: "PUT", body: JSON.stringify(input) }); if (!response.ok) throw new Error("No fue posible guardar seguridad"); return securitySettingsSchema.parse(await response.json()); }
export async function getOpenSessions() { const response = await request("/api/v1/administration/sessions"); if (!response.ok) throw new Error("No fue posible cargar sesiones"); return z.array(sessionSchema).parse(await response.json()); }
export async function closeSession(id: string) { const response = await request("/api/v1/administration/sessions/" + id + "/close", { method: "POST" }); if (!response.ok) throw new Error("No fue posible cerrar la sesión"); }
export async function getSystemStatus() { const response = await request("/api/v1/administration/system"); if (!response.ok) throw new Error("No fue posible consultar el sistema"); return systemStatusSchema.parse(await response.json()); }
export async function getLeaveTypes(year?: number, from?: string, to?: string) {
  const params = new URLSearchParams();
  if (year) params.set("year",String(year));
  if (from && to) { params.set("date_from",from); params.set("date_to",to); }
  const response = await request("/api/v1/licenses/types"+(params.size?"?"+params.toString():""));
  if (!response.ok) throw new Error("No fue posible cargar los tipos y saldos de licencia. Intentá nuevamente.");
  return z.array(leaveTypeSchema).parse(await response.json());
}
export async function getLeaves(scope?: "mine" | "team") { const response = await request("/api/v1/licenses"+(scope?"?scope="+scope:"")); if (!response.ok) throw new Error("No fue posible cargar licencias"); return z.array(leaveSchema).parse(await response.json()); }
export type LeaveInput = { typeId: number; dateFrom: string; dateTo: string; days: number; reason: string; attachment?: File };
export async function createLeave(input: LeaveInput) { const data=new FormData();data.set("type_id",String(input.typeId));data.set("date_from",input.dateFrom);data.set("date_to",input.dateTo);data.set("days",String(input.days));data.set("reason",input.reason);if(input.attachment)data.set("attachment",input.attachment);const response=await request("/api/v1/licenses/upload",{method:"POST",body:data});if(!response.ok){const error:unknown=await response.json().catch(()=>null);const detail=error&&typeof error==="object"&&"detail" in error?error.detail:null;throw new Error(typeof detail==="string"?detail:"No fue posible enviar la solicitud. Revisá los datos y el adjunto.");}return leaveSchema.parse(await response.json()); }
export async function resolveLeave(id:number,stage:"supervisor"|"hr",decision:"Aprobada"|"Rechazada",observation:string){const response=await request(`/api/v1/licenses/${String(id)}/${stage}-resolution`,{method:"POST",body:JSON.stringify({decision,observation:observation||null})});if(!response.ok)throw new Error(response.status===409?"La solicitud todavía no está lista para RR. HH.":"No fue posible resolver la solicitud");return leaveSchema.parse(await response.json());}
export async function getOrganization(q="",site?:OrganizationSite){const response=await request("/api/v1/organization?q="+encodeURIComponent(q)+(site?"&site="+site:""));if(!response.ok)throw new Error("No fue posible cargar la estructura");return organizationSchema.parse(await response.json());}
export async function getDashboard(year:number,month:number){const response=await request(`/api/v1/dashboard?year=${String(year)}&month=${String(month)}`);if(!response.ok)throw new Error("No fue posible cargar el panel");return dashboardSchema.parse(await response.json());}
export async function getNotifications(){const response=await request("/api/v1/notifications?view=bell");if(!response.ok)throw new Error("No fue posible cargar notificaciones");return z.array(notificationSchema).parse(await response.json());}
export type NotificationState='all'|'unread'|'read';
const notificationHistorySchema=z.object({items:z.array(notificationSchema),count:z.number(),page:z.number(),page_size:z.number(),unread_count:z.number()});
export type NotificationHistory=z.infer<typeof notificationHistorySchema>;
export async function getNotificationHistory(page=1,state:NotificationState='all'){
  const response=await request(`/api/v1/notifications/history?page=${String(page)}&state=${state}`);
  if(!response.ok)throw new Error('No fue posible cargar el historial de notificaciones');
  return notificationHistorySchema.parse(await response.json());
}
async function changeNotificationVisibility(id:number,action:'dismiss'|'restore'){
  const response=await request(`/api/v1/notifications/${String(id)}/${action}`,{method:'POST'});
  if(!response.ok){
    if(response.status===503)throw new Error('La opción para quitar avisos todavía requiere actualizar el servidor. Tu historial no cambió.');
    throw new Error('No fue posible actualizar el aviso. Intentá nuevamente.');
  }
}
export async function dismissNotification(id:number){await changeNotificationVisibility(id,'dismiss');}
export async function restoreNotification(id:number){await changeNotificationVisibility(id,'restore');}
export async function readNotification(id:number){const response=await request(`/api/v1/notifications/${String(id)}/read`,{method:"POST"});if(!response.ok)throw new Error("No fue posible marcar la notificación");}
export async function readAllNotifications(){const response=await request("/api/v1/notifications/read-all",{method:"POST"});if(!response.ok)throw new Error("No fue posible marcar las notificaciones");}
export async function getChecklist(){const response=await request("/api/v1/checklist");if(!response.ok)throw new Error("No fue posible cargar el checklist");return z.array(checklistSchema).parse(await response.json());}
export async function createChecklistTask(description:string){const response=await request("/api/v1/checklist",{method:"POST",body:JSON.stringify({description})});if(!response.ok)throw new Error("No fue posible agregar la tarea");return checklistSchema.parse(await response.json());}
export async function toggleChecklistTask(id:number){const response=await request(`/api/v1/checklist/${String(id)}/toggle`,{method:"POST"});if(!response.ok)throw new Error("No fue posible actualizar la tarea");return checklistSchema.parse(await response.json());}
export async function deleteChecklistTask(id:number){const response=await request(`/api/v1/checklist/${String(id)}`,{method:"DELETE"});if(!response.ok)throw new Error("No fue posible eliminar la tarea");}

