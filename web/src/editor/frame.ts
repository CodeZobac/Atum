import { timber } from "./finishes";
import * as T from "three";
import type { Project } from "./types";

// Four mitred rails. Share the material and retain geometry across light and tool edits.
export function frameMesh() {
  const group = new T.Group();
  const finish = new T.MeshStandardMaterial({
    map: timber(),
    roughness: 0.72,
  });
  const seam = new T.LineBasicMaterial({
    color: 0x855733,
    transparent: true,
    opacity: 0.52,
  });
  let key = "";
  function clear() {
    group.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.LineSegments)
        o.geometry.dispose();
    });
    group.clear();
  }
  function update({ width, height, frame }: Project) {
    const next = [width, height, frame?.rim, frame?.depth].join("/");
    if (key === next) return;
    key = next;
    clear();
    if (!frame) return;
    const { rim, depth } = frame;
    for (let i = 0; i < 4; i++) {
      const x = (i % 2 ? height : width) / 2,
        y = (i % 2 ? width : height) / 2;
      const path = new T.Shape();
      path.moveTo(-x, y);
      path.lineTo(x, y);
      path.lineTo(x + rim, y + rim);
      path.lineTo(-x - rim, y + rim);
      path.closePath();
      const geometry = new T.ExtrudeGeometry(path, {
        depth,
        bevelEnabled: false,
      });
      const rail = new T.Mesh(geometry, finish);
      rail.rotation.z = (i * Math.PI) / 2;
      rail.add(new T.LineSegments(new T.EdgesGeometry(geometry), seam));
      group.add(rail);
    }
  }
  return {
    group,
    update,
    dispose() {
      clear();
      finish.map?.dispose();
      finish.dispose();
      seam.dispose();
      group.removeFromParent();
    },
  };
}
