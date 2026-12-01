import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useDebouncedValue } from "./use-debounced-value";

afterEach(() => { vi.useRealTimers(); });

test("agrupa las pulsaciones antes de consultar empleados", () => {
  vi.useFakeTimers();
  const {result,rerender,unmount} = renderHook(({value})=>useDebouncedValue(value),{initialProps:{value:""}});
  rerender({value:"b"});
  act(()=>{vi.advanceTimersByTime(100);});
  rerender({value:"bonora"});
  act(()=>{vi.advanceTimersByTime(249);});
  expect(result.current).toBe("");
  act(()=>{vi.advanceTimersByTime(1);});
  expect(result.current).toBe("bonora");
  unmount();
});
