import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DashboardPage } from "./dashboard-page";

test("muestra las secciones del inicio original", () => {
  const now = new Date();
  const client = new QueryClient();
  client.setQueryData(["dashboard", now.getFullYear(), now.getMonth() + 1], {
    name: "Persona", management: true, birthday_today: false,
    counts: {active_employees: 1, pending_licenses: 0, pending_overtime: 0, received_documents: 0, pending_receipts: 0},
    birthdays: [], work_anniversaries: [], upcoming_events: [], calendar_events: [], recent_licenses: [], recent_overtime: [], recent_documents: [], missing_birth_dates: 0, review_birth_dates: 0, missing_start_dates: 0,
  });
  render(<MemoryRouter><QueryClientProvider client={client}><DashboardPage /></QueryClientProvider></MemoryRouter>);
  expect(screen.getByRole("heading", { name: "Novedades" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /Buen día,/ })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Licencias pendientes/ })).toHaveAttribute("href", "/licencias");
  expect(screen.getByRole("heading", { name: "Mi checklist" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Accesos rápidos" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Documentos recibidos" })).toBeInTheDocument();
  expect(document.querySelector(".dashboard-welcome a")).toBeNull();
});

