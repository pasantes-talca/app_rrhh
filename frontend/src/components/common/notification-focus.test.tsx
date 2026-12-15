import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useNotificationFocus } from "./notification-focus";

const scroll=Object.getOwnPropertyDescriptor(HTMLElement.prototype,"scrollIntoView");
beforeEach(()=>{Object.defineProperty(HTMLElement.prototype,"scrollIntoView",{configurable:true,value:vi.fn()});});
afterEach(()=>{if(scroll)Object.defineProperty(HTMLElement.prototype,"scrollIntoView",scroll);else Reflect.deleteProperty(HTMLElement.prototype,"scrollIntoView");});
function Fixture(){const focus=useNotificationFocus([{id:1,name:"Primero"},{id:2,name:"Segundo"}]);return <>{focus.notice}{focus.rows?.map(item=><article key={item.id} data-notification-record={item.id}>{item.name}</article>)}</>;}

test("abre solo el registro indicado y permite volver a todos",()=>{
  render(<MemoryRouter initialEntries={["/?referencia=2"]}><Fixture/></MemoryRouter>);
  expect(screen.getByText("Segundo")).toBeInTheDocument();
  expect(screen.queryByText("Primero")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Ver todos"}));
  expect(screen.getByText("Primero")).toBeInTheDocument();
  expect(screen.getByText("Segundo")).toBeInTheDocument();
});
test("una referencia eliminada no muestra otro registro como reemplazo",()=>{
  render(<MemoryRouter initialEntries={["/?referencia=999"]}><Fixture/></MemoryRouter>);
  expect(screen.getByRole("status")).toHaveTextContent("El registro ya no está disponible");
  expect(screen.queryByText("Primero")).not.toBeInTheDocument();
});
test("no interpreta enlaces ni expresiones como identificadores",()=>{
  render(<MemoryRouter initialEntries={["/?referencia=https://external.invalid"]}><Fixture/></MemoryRouter>);
  expect(screen.getByText("Primero")).toBeInTheDocument();
  expect(screen.getByText("Segundo")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});
