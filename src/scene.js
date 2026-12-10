// The 3D reef. Terrain is modelled in feet above MLLW so the water plane is the real tide level.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SPECIES } from './species.js';

const FT = 0.55; // world units per foot of height (vertical exaggeration so bands read clearly)
const W = 44, D = 34;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.15;

const POOLS = [[-14, -3, 2.6, 1.5], [-2, 0, 3.0, 1.7], [4, -5, 2.2, 1.2], [15, 0.5, 2.8, 1.8], [-10, 6, 2.4, 1.2], [2.5, 7, 2.6, 1.3], [-17, 8, 2.0, 1.0]];

/** Height of the rock in feet at world position (x, z). z grows toward the ocean. */
export function reefHeight(x, z) {
  const s = (z + 13) / 27;
  let h = 6.6 - 8.2 * Math.min(1.15, Math.max(0, s)) ** 1.05;
  // Tilted siltstone beds (the Purisima Formation dips toward deep water).
  const bed = Math.sin(x * 0.42 + z * 1.05 + noise(x * 0.15, z * 0.15) * 3);
  h += Math.sign(bed) * Math.abs(bed) ** 0.5 * 0.34 * smooth(-12, -6, z);
  h += (fbm(x * 0.22 + 9, z * 0.22 + 3) - 0.5) * 2.5 + (noise(x * 1.7, z * 1.7) - 0.5) * 0.22;
  for (const [cx, amp, ph] of [[-6.5, 2.1, 0], [9, 1.7, 1.4]]) {
    const dx = x - cx - amp * Math.sin(z * 0.27 + ph);
    h -= 2.0 * Math.exp(-(dx * dx) / 1.5) * smooth(-5, 3, z);
  }
  for (const [px, pz, r, depth] of POOLS) {
    const d = Math.hypot(x - px, (z - pz) * 1.15) / r + (noise(x * 0.9, z * 0.9) - 0.5) * 0.35;
    h -= depth * (1 - smooth(0.55, 1.05, d));
  }
  h += smooth(-12.2, -15.8, z) * (9 + fbm(x * 0.3, z * 0.8) * 5); // the bluff
  h -= smooth(14, 17, z) * 2.5;
  return h;
}

const C = (hex) => new THREE.Color(hex);
function rockColor(x, z, h, out) {
  const n = fbm(x * 0.8 + 40, z * 0.8 + 11), m = noise(x * 3.1, z * 3.1);
  const mix = (a, b, t) => out.copy(a).lerp(b, t);
  const sand = C(0xd9bd8c), splash = C(0x9d8a72), high = C(0x6e5c47), mid = C(0x4d5236), low = C(0x5a3d4a), bluff = C(0xb98552);
  if (z < -12.4) { mix(bluff, C(0x7c5636), (Math.sin(h * 2.4 + n * 3) + 1) / 2); if (h > 13.5) out.set(0x49603a); }
  else if (h > 5.4) mix(sand, splash, smooth(0.62, 0.35, n));
  else if (h > 3.2) mix(high, splash, smooth(3.8, 5.6, h) + (n - 0.5));
  else if (h > 0.7) { mix(high, mid, smooth(3.2, 2.0, h)); if (n > 0.52) out.lerp(C(0x6f8a2f), (n - 0.52) * 3); }
  else { mix(mid, low, smooth(0.9, -0.2, h)); if (n > 0.55) out.lerp(C(0xc76f86), Math.min(1, (n - 0.55) * 4)); }
  out.multiplyScalar(0.86 + m * 0.3);
  return out;
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });
const mesh = (geo, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); return m; };

/** Merge a group's meshes per material, so hundreds of animals stay cheap to draw. */
function bake(group) {
  group.updateMatrixWorld(true);
  const byMat = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    g.deleteAttribute('uv');
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [material, geos] of byMat) { const m = new THREE.Mesh(mergeGeometries(geos), material); m.castShadow = true; out.add(m); }
  return out;
}

