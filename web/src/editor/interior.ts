import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
// A scale reference, not part of the optical collision model. Local origin is
// the centre of the back wall at floor level. All dimensions in metres.
export function interior() {
  const root = new T.Group(),
    mats = new Map<number, T.MeshStandardMaterial>();
  const material = (c: number) => {
    if (!mats.has(c))
      mats.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.88 }));
    return mats.get(c)!;
  };
  function add(
    g: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new T.Mesh(g, material(c));
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: number,
    r = 0,
  ) {
    return add(
      r ? new RoundedBoxGeometry(w, h, d, 3, r) : new T.BoxGeometry(w, h, d),
      c,
      x,
      y,
      z,
    );
  }
  function cylinder(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    c: number,
    top = r,
  ) {
    return add(new T.CylinderGeometry(top, r, h, 40), c, x, y, z);
  }
  const oak = 0xbb8456,
    dark = 0x553f32,
    linen = 0xe9e2cf,
    leaf = 0x51785d;
  box(0, -0.018, 1.95, 6, 0.0358, 4.1, 0xdcc4a5);
  // Side-wall and ceiling finishes, just inside the room shell.
  box(-3, 2, 1.95, 0.0005, 4, 4.1, 0xcbd4cc);
  box(3, 2, 1.95, 0.0005, 4, 4.1, 0xd5dcd7);
  box(0, 4, 1.95, 6, 0.0005, 4.1, 0xe9e7df);
  for (let i = 0; i < 20; i++)
    box(0, 0.00005, i * 0.21, 6, 0.0001, 0.003, 0xb59679);
  box(0, 0.045, -0.085, 6, 0.09, 0.028, 0xd6cfbd);
  // Low slatted oak credenza and turned feet.
  for (const x of [-1.03, 1.03])
    for (const z of [0.04, 0.4]) cylinder(x, 0.1, z, 0.035, 0.2, dark);
  box(0, 0.413, 0.22, 2.35, 0.49, 0.51, oak, 0.015);
  box(0, 0.66, 0.22, 2.42, 0.044, 0.555, 0xd6a578, 0.012);
  for (let i = 0; i < 44; i++)
    box(-1.14 + i * 0.053, 0.41, 0.48, 0.017, 0.424, 0.014, 0x926242);
  for (const x of [-0.4, 0.4]) box(x, 0.408, 0.493, 0.009, 0.45, 0.015, dark);
  for (let i = 0; i < 3; i++)
    box(
      -0.76,
      0.71 + i * 0.048,
      0.24,
      0.38 - i * 0.03,
      0.045,
      0.27,
      [0x6a817b, linen, 0xb56847][i],
    ).rotation.y = 0.1 * i;
  cylinder(0.84, 0.79, 0.23, 0.105, 0.22, linen, 0.075);
  cylinder(0.84, 0.925, 0.23, 0.05, 0.065, linen);
  // Reading lamp, woven rug, upholstered seat and offset cushion.
  cylinder(-2.46, 0.03, 0.66, 0.24, 0.05, dark);
  cylinder(-2.46, 0.86, 0.66, 0.016, 1.7, 0x826743);
  cylinder(-2.46, 1.75, 0.66, 0.36, 0.4, 0xf4deb2, 0.24);
  box(0.18, 0.009, 2.24, 3.76, 0.016, 2.03, 0xc7c0ad);
  for (const z of [1.31, 3.17])
    box(0.18, 0.018, z, 3.62, 0.002, 0.014, 0x948d76);
  for (const x of [-2.28, -1.57])
    for (const z of [1.14, 1.83]) cylinder(x, 0.18, z, 0.04, 0.34, dark);
  box(-1.92, 0.4, 1.5, 1.02, 0.27, 0.96, 0x9aa994, 0.09);
  box(-1.92, 0.79, 1.1, 1.03, 0.86, 0.27, 0x819984, 0.11).rotation.x = -0.13;
  for (const x of [-2.38, -1.46])
    box(x, 0.62, 1.54, 0.2, 0.5, 0.93, 0x899f89, 0.09);
  box(-1.92, 0.78, 1.38, 0.52, 0.52, 0.19, 0xc6825c, 0.08).rotation.z = -0.16;
  cylinder(1.27, 0.25, 2.02, 0.19, 0.48, oak, 0.14);
  cylinder(1.27, 0.51, 2.02, 0.51, 0.06, 0xe6d2af);
  cylinder(1.4, 0.63, 2, 0.08, 0.18, 0x774d3b, 0.09);
  // A ceramic planter with a fan of lanceolate leaves.
  cylinder(2.31, 0.31, 0.64, 0.21, 0.62, 0xba7151, 0.32);
  cylinder(2.31, 0.62, 0.64, 0.3, 0.025, dark);
  for (let i = 0; i < 19; i++) {
    const a = i * 2.4,
      tip = new T.Vector3(
        2.31 + Math.cos(a) * (0.24 + i * 0.018),
        1.1 + (i % 7) * 0.17,
        0.64 + Math.sin(a) * 0.44,
      );
    const base = new T.Vector3(2.31, 0.59, 0.64),
      axis = tip.clone().sub(base),
      mid = base.clone().lerp(tip, 0.5);
    const stalk = cylinder(mid.x, mid.y, mid.z, 0.007, axis.length(), leaf);
    stalk.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      axis.normalize(),
    );
    const blade = add(
      new T.SphereGeometry(1, 12, 10),
      [leaf, 0x739069, 0x436b4d][i % 3],
      tip.x,
      tip.y,
      tip.z,
    );
    blade.scale.set(0.105, 0.29, 0.035);
    blade.rotation.set(0.3 * Math.sin(a), a, -Math.cos(a) * 0.95);
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!,
    gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "#0007");
  gradient.addColorStop(1, "#0000");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const map = new T.CanvasTexture(canvas),
    shadow = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
    });
  for (const [x, z, w, d] of [
    [0, 0.26, 3.3, 1.2],
    [2.3, 0.67, 1.3, 1.2],
    [-1.9, 1.52, 1.9, 1.8],
    [1.3, 2, 1.6, 1.2],
    [-2.45, 0.7, 1.2, 1],
  ]) {
    const s = new T.Mesh(new T.PlaneGeometry(w, d), shadow);
    s.position.set(x, 0.021, z);
    s.rotation.x = -Math.PI / 2;
    root.add(s);
  }
  return {
    root,
    dispose() {
      root.removeFromParent();
      root.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose();
      });
      map.dispose();
      shadow.dispose();
      mats.forEach((m) => m.dispose());
    },
  };
}
