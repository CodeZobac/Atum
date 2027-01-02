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
  return l.axis * (-width / 2 + l.gap + 0.002);
}
export function ledInput(p: Project) {
  const l = p.led;
  if (!l?.enabled) return;
  return new Float32Array([
    lensX(p.width, l),
    l.y,
    l.z,
    l.axis,
    l.diameter,
    l.focal,
    l.gap,
    l.emitter,
  ]);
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
