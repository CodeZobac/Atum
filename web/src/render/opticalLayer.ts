import * as T from "three";
// Sum linear light in a separate buffer so a white background cannot clip
// the spectrum. Apply one intensity curve after all wavelengths have arrived.
export function opticalLayer(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  objects: T.Object3D[],
) {
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  const base = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
  });
  const flux = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    depthBuffer: false,
  });
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    pass = new T.Scene(),
    size = new T.Vector2();
  const mat = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      image: { value: base.texture },
      power: { value: flux.texture },
    },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `uniform sampler2D image,power;varying vec2 v;
 void main(){vec3 paper=texture2D(image,v).rgb;vec3 rgb=texture2D(power,v).rgb;float peak=max(max(rgb.r,rgb.g),rgb.b);float strength=1.-exp(-peak);vec3 colour=rgb/max(peak,.00001);
 float neutral=min(min(colour.r,colour.g),colour.b);float pale=smoothstep(.65,.95,min(min(paper.r,paper.g),paper.b));
 gl_FragColor=vec4(mix(paper,colour*(1.-.55*pale*neutral),strength),1.);
 #include <colorspace_fragment>
 }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), mat);
  pass.add(quad);
  const lightScene = new T.Scene();
  lightScene.background = new T.Color(0);
  for (const obj of objects) {
    const m = (obj as T.Mesh).material as T.ShaderMaterial;
    m.uniforms.zMap = { value: base.depthTexture };
    m.uniforms.viewport = { value: size };
    m.uniforms.overlay = { value: false };
    m.fragmentShader =
      "uniform sampler2D zMap; uniform vec2 viewport; uniform bool overlay;\n" +
      m.fragmentShader.replace(
        "void main(){",
        "void main(){if(overlay && gl_FragCoord.z>texture2D(zMap,gl_FragCoord.xy/viewport).r+.000001)discard;",
      );
  }
  return {
    draw(cam: T.Camera, on: boolean) {
      for (const obj of objects) {
        const m = (obj as T.Mesh).material as T.ShaderMaterial;
        m.uniforms.overlay.value = on;
      }
      if (!on) {
        renderer.render(scene, cam);
        return;
      }
      renderer.getDrawingBufferSize(size);
      base.setSize(size.x, size.y);
      flux.setSize(size.x, size.y);
      lightScene.add(...objects);
      try {
        renderer.setRenderTarget(base);
        renderer.render(scene, cam);
        renderer.setRenderTarget(flux);
        renderer.render(lightScene, cam);
        renderer.setRenderTarget(null);
        renderer.render(pass, camera);
      } finally {
        renderer.setRenderTarget(null);
        scene.add(...objects);
      }
    },
    dispose() {
      quad.geometry.dispose();
      mat.dispose();
      base.dispose();
      flux.dispose();
    },
  };
}
