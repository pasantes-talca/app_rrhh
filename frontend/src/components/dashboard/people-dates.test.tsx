import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test } from "vitest";
import type { DashboardOverview } from "../../api/rrhh";
import { PeopleDatesPanels } from "./people-dates";

afterEach(cleanup);
const data: DashboardOverview = {
  name: "Sintética", management: true, birthday_today: false, year: 2026, month: 12,
  counts: { active_employees: 1, pending_vacations: 0, pending_licenses: 0, pending_overtime: 0, received_documents: 0, pending_receipts: 0 },
  birthdays: [{ employee_name: "Persona sintética", date: "2026-12-04", days: 2, age: 38 }],
  work_anniversaries: [{ employee_id: 1, employee_name: "Persona sintética", date: "2026-12-10", days: 8, years: 8 }],
  missing_birth_dates: 2, review_birth_dates: 3, missing_start_dates: 1,
  recent_documents: [], recent_licenses: [], recent_overtime: [], upcoming_events: [], calendar_events: [],
};

test.each([true, false])("los encabezados no muestran subtítulos de fecha, gestión: %s", management => {
  const { container } = render(<MemoryRouter><PeopleDatesPanels data={{ ...data, management }}/></MemoryRouter>);
  expect(screen.getByRole("heading", { name: "Próximos cumpleaños personales" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Próximos aniversarios laborales" })).toBeInTheDocument();
  expect(screen.queryByText(/Según la fecha/)).not.toBeInTheDocument();
  expect(container.querySelectorAll(".panel-count")).toHaveLength(2);
});

test("muestra edad personal y antigüedad laboral sin mezclarlas", () => {
  render(<MemoryRouter><PeopleDatesPanels data={data}/></MemoryRouter>);
  const birthdays = screen.getByRole("region", { name: "Cumpleaños personales" });
  const anniversaries = screen.getByRole("region", { name: "Aniversarios laborales" });
  expect(within(birthdays).getByText(/Cumple 38 años$/)).toBeInTheDocument();
  expect(within(birthdays).queryByText(/Cumple 8 años/)).not.toBeInTheDocument();
  expect(within(anniversaries).getByText(/8 años en la empresa/)).toBeInTheDocument();
  expect(within(birthdays).getByText(/3 fechas de nacimiento requieren revisión/)).toBeInTheDocument();
});

test("el empleado no ve contadores de calidad y el singular laboral es correcto", () => {
  render(<MemoryRouter><PeopleDatesPanels data={{ ...data, management: false, birthdays: [], work_anniversaries: data.work_anniversaries.map(item => ({ ...item, years: 1 })) }}/></MemoryRouter>);
  expect(screen.getByText(/1 año en la empresa/)).toBeInTheDocument();
  expect(screen.queryByText(/requieren revisión/)).not.toBeInTheDocument();
  expect(screen.getByText("Sin cumpleaños próximos")).toBeInTheDocument();
});

test("una edad faltante no se inventa y el cumpleaños personal usa singular", () => {
  const { rerender } = render(<MemoryRouter><PeopleDatesPanels data={{ ...data, birthdays: data.birthdays.map(item => ({ ...item, age: null })) }}/></MemoryRouter>);
  expect(screen.getByText(/Edad pendiente de verificar/)).toBeInTheDocument();
  rerender(<MemoryRouter><PeopleDatesPanels data={{ ...data, birthdays: data.birthdays.map(item => ({ ...item, age: 1 })) }}/></MemoryRouter>);
  expect(screen.getByText(/Cumple 1 año$/)).toBeInTheDocument();
});
