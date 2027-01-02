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
  return new Vector3(
    l.axis * Math.cos(a) * Math.cos(b),
    Math.sin(a) * Math.cos(b),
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
      pan: Math.atan2(d.y, d.x * l.axis) / rad,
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
export function fitLED(p: Project, l: LED): LED {
  const depth = p.frame?.depth ?? 3.99;
  const clamp = (x: number, low: number, high: number) =>
    Math.min(high, Math.max(low, x));
  const diameter = Math.min(
      l.diameter,
      depth * 0.96,
      p.height * 0.96,
      p.width * 0.45,
    ),
    r = diameter / 2;
  const gap = Math.min(l.gap, p.width - 0.002 - r * 0.24 - 0.0001);
  const inset = clamp(
    l.inset ?? 0.002,
    0.002,
    p.width - gap - r * 0.24 - 0.00005,
  );
  const fitted: LED = {
    ...l,
    inset,
    gap,
    diameter,
    emitter: Math.min(l.emitter, diameter),
    y: clamp(l.y, -p.height / 2 + r + 0.00001, p.height / 2 - r - 0.00001),
    z: clamp(l.z, r, depth - r),
  };
  const bounds = box(p.width, fitted);
  const shift = (k: number, lo: number, hi: number) =>
    Math.max(lo - bounds[k][0], Math.min(0, hi - bounds[k][1]));
  fitted.inset =
    inset + l.axis * shift(0, -p.width / 2 + 0.00001, p.width / 2 - 0.00001);
  fitted.y += shift(1, -p.height / 2 + 0.00001, p.height / 2 - 0.00001);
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
  const { targetId: _, via: __, ...free } = l;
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
    const result = l.enabled ? aimed(p, l, part.position) : l;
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
      for (const [i, mirror] of path.entries()) {
        if (mirror.type !== "mirror") break;
        if (controlled.has(mirror.id))
          throw Error(`Espelho #${mirror.id} já orientado por outro percurso.`);
        controlled.add(mirror.id);
        pieces[p.pieces.indexOf(mirror)] = steer(p, mirror, from, path[i + 1]);
        from = new Vector3(...mirror.position);
      }
    }
    return { ...result, via: path.slice(1).map((x) => x.id) };
  });
  return { ...p, pieces: controlled.size ? pieces : p.pieces, ...pack(next) };
}
