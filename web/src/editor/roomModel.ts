import type { Project, Vec } from "./types";
export type Goal = {
  face: number;
  line?: [Vec, Vec];
  length: number;
  mode: "balanced" | "long" | "colour" | "bright";
  quality: "fast" | "fine";
  move: boolean;
  mirrors: boolean;
  shift: boolean;
  led: boolean;
};
export type Design = {
  goal: Goal;
  lamp: number;
  stability: number;
  error: number;
  span: number;
  power: number;
  start: Vec;
  end: Vec;
};
export const mounting = (p: Project) => p.mount ?? { x: 0, height: 2 };
export function roomBounds(p: Project) {
  const { x, height } = mounting(p);
  return new Float32Array([-3 - x, -height, -0.1, 3 - x, 4 - height, 4]);
}
export function clampMount(p: Project, x: number, height: number) {
  const dx = Math.max(0, 3 - p.width / 2 - (p.frame?.rim ?? 0) - 0.005),
    dy = Math.max(0, 2 - p.height / 2 - (p.frame?.rim ?? 0) - 0.005);
  return {
    x: Math.max(-dx, Math.min(dx, x)),
    height: 2 + Math.max(-dy, Math.min(dy, height - 2)),
  };
}
export const surfaceNames = [
  "Parede esquerda",
  "Parede direita",
  "Chão",
  "Teto",
  "Parede da moldura",
  "Parede oposta",
  "Painel branco",
];
export function surface(p: Project, f: number) {
  const b = roomBounds(p);
  const [i, j, k] = f < 2 ? [2, 1, 0] : f < 4 ? [0, 2, 1] : [0, 1, 2];
  const panel = f === 6;
  const width = panel ? p.width : b[i + 3] - b[i],
    height = panel ? p.height : b[j + 3] - b[j];
  const u = panel ? -p.width / 2 : b[i],
    v = panel ? -p.height / 2 : b[j];
  const plane = panel ? 0 : b[k + (f % 2) * 3];
  const toWorld = (x: number, y: number) => {
    const a: Vec = [0, 0, 0];
    a[i] = u + x;
    a[j] = v + height - y;
    a[k] = plane;
    return a;
  };
  const toScreen = (a: Vec) => [a[i] - u, v + height - a[j]] as const;
  return { width, height, toWorld, toScreen };
}
export function validDesign(d: Design) {
  const vec = (v: Vec) =>
    Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const g = d?.goal;
  return (
    !!g &&
    Number.isInteger(d.lamp) &&
    d.lamp >= 0 &&
    d.lamp < 8 &&
    [d.stability, d.error, d.span, d.power, g.length].every(Number.isFinite) &&
    Number.isInteger(g.face) &&
    g.face >= 0 &&
    g.face <= 6 &&
    ["balanced", "long", "colour", "bright"].includes(g.mode) &&
    ["fast", "fine"].includes(g.quality) &&
    [g.led, g.move, g.shift, g.mirrors].every((v) => typeof v === "boolean") &&
    vec(d.start) &&
    vec(d.end) &&
    (!g.line ||
      (Array.isArray(g.line) && g.line.length === 2 && g.line.every(vec)))
  );
}
