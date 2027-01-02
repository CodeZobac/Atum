import { expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { frontOrbit } from "./frontOrbit";
import {
  mount,
  slide,
  rail,
  rails,
  origin,
  direction,
  standardLED,
  aimed,
  lens,
} from "./led";
import { blank } from "./scene";
import { parse, resizeProject, validate } from "./model";
it("keeps frame camera forward at both orbit limits and after deep panning", () => {
  const camera = new PerspectiveCamera();
  camera.position.z = 2;
  const controls = new OrbitControls(camera, null);
  const guard = frontOrbit(camera, controls);
  for (const side of [-1, 1])
    for (const height of [-5, 0, 5]) {
      camera.position.set(side, height, -4);
      controls.update();
      expect(camera.position.z).toBeGreaterThan(0);
      expect(Math.abs(controls.getAzimuthalAngle())).toBeCloseTo(
        (80 * Math.PI) / 180,
      );
      expect(camera.getWorldDirection(new Vector3()).z).toBeLessThan(0);
    }
  controls.target.z = -10;
  camera.position.set(0, 0, -8);
  controls.update();
  expect(camera.position.z).toBeGreaterThan(0);
  guard.dispose();
  expect(controls.maxAzimuthAngle).toBe(Infinity);
});
it("slides along each timber edge without allowing a free centre position", () => {
  for (const edge of rails) {
    const lamp = mount(blank, standardLED, edge, 0.04);
    const moved = slide(blank, lamp, 0, 0);
    expect(rail(moved)).toBe(edge);
    expect(origin(blank.width, moved).dot(direction(moved))).toBeCloseTo(
      -(moved.horizontal ? 0.2 : 0.3) + 0.002,
      6,
    );
    const locked = aimed(blank, lamp, [0.01, 0.02, 0.04]);
    expect(
      direction(locked).distanceTo(
        new Vector3(0.01, 0.02, 0.04)
          .sub(lens(blank.width, locked))
          .normalize(),
      ),
    ).toBeLessThan(1e-7);
    const resized = resizeProject(
      { ...blank, led: locked },
      { width: 0.45, height: 0.25 },
    );
    validate(resized);
    const loaded = parse(JSON.stringify(resized));
    expect(rail(loaded.led!)).toBe(edge);
  }
});
it("switches edges only near the timber and migrates free LED offsets", () => {
  const top = slide(blank, standardLED, 0.05, 0.199);
  expect(rail(top)).toBe("top");
  expect(rail(slide(blank, top, 0.299, 0))).toBe("right");
  expect(rail(slide(blank, top, 0.12, -0.199))).toBe("bottom");
  const legacy = parse(
    JSON.stringify({ ...blank, led: { ...standardLED, inset: 0.18 } }),
  );
  expect(legacy.led?.inset).toBe(0.002);
});
