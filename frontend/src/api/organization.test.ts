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

test('al reordenar o mover ramas mantiene sus identidades y reserva otra para una rama nueva',()=>{
  const oldTeam={title:'Rama existente',members:['Una persona'],layout_id:'stable-team'};
  const oldArea={name:'Área',color:'gold',icon:'bi-people',layout_id:'stable-area',manager:{title:'Responsable',name:'Otra persona'},teams:[oldTeam]};
  const value:Organization={site:'salta',site_label:'Salta',sites:[],version:'a',updated_at:'2026-12-22',can_edit:true,editor_ready:true,total_people:2,
    leadership:[{title:'Dirección',name:'Uno'},{title:'Operaciones',name:'Dos'}],areas:[oldArea]};
  const first=editableChart(value);
  expect(first.layout_ids['area-0']).toBe('stable-area');
  expect(first.layout_ids['area-0-team-0']).toBe('stable-team');
  value.areas.unshift({...oldArea,layout_id:'other-area',teams:[{title:'Rama nueva',members:[]},oldTeam]});
  oldArea.teams=[];
  const moved=editableChart(value);
  expect(moved.layout_ids['area-1']).toBe('stable-area');
  expect(moved.layout_ids['area-0-team-1']).toBe('stable-team');
  expect(moved.layout_ids['area-0-team-0']).toMatch(/^new-/);
  expect(new Set(Object.values(moved.layout_ids)).size).toBe(Object.keys(moved.layout_ids).length);
  expect(value.areas[0]?.teams[0]).not.toHaveProperty('layout_id');
});
