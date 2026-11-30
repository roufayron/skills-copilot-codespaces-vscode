import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { hdr, setMaxAnisotropy } from './assets.js';

// Colour grade + vignette (applied after tone mapping, in sRGB space).
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVignette: { value: 0.32 }, uWarm: { value: 0.035 }, uSat: { value: 1.06 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVignette,uWarm,uSat; varying vec2 vUv;
    void main(){ vec4 c=texture2D(tDiffuse,vUv);
      float l=dot(c.rgb,vec3(0.299,0.587,0.114)); c.rgb=mix(vec3(l),c.rgb,uSat);
      c.rgb+=vec3(uWarm,uWarm*0.45,-uWarm*0.6)*smoothstep(0.15,0.9,l);
      vec2 d=vUv-0.5; float v=1.0-uVignette*smoothstep(0.25,0.85,length(d*vec2(1.0,0.82))*1.25);
      gl_FragColor=vec4(c.rgb*v,c.a); }`,
};

export const QUALITY = {
  low: { pixel: 0.75, shadow: 1024, ao: false, bloom: false, smaa: false },
  medium: { pixel: 1.0, shadow: 2048, ao: false, bloom: true, smaa: true },
  high: { pixel: 1.25, shadow: 4096, ao: false, bloom: true, smaa: true },
};

export function createRenderer(canvas, qualityName = 'high') {
  const q = QUALITY[qualityName] || QUALITY.high;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixel));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  setMaxAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 2600);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  let gtao = null;
  if (q.ao) {
    gtao = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
    gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
    gtao.blendIntensity = 0.85;
    composer.addPass(gtao);
  }
  let bloom = null;
  if (q.bloom) {
    bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.22, 0.6, 0.92);
    composer.addPass(bloom);
  }
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  if (q.smaa) composer.addPass(new SMAAPass());

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h); composer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  return { renderer, scene, camera, composer, gtao, bloom, grade, quality: q, resize };
}

// Sky + image based lighting from an HDRI; the sun is placed where the HDRI is brightest.
export async function setupSky(renderer, scene, path) {
  const tex = await hdr(path);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const { width: W, height: H, data } = tex.image;
  // find the sun (brightest texel)
  let best = 0, bi = 0;
  const stride = data.length / (W * H);
  for (let i = 0; i < W * H; i += 1) {
    const r = toF(data[i * stride]), g = toF(data[i * stride + 1]), b = toF(data[i * stride + 2]);
    const l = r * 0.3 + g * 0.6 + b * 0.1;
    if (l > best) { best = l; bi = i; }
  }
  // three.js equirect: u = atan(z,x)/2pi + .5, v = asin(y)/pi + .5; HDR rows start at the top.
  const u = (bi % W + 0.5) / W, vtex = 1 - (Math.floor(bi / W) + 0.5) / H;
  const lat = (vtex - 0.5) * Math.PI, lon = (u - 0.5) * Math.PI * 2;
  const sunDir = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
  // average horizon colour for fog
  let hr = 0, hg = 0, hb = 0, n = 0;
  const row = Math.floor(H * 0.49);
  for (let x = 0; x < W; x += 4) { const i = (row * W + x) * stride; hr += toF(data[i]); hg += toF(data[i + 1]); hb += toF(data[i + 2]); n++; }
  const horizon = new THREE.Color(hr / n, hg / n, hb / n);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  scene.environment = env;
  scene.background = tex;
  scene.environmentIntensity = 0.85;
  scene.backgroundIntensity = 1.0;
  pmrem.dispose();
  return { sunDir: sunDir.normalize(), horizon, hdr: tex };

  function toF(x) {
    if (typeof x === 'number' && data instanceof Uint16Array) return THREE.DataUtils.fromHalfFloat(x);
    return x;
  }
}