// ---------- procedural animals (each returns a group about 1 unit across, sitting on y = 0) ----------
const sphere = new THREE.SphereGeometry(1, 14, 10);
const cone = new THREE.ConeGeometry(1, 1, 12);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
function blob(material, sx, sy, sz, x = 0, y = 0, z = 0) { const m = mesh(sphere, material, x, y, z); m.scale.set(sx, sy, sz); return m; }
function rod(material, from, to, r) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), d = b.clone().sub(a);
  const m = mesh(cyl, material); m.scale.set(r, d.length(), r); m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m;
}
const M = {
  periwinkle: mat(0x2d2a33), limpet: mat(0xc9a878), ridge: mat(0x7d6446), barnacle: mat(0xe9e4d8), dark: mat(0x33302c),
  turban: mat(0x1d1822, { roughness: 0.3 }), shell: mat(0xd3b58f), crab: mat(0xe2672c), aggr: mat(0x8fbf7a), tip: mat(0xf08bb4),
  mussel: mat(0x1f2f52, { roughness: 0.25, metalness: 0.2 }), fish: mat(0xa8884d), eye: mat(0x111111), ochre: mat(0xf2782b), purple: mat(0x8b3fae), dots: mat(0xfff1d6),
  green: mat(0x2fd49a, { emissive: 0x0c4a38 }), greenDk: mat(0x1d8f6d), kelp: mat(0x8a7a24), urchin: mat(0x7b34c9, { emissive: 0x24094a }),
  lemon: mat(0xffd426, { emissive: 0x4a3600 }), seal: mat(0x8d8a86, { roughness: 0.45 }), sealDk: mat(0x55514e),
};
const maker = {
  periwinkle(r) { const g = new THREE.Group(); for (let i = 0; i < 5; i++) { const x = (r() - 0.5) * 1.4, z = (r() - 0.5) * 1.4; g.add(blob(M.periwinkle, 0.17, 0.15, 0.17, x, 0.1, z)); const c = mesh(cone, M.periwinkle, x, 0.27, z); c.scale.set(0.11, 0.2, 0.11); g.add(c); } return g; },
  limpet(r) { const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const x = (r() - 0.5) * 1.3, z = (r() - 0.5) * 1.3; const c = mesh(cone, M.limpet, x, 0.1, z); c.scale.set(0.3, 0.2, 0.3); g.add(c); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; g.add(rod(M.ridge, [x, 0.2, z], [x + Math.cos(a) * 0.28, 0.03, z + Math.sin(a) * 0.28], 0.018)); } } return g; },
  barnacle(r) { const g = new THREE.Group(), geo = new THREE.CylinderGeometry(0.55, 1, 1, 8); for (let i = 0; i < 14; i++) { const x = (r() - 0.5) * 1.5, z = (r() - 0.5) * 1.5, s = 0.1 + r() * 0.08; const b = mesh(geo, M.barnacle, x, s * 0.6, z); b.scale.set(s, s * 1.3, s); g.add(b); g.add(blob(M.dark, s * 0.35, 0.02, s * 0.2, x, s * 1.27, z)); } return g; },
  turban(r) { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const x = (r() - 0.5) * 1.3, z = (r() - 0.5) * 1.3; g.add(blob(M.turban, 0.3, 0.24, 0.3, x, 0.2, z), blob(M.turban, 0.2, 0.17, 0.2, x + 0.04, 0.4, z), blob(M.turban, 0.11, 0.1, 0.11, x + 0.07, 0.53, z)); } return g; },
  hermit() { const g = new THREE.Group(); g.add(blob(M.shell, 0.4, 0.36, 0.4, -0.12, 0.38, 0), blob(M.shell, 0.24, 0.2, 0.24, -0.38, 0.55, 0)); g.add(blob(M.crab, 0.22, 0.14, 0.2, 0.28, 0.18, 0)); for (const s of [-1, 1]) { g.add(blob(M.crab, 0.18, 0.1, 0.11, 0.62, 0.16, s * 0.24)); for (let k = 0; k < 2; k++) g.add(rod(M.crab, [0.2, 0.2, s * 0.12], [0.25 + k * 0.28, 0.02, s * (0.62 - k * 0.1)], 0.035)); g.add(rod(M.crab, [0.38, 0.25, s * 0.08], [0.5, 0.5, s * 0.12], 0.02), blob(M.eye, 0.045, 0.045, 0.045, 0.5, 0.52, s * 0.12)); } return g; },
  aggregating(r) { const g = new THREE.Group(); for (let i = 0; i < 5; i++) { const x = (r() - 0.5) * 1.4, z = (r() - 0.5) * 1.4; g.add(blob(M.aggr, 0.26, 0.16, 0.26, x, 0.12, z)); for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283; g.add(rod(M.aggr, [x, 0.22, z], [x + Math.cos(a) * 0.36, 0.3, z + Math.sin(a) * 0.36], 0.028), blob(M.tip, 0.045, 0.045, 0.045, x + Math.cos(a) * 0.36, 0.3, z + Math.sin(a) * 0.36)); } } return g; },
  mussel(r) { const g = new THREE.Group(); for (let i = 0; i < 22; i++) { const m = blob(M.mussel, 0.13, 0.34, 0.1, (r() - 0.5) * 1.6, 0.18, (r() - 0.5) * 1.2); m.rotation.set((r() - 0.5) * 1.2, r() * 3, (r() - 0.5) * 1.2); g.add(m); } return g; },
  sculpin() { const g = new THREE.Group(); g.add(blob(M.fish, 0.55, 0.17, 0.2, 0, 0.2, 0), blob(M.fish, 0.27, 0.2, 0.26, 0.38, 0.22, 0)); const tail = mesh(cone, M.fish, -0.68, 0.2, 0); tail.scale.set(0.2, 0.3, 0.05); tail.rotation.z = -Math.PI / 2; g.add(tail); for (const s of [-1, 1]) { const f = blob(M.fish, 0.2, 0.03, 0.17, 0.15, 0.17, s * 0.3); f.rotation.y = s * 0.6; g.add(f, blob(M.eye, 0.06, 0.06, 0.06, 0.55, 0.34, s * 0.13)); } return g; },
  ochre(r) { const g = new THREE.Group(), m = r() > 0.45 ? M.ochre : M.purple; for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; for (let j = 0; j < 7; j++) { const d = 0.12 + j * 0.14, rr = 0.2 - j * 0.022; g.add(blob(m, rr, rr * 0.6, rr, Math.cos(a) * d, 0.14 - j * 0.011, Math.sin(a) * d)); if (j % 2) g.add(blob(M.dots, 0.03, 0.03, 0.03, Math.cos(a) * d, 0.14 - j * 0.011 + rr * 0.6, Math.sin(a) * d)); } } g.add(blob(m, 0.27, 0.17, 0.27, 0, 0.15, 0)); return g; },
  green(r) { const g = new THREE.Group(); const body = mesh(cyl, M.greenDk, 0, 0.2, 0); body.scale.set(0.42, 0.4, 0.42); g.add(body, blob(M.greenDk, 0.4, 0.12, 0.4, 0, 0.42, 0)); for (let k = 0; k < 34; k++) { const a = k * 2.4, rad = 0.3 + (k % 3) * 0.08, out = rad + 0.34 + r() * 0.12, y = 0.5 + (2 - (k % 3)) * 0.1; g.add(rod(M.green, [Math.cos(a) * rad, 0.42, Math.sin(a) * rad], [Math.cos(a) * out, y, Math.sin(a) * out], 0.045), blob(M.green, 0.065, 0.065, 0.065, Math.cos(a) * out, y, Math.sin(a) * out)); } return g; },
  kelpcrab() { const g = new THREE.Group(); g.add(blob(M.kelp, 0.36, 0.15, 0.3, 0, 0.36, 0)); for (const s of [-1, 1]) { for (let k = 0; k < 4; k++) { const x = -0.24 + k * 0.16, kx = x * 2.2; g.add(rod(M.kelp, [x, 0.36, s * 0.2], [kx, 0.56, s * 0.58], 0.035), rod(M.kelp, [kx, 0.56, s * 0.58], [kx * 1.25, 0.02, s * 0.9], 0.025)); } g.add(rod(M.kelp, [0.28, 0.36, s * 0.14], [0.68, 0.3, s * 0.34], 0.055), blob(M.kelp, 0.14, 0.08, 0.1, 0.76, 0.28, s * 0.34), blob(M.eye, 0.045, 0.045, 0.045, 0.33, 0.49, s * 0.09)); } return g; },
  urchin() { const g = new THREE.Group(); g.add(blob(M.urchin, 0.32, 0.27, 0.32, 0, 0.27, 0)); for (let k = 0; k < 90; k++) { const y = 1 - (k / 89) * 1.5, rr = Math.sqrt(Math.max(0, 1 - y * y)), a = k * 2.399; g.add(rod(M.urchin, [0, 0.27, 0], [Math.cos(a) * rr * 0.62, 0.27 + y * 0.55, Math.sin(a) * rr * 0.62], 0.016)); } return g; },
  lemon() { const g = new THREE.Group(); g.add(blob(M.lemon, 0.62, 0.2, 0.36, 0, 0.2, 0)); for (let k = 0; k < 28; k++) g.add(blob(M.lemon, 0.055, 0.05, 0.055, ((k % 7) - 3) * 0.14, 0.37 - Math.abs((k % 7) - 3) * 0.02, (Math.floor(k / 7) - 1.5) * 0.14)); for (const s of [-1, 1]) g.add(rod(M.lemon, [0.38, 0.3, s * 0.12], [0.5, 0.58, s * 0.16], 0.04)); for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283; g.add(rod(M.dots, [-0.4, 0.32, 0], [-0.4 + Math.cos(a) * 0.16, 0.52, Math.sin(a) * 0.16], 0.025)); } return g; },
};
function seal(s) {
  const g = new THREE.Group();
  g.add(blob(M.seal, 1.15 * s, 0.4 * s, 0.46 * s, 0, 0.36 * s, 0), blob(M.seal, 0.36 * s, 0.34 * s, 0.34 * s, 1.08 * s, 0.68 * s, 0), blob(M.sealDk, 0.17 * s, 0.13 * s, 0.17 * s, 1.38 * s, 0.63 * s, 0));
  for (const k of [-1, 1]) g.add(blob(M.eye, 0.055 * s, 0.065 * s, 0.055 * s, 1.31 * s, 0.8 * s, k * 0.18 * s), blob(M.sealDk, 0.34 * s, 0.07 * s, 0.2 * s, -1.2 * s, 0.2 * s, k * 0.2 * s), blob(M.seal, 0.28 * s, 0.08 * s, 0.14 * s, 0.5 * s, 0.13 * s, k * 0.45 * s));
  return g;
}

