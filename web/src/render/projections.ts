import * as T from "three";
import { SegmentView, stride } from "../engine/view";
import type { Engine } from "../generated/optics/optics_engine";

export function projections(bounds: Float32Array) {
  const cache = new SegmentView();
  let data: T.InstancedInterleavedBuffer | undefined;
  const lo = new T.Vector3().fromArray(bounds),
    hi = new T.Vector3().fromArray(bounds, 3);
  const shell = new T.Mesh(
    new T.BoxGeometry(...hi.clone().sub(lo).toArray()),
    new T.MeshBasicMaterial({ side: T.BackSide, color: 0x142534 }),
  );
  shell.position.lerpVectors(lo, hi, 0.5);
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: {
      radius: { value: 0.06 },
      exposure: { value: 1 },
      lo: { value: lo },
      hi: { value: hi },
    },
    vertexShader: `attribute vec3 center; attribute vec4 flux; attribute float face;
 uniform float radius; varying vec2 uvDisk; varying vec3 point,light;
 void main(){
 vec3 axis=face<2.?vec3(1,0,0):face<4.?vec3(0,1,0):vec3(0,0,1);
 vec3 inward=axis*(1.-2.*mod(face,2.));
 vec3 u=axis.zxy,v=cross(inward,u);
 uvDisk=position.xy;
 point=center+radius*(u*position.x+v*position.y)+.001*inward;
 light=flux.rgb*flux.a;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
 }`,
    fragmentShader: `uniform vec3 lo,hi; uniform float radius,exposure; varying vec2 uvDisk; varying vec3 point,light;
 void main(){float k=1.-dot(uvDisk,uvDisk);
 if(k<=0.||any(lessThan(point,lo))||any(greaterThan(point,hi))) discard;
 gl_FragColor=vec4(light*exposure*k*k*3./(3.14159265*radius*radius),1.);
 }`,
  });
  const spots = new T.Mesh(new T.InstancedBufferGeometry(), material);
  spots.visible = false;
  spots.frustumCulled = false;
  function bind(memory: WebAssembly.Memory, e: Engine) {
    const { view, count } = cache.read(
      memory,
      e.hit_ptr_bytes(),
      e.hit_active_floats(),
      e.hit_capacity(),
    );
    if (count !== e.walls() || count > e.segments())
      throw Error("Wall count mismatch");
    if (data?.array !== view) {
      spots.geometry.dispose();
      const g = (spots.geometry = new T.InstancedBufferGeometry());
      g.setAttribute(
        "position",
        new T.Float32BufferAttribute(
          [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
          3,
        ),
      );
      g.setIndex([0, 1, 2, 0, 2, 3]);
      data = new T.InstancedInterleavedBuffer(view, stride).setUsage(
        T.DynamicDrawUsage,
      );
      for (const [key, size, offset] of [
        ["center", 3, 0],
        ["flux", 4, 3],
        ["face", 1, 7],
      ] as const)
        g.setAttribute(
          key,
          new T.InterleavedBufferAttribute(data, size, offset),
        );
    }
    if (count) {
      data.clearUpdateRanges();
      data.addUpdateRange(0, count * stride);
      data.needsUpdate = true;
    }
    spots.geometry.instanceCount = count;
    return { hits: count, hitViews: cache.revisions };
  }
  return {
    shell,
    room(bounds: Float32Array) {
      lo.fromArray(bounds);
      hi.fromArray(bounds, 3);
      shell.position.lerpVectors(lo, hi, 0.5);
    },
    spots,
    bind,
    dispose() {
      cache.invalidate();
      data = undefined;
      spots.geometry.dispose();
      material.dispose();
      shell.geometry.dispose();
      shell.material.dispose();
    },
  };
}
