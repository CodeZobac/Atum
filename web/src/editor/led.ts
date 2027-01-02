import type { LED, Project } from "./types";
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
export function lensX(width: number, l: LED) {
  return l.axis * (-width / 2 + l.gap + (l.inset ?? 0.002));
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
      lensX(p.width, l),
      l.y,
      l.z,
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
  return {
    ...l,
    inset,
    gap,
    diameter,
    emitter: Math.min(l.emitter, diameter),
    y: clamp(l.y, -p.height / 2 + r + 0.00001, p.height / 2 - r - 0.00001),
    z: clamp(l.z, r, depth - r),
  };
}
export function box(width: number, l: LED) {
  const r = l.diameter / 2,
    x = lensX(width, l),
    end = x + l.axis * r * 0.24,
    start = x - l.axis * (l.gap + 0.001);
  return [
    [Math.min(start, end), Math.max(start, end)],
    [l.y - r, l.y + r],
    [l.z - r, l.z + r],
  ];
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
