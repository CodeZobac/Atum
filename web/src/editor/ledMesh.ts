import * as T from "three";
import type { Project } from "./types";
import { lensX } from "./led";

// Schematic cross-section; the solver models the principal plane, not a housing.
export function ledMesh() {
  const group = new T.Group();
  const lamp = new T.Mesh(
    new T.CylinderGeometry(1, 1, 0.002, 32),
    new T.MeshBasicMaterial({ color: 0xffefba }),
  );
  lamp.rotation.z = Math.PI / 2;
  const lens = new T.Mesh(
    new T.SphereGeometry(1, 32, 16),
    new T.MeshPhongMaterial({
      color: 0xaffbff,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );
  const beam = new T.Mesh(
    new T.CylinderGeometry(1, 0.025, 1, 32, 1, true),
    new T.MeshBasicMaterial({
      color: 0xfff3c8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  group.add(lamp, lens, beam);
  return {
    group,
    update(p: Project) {
      const l = p.led;
      group.visible = !!l?.enabled;
      if (!l?.enabled) return;
      const r = l.diameter / 2;
      group.position.set(lensX(p.width, l), l.y, l.z);
      lens.scale.set(r * 0.22, r, r);
      lamp.position.x = -l.axis * l.gap;
      lamp.scale.set(r * 0.6, 1, r * 0.6);
      beam.position.x = (-l.axis * l.gap) / 2;
      beam.rotation.z = (-l.axis * Math.PI) / 2;
      beam.scale.set(r, l.gap, r);
    },
  };
}
