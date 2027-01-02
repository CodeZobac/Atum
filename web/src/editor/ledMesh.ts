import * as T from "three";
import type { Project, LED } from "./types";
import { lens as lensPosition, direction, modules } from "./led";

// A reusable aluminium barrel, cooling rings and convex exit lens.
function cartridge(index: number) {
  const group = new T.Group();
  function ring(radius: number, length: number, x: number, color: number) {
    const m = new T.Mesh(
      new T.CylinderGeometry(radius, radius, length, 32),
      new T.MeshStandardMaterial({ color, metalness: 0.38, roughness: 0.44 }),
    );
    m.rotation.z = Math.PI / 2;
    m.position.x = x;
    group.add(m);
    return m;
  }
  const body = ring(0.86, 1, -0.5, 0x475665);
  for (let i = 0; i < 5; i++) ring(1, 0.045, -0.9 + i * 0.11, 0x23303c);
  const rim = ring(1, 0.11, -0.065, 0xe0b066);
  const lens = new T.Mesh(
    new T.SphereGeometry(1, 24, 16),
    new T.MeshPhongMaterial({
      color: 0xbce9ff,
      emissive: 0x7a999f,
      transparent: true,
      opacity: 0.9,
    }),
  );
  // A continuous pick surface avoids dead spots between fins and on the cylinder seam.
  const pick = new T.Mesh(
    new T.BoxGeometry(1, 2.25, 2.25),
    new T.MeshBasicMaterial({ visible: false }),
  );
  pick.position.x = -0.5;
  group.add(lens, pick);
  group.traverse((o) => (o.userData.module = index));
  return {
    group,
    update(p: Project, l: LED, selected: boolean) {
      const r = l.diameter / 2;
      group.position.copy(lensPosition(p.width, l));
      group.scale.set(l.gap, r, r);
      group.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), direction(l));
      lens.scale.set((0.22 * r) / l.gap, 0.85, 0.85);
      rim.material.color.set(selected ? 0xffb227 : 0xc9d3da);
      body.material.color.set(selected ? 0x416980 : 0x475665);
    },
  };
}
export function ledMesh() {
  const group = new T.Group(),
    items: ReturnType<typeof cartridge>[] = [];
  return {
    group,
    update(p: Project, selected = -1) {
      const list = p.led?.enabled ? modules(p) : [];
      while (items.length < list.length) {
        const c = cartridge(items.length);
        items.push(c);
        group.add(c.group);
      }
      items.forEach((item, i) => {
        item.group.visible = i < list.length;
        if (item.group.visible) item.update(p, list[i], i === selected);
      });
    },
    targets: () => items.filter((c) => c.group.visible).map((c) => c.group),
  };
}
