import type { initial } from "../render/studio";
export type Vec = [number, number, number];
export type Piece = {
  id: number;
  name: string;
  profile?: import("./profiles").Profile;
  type: "mirror" | "prism";
  position: Vec;
  q: [number, number, number, number];
  width: number;
  height: number;
  material: "silver" | "acrylic" | "custom" | "H-K9L" | "F2";
  rho: number;
};
export type Light = Pick<
  typeof initial,
  | "date"
  | "time"
  | "zone"
  | "latitude"
  | "longitude"
  | "bearing"
  | "solar"
  | "wx"
  | "wy"
  | "width"
  | "apertureHeight"
  | "dx"
  | "dy"
  | "dz"
  | "count"
  | "limit"
  | "beams"
  | "spots"
  | "radius"
  | "exposure"
>;
export type LED = {
  sweet?: import("./rainbow").Aim;
  horizontal?: boolean;
  targetId?: number;
  via?: number[];
  pan?: number;
  tilt?: number;
  inset?: number;
  enabled: boolean;
  axis: 1 | -1;
  y: number;
  z: number;
  diameter: number;
  focal: number;
  gap: number;
  emitter: number;
};
export type Project = {
  mount?: { x: number; height: number };
  design?: import("./roomModel").Design;
  led?: LED;
  extraLEDs?: LED[];
  version: "atum.project.v1";
  units: "m";
  name: string;
  revision: number;
  width: number;
  height: number;
  pieces: Piece[];
  light: Light;
  grid: boolean;
  frame?: { rim: number; depth: number };
};
