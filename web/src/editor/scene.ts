import { standardLED } from "./led";
import type { Light, Piece, Project } from "./types";
import type { initial } from "../render/studio";
import { lisbon } from "../engine/solar";
import { quaternion } from "./model";
const source: Light = {
  ...lisbon,
  solar: true,
  wx: 0,
  wy: 1.85,
  width: 0.64,
  apertureHeight: 0.25,
  dx: 0,
  dy: 0,
  dz: -1,
  count: 200,
  limit: 16,
  beams: true,
  spots: true,
  radius: 0.036,
  exposure: 0.6,
};
export function piece(id: number, prism = false): Piece {
  return {
    id,
    name: prism ? "Prisma" : "Espelho",
    type: prism ? "prism" : "mirror",
    position: [0, 0, 0.25],
    q: quaternion([0, prism ? -38 : 25, 0]),
    width: 0.16,
    height: 0.18,
    material: prism ? "F2" : "silver",
    rho: 0.9,
  };
}
export const example: Project = {
  version: "atum.project.v1",
  units: "m",
  name: "Oficina · Lisboa",
  revision: 1,
  width: 1.2,
  height: 0.8,
  grid: true,
  light: source,
  pieces: [
    { ...piece(1), position: [-0.18, -0.11, 0.28], width: 0.22, height: 0.23 },
    {
      ...piece(2, true),
      position: [0.13, -0.11, 0.28],
      q: quaternion([-27.86468, -128, 0]),
    },
  ],
};
export function fromLab(s: typeof initial): Project {
  const light = { ...source };
  Object.assign(
    light,
    Object.fromEntries(
      Object.keys(source).map((k) => [k, s[k as keyof Light]]),
    ),
  );
  const pieces: Piece[] = [];
  if (!s.windowOnly && (!s.grade || s.relay))
    pieces.push({
      ...piece(1),
      width: 1,
      height: 1,
      material: "custom",
      rho: s.rho,
      position: [s.x, s.y, s.z],
      q: quaternion([s.rx, s.ry, s.rz]),
    });
  if (s.pair)
    pieces.push({
      ...piece(2),
      width: 1,
      height: 1,
      material: "custom",
      rho: s.rho,
      position: [0, 0, 3],
      q: [0, 1, 0, 0],
    });
  if (s.grade)
    pieces.push({
      ...piece(3, true),
      material: s.grade === 1 ? "H-K9L" : "F2",
      position: [s.px, s.py, s.pz],
      q: quaternion([s.pitch, s.yaw, 0]),
      width: s.side,
      height: s.height,
    });
  return { ...example, name: "Laboratório", light, pieces };
}
export function recordsFor(pieces: Piece[]) {
  const mirrors: number[] = [],
    glass: number[] = [];
  for (const p of pieces) {
    const prism = p.type === "prism";
    (prism ? glass : mirrors).push(
      p.id,
      ...p.position,
      ...p.q,
      p.width,
      p.height,
      prism ? (p.material === "F2" ? 2 : 1) : p.rho,
    );
    if (prism) glass.push(p.profile ?? 0);
  }
  return { input: new Float32Array(mirrors), shape: new Float32Array(glass) };
}
export type History = { past: Project[]; now: Project; future: Project[] };
export function step(h: History, action: Project | "undo" | "redo"): History {
  if (action === "undo")
    return h.past.length
      ? {
          past: h.past.slice(0, -1),
          now: h.past.at(-1)!,
          future: [h.now, ...h.future],
        }
      : h;
  if (action === "redo")
    return h.future.length
      ? {
          past: [...h.past, h.now],
          now: h.future[0],
          future: h.future.slice(1),
        }
      : h;
  return { past: [...h.past.slice(-99), h.now], now: action, future: [] };
}

export const standardFrame = { rim: 0.022, depth: 0.06 };
export const blank: Project = {
  ...example,
  name: "A minha moldura",
  width: 0.6,
  height: 0.4,
  grid: false,
  frame: standardFrame,
  led: standardLED,
  light: { ...source, solar: false, count: 512, beams: true, spots: true },
  pieces: [],
};
