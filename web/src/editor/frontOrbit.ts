import * as T from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
export function frontOrbit(
  camera: T.PerspectiveCamera,
  controls: OrbitControls,
) {
  // OrbitControls measures azimuth from +Z. Keep the camera in the front
  // half-space even when screen-space pan translates its target in depth.
  const limit = T.MathUtils.degToRad(80);
  function frameOrbit(on: boolean) {
    controls.minAzimuthAngle = on ? -limit : -Infinity;
    controls.maxAzimuthAngle = on ? limit : Infinity;
    controls.minPolarAngle = on ? Math.PI / 2 - limit : 0;
    controls.maxPolarAngle = on ? Math.PI / 2 + limit : Math.PI;
  }
  function frontGuard() {
    if (camera.position.z < 0.002) {
      const shift = 0.002 - camera.position.z;
      controls.target.z += shift;
      camera.position.z += shift;
    }
  }
  controls.addEventListener("change", frontGuard);
  frameOrbit(true);
  return {
    frameOrbit,
    dispose() {
      controls.removeEventListener("change", frontGuard);
      frameOrbit(false);
    },
  };
}
