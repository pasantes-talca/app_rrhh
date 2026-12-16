import { expect, test } from "vitest";
import { editableChart } from "./organization";
import type { Organization } from "./rrhh";

test("la conversión conserva iconos y excluye renglones vacíos, sin mutar el borrador", () => {
  const value: Organization = {
    site:"mendoza",site_label:"Mendoza",sites:[{value:"mendoza",label:"Mendoza"},{value:"salta",label:"Salta"}],
    version: "a", updated_at: "2026-10-08", can_edit: true, editor_ready: true, total_people: 3,
    leadership: [{ title: "Dirección", name: "Uno" }, { title: "Operaciones", name: "Dos" }],
    areas: [{ name: "Prueba", color: "gold", icon: "bi-cash-coin", manager: { title: "Cargo", name: "Tres" },
      reports_to:'direccion',reporting_style:'funcional',operations_link:[0],
      teams: [{ title: "Equipo", members: [" Cuatro ", "", "  "] }] }],
  };
  const clean = editableChart(value);
  expect(clean.areas[0]?.icono).toBe("bi-cash-coin");
  expect(clean.areas[0]?.equipos[0]).toEqual(["Equipo", ["Cuatro"]]);
  expect(value.areas[0]?.teams[0]?.members).toEqual([" Cuatro ", "", "  "]);
  expect(clean.areas[0]?.reporta_a).toBe('direccion');
  expect(clean.areas[0]?.tipo_relacion).toBe('funcional');
  expect(clean.areas[0]?.vinculo_operaciones).toEqual([0]);
});
