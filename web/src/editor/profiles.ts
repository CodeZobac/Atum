import type { Piece } from "./types";
// Cross-section in local XZ. The base is parallel to X; extrusion runs along Y.
export const profiles = [
  {
    name: "Equilátero",
    angles: "60° · 60° · 60°",
    apex: 0,
    rise: Math.sqrt(3) / 2,
  },
  { name: "Retângulo", angles: "45° · 45° · 90°", apex: 0, rise: 0.5 },
  {
    name: "Escaleno",
    angles: "30° · 60° · 90°",
    apex: 0.25,
    rise: Math.sqrt(3) / 4,
  },
] as const;
export type Profile = 0 | 1 | 2;
export function section(p: Piece) {
  const { apex, rise } = profiles[p.profile ?? 0];
  const shift = (apex * p.width) / 3,
    r = (rise * p.width) / 3;
  return [
    [-p.width / 2 - shift, -r],
    [p.width / 2 - shift, -r],
    [2 * shift, 2 * r],
  ] as const;
}
