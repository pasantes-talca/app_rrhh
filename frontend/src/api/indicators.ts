import { z } from "zod";
import { request } from "./rrhh";

const series = z.object({ labels: z.array(z.string()), values: z.array(z.number()) });
const trend = z.object({ labels: z.array(z.string()), days: z.array(z.number()), rates: z.array(z.number()),
  heatmap: z.array(z.array(z.number())), weekdays: z.array(z.string()) });
const vacations = z.object({ personas: z.number(), dotacion: z.number(), porcentaje: z.number(),
  areas_personas: series, areas_porcentaje: series, desde: z.string(), hasta: z.string(),
  detalle: z.array(z.object({ nombre: z.string(), legajo: z.string(), area: z.string(), planta: z.string(),
    desde: z.string(), hasta: z.string(), dias: z.number() })) });

export async function getIndicatorTrend(year: number, plant: string) {
  const response = await request("/api/v1/indicators/absence/trend?" + new URLSearchParams({ year: String(year), plant }).toString());
  if (!response.ok) throw new Error("No fue posible consultar la tendencia.");
  return trend.parse(await response.json());
}

export async function getVacationIndicators(year: number, month: number, plant: string) {
  const response = await request("/api/v1/indicators/vacations?" + new URLSearchParams({ year: String(year), month: String(month), plant }).toString());
  if (!response.ok) throw new Error("No fue posible consultar los indicadores de vacaciones.");
  return vacations.parse(await response.json());
}
