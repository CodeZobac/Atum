import * as T from "three";
import type { Piece } from "./types";

// Grain follows each mitre's local X. Deterministic texture generated once per rig.
export function timber() {
  const w = 512,
    h = 256,
    data = new Uint8Array(w * h * 4);
  let seed = 173;
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5;
  const fibre = Array.from({ length: h }, random);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const t = (x * Math.PI * 2) / w;
      const v =
        y + Math.sin(t + 0.03 * y) * 3 + Math.sin(3 * t + 0.08 * y) * 0.7;
      const rings = Math.sin(
        (v * Math.PI) / 8 + Math.sin((v * Math.PI) / 32) * 2,
      );
      const tone =
        0.87 +
        0.06 * rings +
        0.095 * fibre[Math.floor(v + h) % h] +
        0.05 * random() -
        0.09 * Math.pow(Math.abs(rings), 14);
      const i = 4 * (y * w + x);
      data[i] = 237 * tone;
      data[i + 1] = 178 * tone;
      data[i + 2] = 120 * tone;
      data[i + 3] = 255;
    }
  const map = new T.DataTexture(data, w, h);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.repeat.set(1.8, 6);
  map.needsUpdate = true;
  return map;
}

// A lightweight studio environment for highlights, not the optical solver.
// Facet normals come from derivatives so adjacent glass faces stay crisp.
export function finish(p: Piece) {
  const glass = p.type === "prism";
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: glass,
    depthWrite: !glass,
    uniforms: {
      glass: { value: glass },
      ior: { value: p.material === "F2" ? 1.62 : 1.517 },
      rho: { value: p.rho },
      tint: { value: new T.Color(p.material === "F2" ? 0xb8c1f8 : 0xa0ece7) },
    },
    vertexShader: `varying vec3 eye;
 void main(){vec4 v=modelViewMatrix*vec4(position,1.);eye=-v.xyz;gl_Position=projectionMatrix*v;}`,
    fragmentShader: `varying vec3 eye; uniform bool glass;uniform float ior,rho;uniform vec3 tint;
 vec3 studio(vec3 d){
   float y=d.y*.5+.5;
   vec3 sky=mix(vec3(.085,.12,.16),vec3(.73,.83,.9),y);
   float stripe=smoothstep(.76,.8,cos(7.*atan(d.x,d.z)+.8));
   return sky*(.48+.52*smoothstep(-.15,.22,d.y))+vec3(.9,.86,.79)*stripe*smoothstep(-.35,.22,d.y)+vec3(.28,.21,.13)*smoothstep(.2,.8,-d.y);
 }
 void main(){
   vec3 v=isOrthographic?vec3(0.,0.,1.):normalize(eye);
   vec3 n=normalize(cross(dFdx(eye),dFdy(eye)));
   vec3 reflected=studio((vec4(reflect(-v,n),0.)*viewMatrix).xyz);
   // A wide angled softbox and a thin edge highlight travel across polished faces.
   float phase=dot((vec4(-eye,1.)*viewMatrix).xyz,vec3(10.,-6.,2.))+dot(n,vec3(2.,5.,3.));
   float gleam=pow(.5+.5*cos(phase),7.);
   reflected+=vec3(.6,.73,.85)*gleam;
   if(glass){
     float f0=pow((ior-1.)/(ior+1.),2.);
     float f=f0+(1.-f0)*pow(clamp(1.-dot(n,v),0.,1.),5.);
     vec3 through=studio((vec4(refract(-v,n,1./ior),0.)*viewMatrix).xyz);
     gl_FragColor=vec4(mix(tint*(.23+through),reflected,f)+vec3(.21*gleam),.18+.63*f+.12*gleam);
   }else gl_FragColor=vec4(gl_FrontFacing?reflected*rho:vec3(.085,.093,.102),1.);
   #include <colorspace_fragment>
 }`,
  });
}
