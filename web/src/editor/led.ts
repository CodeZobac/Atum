import { targetGeometry, tune } from "./rainbow";
import { route, steer } from "./path";
import { Vector3 } from "three";
import type { LED, Project, Vec } from "./types";
export const standardLED: LED = {
  enabled: true,
  axis: 1,
  y: 0,
  z: 0.03,
  diameter: 0.012,
  focal: 0.03,
  gap: 0.03,
  emitter: 0.0005,
};
const rad = Math.PI / 180;
// Pan in the frame plane towards +Y. Positive tilt points out of the frame.
export function direction(l: LED) {
  const a = (l.pan ?? 0) * rad,
    b = (l.tilt ?? 0) * rad;
  const inward = l.axis * Math.cos(a) * Math.cos(b),
    along = Math.sin(a) * Math.cos(b);
  return new Vector3(
    l.horizontal ? along : inward,
    l.horizontal ? inward : along,
    Math.sin(b),
  );
}
export function origin(width: number, l: LED) {
  return new Vector3(l.axis * (-width / 2 + (l.inset ?? 0.002)), l.y, l.z);
}
export function lens(width: number, l: LED) {
  return origin(width, l).addScaledVector(direction(l), l.gap);
}
export function directions(p: Project) {
  return p.led?.enabled
    ? new Float32Array(modules(p).flatMap((l) => direction(l).toArray()))
    : undefined;
}
export function aimed(p: Project, l: LED, target: Vec) {
  let current = l;
  // Fitting a tilted barrel can move its pivot. Solve again from that pivot.
  for (let i = 0; i < 24; i++) {
    const d = new Vector3(...target).sub(origin(p.width, current));
    if (d.length() <= current.gap + 0.12 * current.diameter) break;
    const next = fitLED(p, {
      ...current,
      pan:
        (l.horizontal
          ? Math.atan2(d.x, d.y * l.axis)
          : Math.atan2(d.y, d.x * l.axis)) / rad,
      tilt: Math.atan2(d.z, Math.hypot(d.x, d.y)) / rad,
    });
    const beam = new Vector3(...target).sub(lens(p.width, next));
    if (
      beam.length() > 0 &&
      beam.normalize().distanceTo(direction(next)) < 1e-7
    )
      return next;
    current = next;
  }
  throw Error(
    "Alvo demasiado próximo ou sem espaço. Afasta o LED e tenta de novo.",
  );
}
export function modules(p: Project): LED[] {
  return p.led ? [p.led, ...(p.extraLEDs ?? [])] : [];
}
export function pack(list: LED[]) {
  return { led: list[0], extraLEDs: list.slice(1) };
}
export function ledInput(p: Project) {
  if (!p.led?.enabled) return;
  return new Float32Array(
    modules(p).flatMap((l) => [
      ...lens(p.width, l).toArray(),
      l.axis,
      l.diameter,
      l.focal,
      l.gap,
      l.emitter,
    ]),
  );
}
export const rails = ["left", "right", "top", "bottom"] as const;
export type Rail = (typeof rails)[number];
export const railNames = {
  left: "Esquerda",
  right: "Direita",
  top: "Topo",
  bottom: "Base",
};
export function rail(l: LED): Rail {
  return l.horizontal
    ? l.axis === 1
      ? "bottom"
      : "top"
    : l.axis === 1
      ? "left"
      : "right";
}
export function along(p: Project, l: LED) {
  return l.horizontal ? origin(p.width, l).x : l.y;
}
export function mount(p: Project, l: LED, edge: Rail, position: number) {
  const horizontal = edge === "top" || edge === "bottom",
    axis = edge === "left" || edge === "bottom" ? 1 : -1;
  return fitLED(p, {
    ...l,
    horizontal,
    axis,
    inset: horizontal ? p.width / 2 + axis * position : 0.002,
    y: horizontal ? 0 : position,
  });
}
// The pointer may cross the opening; only the base slides. Change rails when
// the pointer enters the pickup strip at another edge, not in mid-air.
export function slide(
  p: Project,
  l: LED,
  x: number,
  y: number,
  previous = rail(l),
  snap = false,
  pointerX = x,
  pointerY = y,
) {
  const dx = p.width / 2 - Math.abs(pointerX),
    dy = p.height / 2 - Math.abs(pointerY);
  const band = Math.min(
    Math.min(p.width, p.height) / 5,
    Math.max(0.018, p.frame?.rim ?? 0, l.diameter),
  );
  const edge =
    Math.min(dx, dy) > band
      ? previous
      : dx < dy
        ? pointerX < 0
          ? "left"
          : "right"
        : pointerY < 0
          ? "bottom"
          : "top";
  const v = edge === "top" || edge === "bottom" ? x : y;
  return mount(p, l, edge, snap ? Math.round(v * 1000) / 1000 : v);
}
export function fitLED(p: Project, l: LED): LED {
  const depth = p.frame?.depth ?? 3.99;
  const clamp = (x: number, low: number, high: number) =>
    Math.min(high, Math.max(low, x));
  const span = l.horizontal ? p.width : p.height,
    run = l.horizontal ? p.height : p.width;
  const diameter = Math.min(l.diameter, depth * 0.96, span * 0.96, run * 0.45),
    r = diameter / 2;
  const gap = Math.min(l.gap, run - 0.002 - r * 0.24 - 0.0001);
  const fitted: LED = {
    ...l,
    diameter,
    gap,
    emitter: Math.min(l.emitter, diameter),
    z: clamp(l.z, r, depth - r),
  };
  if (l.pan !== undefined) fitted.pan = clamp(l.pan, -90, 90);
  // Only the pivot clearance depends on the angle. There is no free radial offset.
  const d = direction(fitted),
    normal = Math.abs(l.horizontal ? d.y : d.x);
  const seat = Math.max(
    0.002,
    0.001 * normal + r * Math.sqrt(Math.max(0, 1 - normal * normal)) + 0.00001,
  );
  const pos = clamp(
    along(p, l),
    -span / 2 + r + 0.00001,
    span / 2 - r - 0.00001,
  );
  fitted.inset = l.horizontal ? p.width / 2 + l.axis * pos : seat;
  fitted.y = l.horizontal ? l.axis * (-p.height / 2 + seat) : pos;
  const bounds = box(p.width, fitted);
  const shift = (k: number, lo: number, hi: number) =>
    Math.max(lo - bounds[k][0], Math.min(0, hi - bounds[k][1]));
  if (l.horizontal)
    fitted.inset +=
      l.axis * shift(0, -p.width / 2 + 0.00001, p.width / 2 - 0.00001);
  else fitted.y += shift(1, -p.height / 2 + 0.00001, p.height / 2 - 0.00001);
  fitted.z += shift(2, 0, depth);
  return fitted;
}
export function box(width: number, l: LED) {
  const start = origin(width, l),
    d = direction(l),
    r = l.diameter / 2;
  return d.toArray().map((component, i) => {
    const radius = r * Math.sqrt(Math.max(0, 1 - component * component));
    const a = start.getComponent(i) - 0.001 * component,
      b = start.getComponent(i) + (l.gap + r * 0.24) * component;
    return [Math.min(a, b) - radius, Math.max(a, b) + radius];
  });
}
export function description(l: LED) {
  if (l.gap === l.focal)
    return l.emitter === 0
      ? "Feixe paralelo"
      : "Quase paralelo · " +
          ((360 / Math.PI) * Math.atan(l.emitter / (2 * l.focal))).toFixed(2) +
          "°";
  if (l.gap < l.focal)
    return "Feixe divergente · LED dentro da distância focal";
  return (
    "Feixe convergente · foco a " +
    Math.round((1000 * l.focal * l.gap) / (l.gap - l.focal)) +
    " mm da lente"
  );
}

