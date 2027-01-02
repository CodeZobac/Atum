import { useState, useRef } from "react";
import type { Project, Vec } from "./types";
import type { PointerEvent } from "react";
// Use the same camera ray-plane intersection as the part placement tool.
export function DrawPanel({
  p,
  place,
  done,
  cancel,
}: {
  p: Project;
  place: (x: number, y: number) => Vec | undefined;
  done: (line: [Vec, Vec]) => void;
  cancel: () => void;
}) {
  const anchor = useRef<{ x: number; y: number; a: Vec } | null>(null);
  const [path, set] = useState<number[]>();
  function sample(e: PointerEvent<SVGSVGElement>) {
    const a = place(e.clientX, e.clientY);
    if (!a || Math.abs(a[0]) > p.width / 2 || Math.abs(a[1]) > p.height / 2)
      return;
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top, a };
  }
  return (
    <>
      <svg
        className="drawPanel"
        aria-label="Desenhar no painel"
        onPointerDown={(e) => {
          const pt = sample(e);
          if (!pt || !e.isPrimary) return;
          anchor.current = pt;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const pt = sample(e),
            start = anchor.current;
          if (start && pt) set([start.x, start.y, pt.x, pt.y]);
        }}
        onPointerCancel={() => {
          anchor.current = null;
          set(undefined);
        }}
        onPointerUp={(e) => {
          const pt = sample(e),
            start = anchor.current;
          anchor.current = null;
          set(undefined);
          if (pt && start && Math.hypot(pt.x - start.x, pt.y - start.y) > 5)
            done([start.a, pt.a]);
        }}
      >
        {path && (
          <line
            x1={path[0]}
            y1={path[1]}
            x2={path[2]}
            y2={path[3]}
            stroke="#096357"
            strokeWidth="4"
            strokeDasharray="9 4"
          />
        )}
      </svg>
      <button className="cancelDraw" onClick={cancel}>
        Desenha no painel · Cancelar
      </button>
    </>
  );
}
