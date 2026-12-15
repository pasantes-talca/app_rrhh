import { z } from "zod";
import { request } from "./rrhh";

const handbookSchema = z.object({title:z.string(),content:z.string(),sha256:z.string().regex(/^[a-f0-9]{64}$/)});
export type WorkerHandbook = z.infer<typeof handbookSchema>;

export async function getWorkerHandbook() {
  const response = await request("/api/v1/worker-handbook");
  if (!response.ok) throw new Error("No fue posible cargar el manual del trabajador. Intentá nuevamente.");
  return handbookSchema.parse(await response.json());
}