// Keep tracking in the project snapshot so a gesture and its new angles undo together.
export function unlock(l: LED): LED {
  const { targetId: _, via: __, sweet: ___, ...free } = l;
  return free;
}
export function follow(p: Project): Project {
  const list = modules(p);
  if (!list.some((l) => l.targetId !== undefined)) return p;
  const pieces = [...p.pieces];
  const controlled = new Set<number>();
  const next = list.map((l) => {
    if (l.targetId === undefined) return l;
    const part = p.pieces.find((x) => x.id === l.targetId);
    if (!part) return unlock(l);
    const axis = new Vector3(...part.position).sub(lens(p.width, l));
    const aligned =
      axis.length() > 0.12 * l.diameter &&
      axis.normalize().distanceTo(direction(l)) < 1e-7;
    const result = l.enabled && !aligned ? aimed(p, l, part.position) : l;
    if (l.via === undefined) return result;
    const path = [];
    for (const id of route(l)) {
      const item = p.pieces.find((x) => x.id === id);
      if (!item) break;
      path.push(item);
      if (item.type === "prism") break;
    }
    if (l.enabled) {
      let from = lens(p.width, result);
      const tuned =
        l.sweet && targetGeometry(p, l) ? tune(path, from, l.sweet) : [];
      for (const [i, mirror] of path.entries()) {
        if (mirror.type !== "mirror") break;
        if (controlled.has(mirror.id))
          throw Error(`Espelho #${mirror.id} já orientado por outro percurso.`);
        controlled.add(mirror.id);
        pieces[p.pieces.indexOf(mirror)] =
          tuned.find((x) => x.id === mirror.id) ??
          steer(p, mirror, from, path[i + 1]);
        from = new Vector3(...mirror.position);
      }
    }
    const tracked = { ...result, via: path.slice(1).map((x) => x.id) };
    if (!targetGeometry(p, tracked)) delete tracked.sweet;
    return tracked;
  });
  return { ...p, pieces: controlled.size ? pieces : p.pieces, ...pack(next) };
}