export function createReef(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfe0e4, 55, 120);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 300);
  const rand = rng(7);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: C(0x3d7ea6) }, horizon: { value: C(0xf4dcc0) } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying vec3 p; void main(){ float h = clamp(normalize(p).y*3.0,0.0,1.0); gl_FragColor = vec4(mix(horizon, top, pow(h,0.7)),1.0);\n#include <colorspace_fragment>\n }',
  }));
  scene.add(sky);
  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6b5238, 1.15);
  const sunLight = new THREE.DirectionalLight(0xffdcae, 2.6);
  sunLight.position.set(-18, 20, 14);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  Object.assign(sunLight.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 80 });
  sunLight.shadow.bias = -0.002;
  scene.add(hemi, sunLight);

  const uniforms = { uLevel: { value: 0 }, uTime: { value: 0 }, uLight: { value: 1 } };

  // terrain
  const terrain = new THREE.PlaneGeometry(W, D, 300, 230).rotateX(-Math.PI / 2);
  const pos = terrain.attributes.position, col = new Float32Array(pos.count * 3), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = reefHeight(x, z);
    pos.setY(i, h * FT);
    rockColor(x, z, h, tmp).toArray(col, i * 3);
  }
  terrain.setAttribute('color', new THREE.BufferAttribute(col, 3));
  terrain.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  terrainMat.onBeforeCompile = (s) => { // freshly drained rock looks dark and glossy
    s.uniforms.uLevel = uniforms.uLevel;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvY = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY; uniform float uLevel;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat wet = 1.0 - smoothstep(0.0, 0.7, vY - uLevel); diffuseColor.rgb *= 1.0 - 0.32*wet;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.35, wet);');
  };
  const ground = new THREE.Mesh(terrain, terrainMat);
  ground.receiveShadow = true; ground.castShadow = true;
  scene.add(ground);

  // loose boulders and cobbles
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0, p = rockGeo.attributes.position; i < p.count; i++) { const k = 0.75 + 0.5 * hash(Math.round(p.getX(i) * 50), Math.round(p.getY(i) * 50 + p.getZ(i) * 90)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); }
  rockGeo.computeVertexNormals();
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), 420);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < rocks.count; i++) {
    const x = (rand() - 0.5) * W, z = -12.5 + rand() * 26, h = reefHeight(x, z), s = 0.09 + rand() ** 3 * 0.65;
    dummy.position.set(x, h * FT + s * 0.15, z); dummy.scale.set(s, s * 0.65, s); dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3); dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix); rocks.setColorAt(i, rockColor(x, z, h, tmp).multiplyScalar(0.95));
  }
  rocks.castShadow = true; rocks.receiveShadow = true; scene.add(rocks);

  // seaweed and surfgrass, swaying in the vertex shader
  const blade = new THREE.PlaneGeometry(0.14, 1, 1, 6).translate(0, 0.5, 0);
  for (let i = 0, p = blade.attributes.position; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y * 0.8)); p.setZ(i, y * y * 0.35); }
  blade.computeVertexNormals();
  for (const [lo, hi, color, count, len] of [[-1.4, 0.2, 0x4f9a35, 1100, 0.95], [0.4, 1.9, 0x86a832, 600, 0.45], [2.4, 4.2, 0x8a6d2a, 450, 0.5]]) {
    const m = new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.5 });
    m.onBeforeCompile = (s) => { s.uniforms.uTime = uniforms.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat ph = instanceMatrix[3].x*0.7 + instanceMatrix[3].z; transformed.x += sin(uTime*1.3 + ph)*0.22*position.y*position.y;'); };
    const weeds = new THREE.InstancedMesh(blade, m, count);
    let n = 0;
    for (let tries = 0; tries < 60000 && n < count; tries++) {
      const cx = (rand() - 0.5) * W, cz = -9 + rand() * 24;
      const hc = reefHeight(cx, cz);
      if (hc < lo || hc > hi) continue;
      for (let k = 0; k < 14 && n < count; k++) {
        const x = cx + (rand() - 0.5) * 0.9, z = cz + (rand() - 0.5) * 0.9;
        dummy.position.set(x, reefHeight(x, z) * FT - 0.03, z); dummy.rotation.set((rand() - 0.5) * 0.9, rand() * 6.3, (rand() - 0.5) * 0.9); dummy.scale.setScalar(len * (0.6 + rand() * 0.7)); dummy.updateMatrix();
        weeds.setMatrixAt(n++, dummy.matrix);
      }
    }
    weeds.count = n; scene.add(weeds);
  }

  // animals: placed where the rock height equals their band, so the water line and the species list always agree
  const SIZE = { periwinkle: 0.9, limpet: 0.9, barnacle: 0.85, turban: 0.95, hermit: 1.0, aggregating: 0.95, mussel: 1.05, sculpin: 0.9, ochre: 1.2, green: 1.1, kelpcrab: 0.95, urchin: 1.0, lemon: 1.0 };
  const critters = [];
  const taken = [];
  const normal = new THREE.Vector3();
  for (const sp of SPECIES) {
    const group = new THREE.Group(), spots = [];
    for (let tries = 0; tries < 90000 && spots.length < sp.n; tries++) {
      const x = (rand() - 0.5) * (W - 9), z = -10.5 + rand() * 23.5, h = reefHeight(x, z);
      if (Math.abs(h - sp.ft) > 0.14) continue;
      if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < (tries < 45000 ? 1.5 : 0.8))) continue;
      taken.push([x, z]); spots.push([x, h, z]);
    }
    for (const [x, h, z] of spots) {
      const a = maker[sp.key](rand);
      normal.set((reefHeight(x - 0.3, z) - reefHeight(x + 0.3, z)) * FT, 0.6, (reefHeight(x, z - 0.3) - reefHeight(x, z + 0.3)) * FT).normalize();
      const holder = new THREE.Group();
      holder.position.set(x, h * FT, z); holder.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      a.rotation.y = rand() * 6.3; a.scale.setScalar(SIZE[sp.key] * (0.8 + rand() * 0.35));
      holder.add(a); group.add(holder);
    }
    const baked = bake(group);
    baked.userData.key = sp.key;
    scene.add(baked);
    // label anchor: the spot nearest the front-centre of the view
    const anchor = spots.slice().sort((p, q) => Math.abs(p[0]) - Math.abs(q[0]))[0] ?? [0, sp.ft, 0];
    critters.push({ sp, group: baked, spots, anchor: new THREE.Vector3(anchor[0], anchor[1] * FT + 0.55, anchor[2]) });
  }

  // harbor seals on an outer ledge
  const seals = new THREE.Group();
  for (const [x, z, s, r] of [[17, 8.6, 1.25, 2.6], [14.6, 10.2, 0.95, 3.6], [18.6, 11.4, 1.05, 1.8]]) {
    const rock = mesh(rockGeo, mat(0x5b4c3c, { flatShading: true }), x, 1.0 * FT - 0.45, z); rock.scale.set(2.3 * s, 0.9, 1.7 * s); seals.add(rock);
    const a = seal(s); a.position.set(x, 1.0 * FT + 0.22, z); a.rotation.y = r; seals.add(a);
  }
  scene.add(bake(seals));

  // gulls
  const gulls = [];
  const wingGeo = new THREE.BufferGeometry(); // swept, pointed wing
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.14, 0.5, 0, -0.16, 0, 0, 0.14, 0.5, 0, -0.16, 0.45, 0, 0.04, 0, 0, 0.14, 0.5, 0, -0.16, 1.05, 0, 0.18, 0.45, 0, 0.04], 3));
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xf7f4ee, side: THREE.DoubleSide });
    const l = mesh(wingGeo, m), r = mesh(wingGeo, m); r.rotation.y = Math.PI; g.add(l, r); g.userData = { l, r, phase: rand() * 6, rad: 8 + rand() * 12, y: 8 + rand() * 4, speed: 0.07 + rand() * 0.05 };
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), m); body.scale.set(0.8, 0.7, 2.1); g.add(body);
    scene.add(g); gulls.push(g);
  }

  // water: depth-aware colour and foam, driven by a height map of the same terrain
  const HW = 512, HH = 400, HMIN = -6, HSPAN = 22;
  const data = new Uint8Array(HW * HH);
  for (let j = 0; j < HH; j++) for (let i = 0; i < HW; i++) {
    const h = reefHeight((i / (HW - 1) - 0.5) * W, (j / (HH - 1) - 0.5) * D);
    data[j * HW + i] = Math.round(Math.min(1, Math.max(0, (h - HMIN) / HSPAN)) * 255);
  }
  const heightTex = new THREE.DataTexture(data, HW, HH, THREE.RedFormat);
  heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter; heightTex.unpackAlignment = 1; heightTex.needsUpdate = true;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(180, 110, 220, 150).rotateX(-Math.PI / 2).translate(0, 0, 38), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...uniforms, uMap: { value: heightTex } },
    vertexShader: `uniform float uLevel, uTime; varying vec3 w;
      void main(){ vec3 p = position; w = (modelMatrix*vec4(p,1.0)).xyz;
        p.y = uLevel + 0.035*sin(w.x*1.1+uTime*1.4) + 0.03*sin(w.z*1.7-uTime*1.9) + 0.09*sin(w.z*0.5-uTime*1.1)*smoothstep(8.0,24.0,w.z);
        w.y = p.y; gl_Position = projectionMatrix*viewMatrix*vec4(w.x,p.y,w.z,1.0); }`,
    fragmentShader: `uniform float uLevel, uTime, uLight; uniform sampler2D uMap; varying vec3 w;
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        float a=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5453), b=fract(sin(dot(i+vec2(1,0),vec2(127.1,311.7)))*43758.5453),
              c=fract(sin(dot(i+vec2(0,1),vec2(127.1,311.7)))*43758.5453), d=fract(sin(dot(i+vec2(1,1),vec2(127.1,311.7)))*43758.5453);
        return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
      void main(){
        vec2 uv = vec2(w.x/${W.toFixed(1)}+0.5, w.z/${D.toFixed(1)}+0.5);
        bool inside = uv.x>0.0 && uv.x<1.0 && uv.y>0.0 && uv.y<1.0;
        if (w.z < -12.0 && !inside) discard;
        float h = inside ? texture2D(uMap, uv).r*${HSPAN.toFixed(1)}${HMIN.toFixed(1)} : -4.0;
        float depth = uLevel/${FT} - h;
        if (depth <= 0.0) discard;
        vec3 col = mix(vec3(0.20,0.66,0.64), vec3(0.015,0.17,0.30), smoothstep(0.05,3.2,depth));
        float s1 = n2(w.xz*1.3 + vec2(uTime*0.35, uTime*0.2)), s2 = n2(w.xz*2.9 - vec2(uTime*0.5, uTime*0.1));
        col += vec3(0.55,0.62,0.62) * pow(s1*s2, 3.0) * 1.4;
        float edge = 1.0 - smoothstep(0.0, 0.42, depth + (s2-0.5)*0.22);
        float ring = smoothstep(0.7,1.0, sin(depth*16.0 - uTime*2.2 + s1*5.0)) * (1.0 - smoothstep(0.1,0.9,depth));
        float foam = clamp(edge*(0.55+0.6*s2) + ring*0.35, 0.0, 1.0);
        col = mix(col, vec3(0.96,0.98,0.96), foam);
        float alpha = max(mix(0.66, 0.95, smoothstep(0.0,1.5,depth)), foam);
        float far = smoothstep(45.0, 100.0, w.z);
        col = mix(col*uLight, vec3(0.80,0.86,0.86)*uLight, far);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  }));
  water.frustumCulled = false; water.renderOrder = 2;
  scene.add(water);

  // water left behind in the tide pools
  const poolMat = new THREE.MeshStandardMaterial({ color: 0x3fb7b0, transparent: true, opacity: 0.55, roughness: 0.08, metalness: 0.15, depthWrite: false });
  const pools = POOLS.map(([x, z, r]) => {
    let rim = Infinity;
    for (let a = 0; a < 6.28; a += 0.2) rim = Math.min(rim, reefHeight(x + Math.cos(a) * r * 0.95, z + Math.sin(a) * r * 0.83));
    const surface = rim - 0.12;
    // build the surface only over cells that are really below it, so it follows the pool's shape
    const g = new THREE.PlaneGeometry(r * 2.4, r * 2.2, 60, 56).rotateX(-Math.PI / 2).translate(x, 0, z).toNonIndexed();
    const p = g.attributes.position, keep = [];
    for (let i = 0; i < p.count; i += 3) {
      const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
      if (reefHeight(cx, cz) < surface && Math.hypot(cx - x, (cz - z) * 1.15) < r * 1.05) for (let k = 0; k < 3; k++) keep.push(p.getX(i + k), surface * FT, p.getZ(i + k));
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); pg.computeVertexNormals();
    const m = new THREE.Mesh(pg, poolMat); m.userData.surface = surface; scene.add(m); return m;
  });

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false; controls.enableDamping = false;
  controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.25; controls.minAzimuthAngle = -0.75; controls.maxAzimuthAngle = 0.75;
  controls.target.set(0, 0.2, 1.5);
  let baseDist = 36;
  controls.minDistance = 14; controls.maxDistance = 70;

  const view = { az: 0.12, polar: 0.93, dist: 1, target: new THREE.Vector3(0, 0.6, 1.0) };
  function place() {
    const d = baseDist * view.dist;
    camera.position.set(view.target.x + d * Math.sin(view.polar) * Math.sin(view.az), view.target.y + d * Math.cos(view.polar), view.target.z + d * Math.sin(view.polar) * Math.cos(view.az));
    controls.target.copy(view.target); camera.lookAt(view.target); controls.update();
  }

  let level = 0, shown = null, width = 1, height = 1;
  const ray = new THREE.Raycaster();
  return {
    camera, controls, critters,
    resize(w, h, dpr) {
      width = w; height = h;
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      baseDist = w / h < 1 ? 33 + (1 - w / h) * 24 : 36;
      place();
    },
    /** Move the camera (used on load and by the demo recorder). */
    setView(v) { Object.assign(view, v); if (v.target) view.target = new THREE.Vector3(...v.target); place(); },
    setLevel(ft) { level = ft; },
    snap() { shown = level; },
    setDaylight(day, warm) {
      uniforms.uLight.value = 0.28 + 0.72 * day;
      for (const g of gulls) g.userData.l.material.color.set(0xf7f4ee).multiplyScalar(0.12 + 0.88 * day);
      hemi.intensity = 0.35 + 0.85 * day; sunLight.intensity = 0.25 + 2.4 * day;
      sunLight.color.set(0xffffff).lerp(C(0xff9d4d), warm).lerp(C(0x8fa8ff), 1 - day);
      sky.material.uniforms.top.value.set(0x0d1b33).lerp(C(0x3d7ea6), day);
      sky.material.uniforms.horizon.value.set(0x34405c).lerp(C(0xdfeaea).lerp(C(0xffc58f), warm), day);
      scene.fog.color.copy(sky.material.uniforms.horizon.value);
    },
    render(time, dt) {
      shown = shown === null ? level : shown + (level - shown) * Math.min(1, dt * 5);
      uniforms.uTime.value = time; uniforms.uLevel.value = shown * FT;
      for (const p of pools) p.visible = shown < p.userData.surface;
      for (const g of gulls) {
        const u = g.userData, a = time * u.speed + u.phase;
        g.position.set(Math.cos(a) * u.rad, u.y + Math.sin(a * 3) * 0.4, Math.sin(a) * u.rad * 0.5 + 2);
        g.rotation.y = -a; const flap = Math.sin(time * 5 + u.phase) * 0.45; u.l.rotation.z = flap; u.r.rotation.z = flap;
      }
      renderer.render(scene, camera);
      return shown;
    },
    /** Screen position (CSS px) of each species' label anchor. */
    anchors() {
      const v = new THREE.Vector3();
      return critters.map((c) => { v.copy(c.anchor).project(camera); return { sp: c.sp, x: (v.x + 1) / 2 * width, y: (1 - v.y) / 2 * height, front: v.z < 1 }; });
    },
    pick(x, y) {
      ray.setFromCamera(new THREE.Vector2(x / width * 2 - 1, 1 - y / height * 2), camera);
      const hit = ray.intersectObjects(critters.map((c) => c.group), true)[0];
      return hit ? critters.find((c) => c.group === hit.object.parent)?.sp : null;
    },
    counts: () => Object.fromEntries(critters.map((c) => [c.sp.key, c.spots.length])),
  };
}
