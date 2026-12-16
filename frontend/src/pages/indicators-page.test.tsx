import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getAbsenceIndicators, getOvertimeIndicators } from "../api/rrhh";
import { getIndicatorTrend, getVacationIndicators } from "../api/indicators";
import { IndicatorsPage } from "./indicators-page";
import { MemoryRouter } from 'react-router-dom';

vi.mock("../api/rrhh", () => ({ getAbsenceIndicators: vi.fn(), getOvertimeIndicators: vi.fn() }));
vi.mock("../api/indicators", () => ({ getIndicatorTrend: vi.fn(), getVacationIndicators: vi.fn() }));
// El layout de gráficos se verifica visualmente; aquí se comprueba el flujo de datos.
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Bar: () => null, CartesianGrid: () => null, Tooltip: () => null, XAxis: () => null, YAxis: () => null,
}));

function show() {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><IndicatorsPage/></QueryClientProvider></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAbsenceIndicators).mockResolvedValue({ date_from: "2026-01-01", date_to: "2026-01-31",
    active_employees: 1, absent_employees: 1, absent_workdays: 5, rate: 25,
    unjustified_days: 0, average_per_absent_employee: 5, variation: null,
    categories: { labels: ["Prueba"], values: [5] }, people: { labels: ["Persona sintética"], values: [5] },
    areas: { labels: ["Área sintética"], values: [25] }, weekdays: { labels: ["Lun"], values: [1] }, detail: [] });
  vi.mocked(getIndicatorTrend).mockResolvedValue({ labels: ["Ene"], days: [5], rates: [25], heatmap: [[1]], weekdays: ["Lun"] });
  vi.mocked(getVacationIndicators).mockResolvedValue({ personas: 1, dotacion: 1, porcentaje: 100,
    areas_personas: { labels: ["Prueba"], values: [1] }, areas_porcentaje: { labels: ["Prueba"], values: [100] },
    desde: "2026-01-01", hasta: "2026-01-31", detalle: [] });
});
afterEach(() => { cleanup(); });

test("presenta los cuatro gráficos y el detalle de ausentismo", async () => {
  show();
  expect(within(screen.getByRole('group',{name:'Vista de indicadores'})).getAllByRole('button').map(button=>button.textContent)).toEqual(['Ausentismo','Horas extra','Vacaciones']);
  expect(screen.queryByRole('link',{name:/indicadores del proyecto/i})).not.toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Ausencias por categoría" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Empleados con más días de ausencia" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Tasa de ausentismo por área (%)" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Ausencias por día de la semana" })).toBeInTheDocument();
  expect(screen.getByText("Registros del período")).toBeInTheDocument();
});

test("consulta tendencia y vacaciones desde sus pestañas", async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Tendencia anual" }));
  expect(await screen.findByRole("heading", { name: "Tasa de ausentismo mensual (%)" })).toBeInTheDocument();
  expect(screen.getByLabelText("Mes")).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Vacaciones" }));
  expect(await screen.findByText("Personas con vacaciones")).toBeInTheDocument();
  expect(getIndicatorTrend).toHaveBeenCalledOnce();
  expect(getVacationIndicators).toHaveBeenCalledOnce();
});

test("transmite planta y período al backend", async () => {
  show();
  fireEvent.change(screen.getByLabelText("Planta"), { target: { value: "Prueba" } });
  fireEvent.change(screen.getByLabelText("Mes"), { target: { value: "0" } });
  await waitFor(() => { expect(getAbsenceIndicators).toHaveBeenLastCalledWith(expect.any(Number), 0, "Prueba"); });
});

test("no oculta un error de permisos bajo gráficos vacíos", async () => {
  vi.mocked(getAbsenceIndicators).mockRejectedValue(new Error("No tenés permiso para consultar indicadores"));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent("No tenés permiso");
});

test("horas extra muestra cantidades regionales sin inventar importes", async () => {
  vi.mocked(getOvertimeIndicators).mockResolvedValue({year:2026,month:12,hours:5,employees:2,records:3,by_region:{cuyo:2,salta:3},by_sector:{Producción:5},amount:null,notice:"Importe pendiente de validar con RRHH."});
  show();
  fireEvent.click(screen.getByRole("button",{name:"Horas extra"}));
  expect(await screen.findByRole("heading",{name:"Horas por región"})).toBeInTheDocument();
  expect(screen.getByRole("heading",{name:"Horas por sector"})).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("Importe pendiente");
  expect(screen.getByLabelText("Planta")).toBeDisabled();
});
