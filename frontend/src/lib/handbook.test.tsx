import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { handbookBlocks } from "./handbook";
import { HandbookContent } from "../components/common/handbook-content";

afterEach(() => { cleanup(); });

test("mantiene títulos, párrafos, acentos, negritas y numeración original", () => {
  const blocks = handbookBlocks('# 1. OBJETIVO\r\n\r\nPárrafo sin corregir.\r\n\r\n## 1.1. Detalle\r\n\r\n- **Jornada:** Texto\r\n- Otra regla\r\n\r\n### 1.1.1. Tipos\r\n\r\n4. Cuarto permiso.\r\n\r\n9. Noveno permiso.\r\n\r\n  ✓ Supervisor');
  const {container} = render(<HandbookContent blocks={blocks}/>);
  expect(screen.getByRole('heading',{level:2,name:'1. OBJETIVO'})).toBeVisible();
  expect(screen.getByRole('heading',{level:3,name:'1.1. Detalle'})).toBeVisible();
  expect(screen.getByRole('heading',{level:4,name:'1.1.1. Tipos'})).toBeVisible();
  expect(container.querySelector('strong')).toHaveTextContent('Jornada:');
  expect(container.querySelectorAll('li')).toHaveLength(4);
  expect(Array.from(container.querySelectorAll('ol')).map(list => list.start)).toEqual([4,9]);
  expect(screen.getByText('✓ Supervisor')).toBeVisible();
});

test("nunca interpreta HTML ni ejecuta instrucciones dentro del documento", () => {
  const {container} = render(<HandbookContent blocks={handbookBlocks('# 1. TEXTO\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>')}/>);
  expect(container.querySelector('script')).toBeNull();
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByText('<script>alert(1)</script>')).toBeVisible();
});
