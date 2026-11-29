// Il mondo 3D: terra-discarica fino all'orizzonte che rinasce attorno a Bidino, filtro a pastello, Bidino nitido.
import * as THREE from 'three';

THREE.ColorManagement.enabled = false;
const PI = Math.PI;

// ---------- random & helpers ----------
let seed = 7;
const rng = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const R = (a: number, b: number) => a + (b - a) * rng();
const pick = <T,>(a: T[]) => a[Math.floor(rng() * a.length)];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const noise2 = (x: number, z: number) => Math.sin(x * 1.3 + z * 0.7) * 0.5 + Math.sin(x * 0.5 - z * 1.7) * 0.5;
const CR = 30; // raggio ripulito a fine regione
const dAt = (x: number, z: number) => Math.max(0.04, 0.04 + 0.85 * (Math.hypot(x, z) / CR) + 0.05 * noise2(x * 0.5, z * 0.5));
const inDisk = (rMin: number, rMax: number): [number, number] => {
  const r = Math.sqrt(R((rMin * rMin) / (rMax * rMax), 1)) * rMax,
    a = R(0, PI * 2);
  return [Math.cos(a) * r, Math.sin(a) * r];
};
/** Valore di c all'inizio di una regione: il cerchio della regione precedente è già rinato. */
export const C_START = 0.45;

// ---------- palette (sporco → tramonto → rinato) ----------
const K = (a: number, b: number, c: number) => [new THREE.Color(a), new THREE.Color(b), new THREE.Color(c)];
const k3 = (arr: THREE.Color[], x: number, out: THREE.Color) =>
  x < 0.5 ? out.copy(arr[0]).lerp(arr[1], x * 2) : out.copy(arr[1]).lerp(arr[2], (x - 0.5) * 2);
const PAL = {
  skyTop: K(0x2c2234, 0x24306e, 0x0e1440),
  skyBot: K(0xb87038, 0xe0867a, 0x2e3f92),
  hemiS: K(0xf2b878, 0xffc4b8, 0x9ab0ff),
  hemiG: K(0x43363c, 0x4a3a48, 0x2a3a3a),
  sun: K(0xffb070, 0xffbca8, 0xb4c0ff),
  vig: K(0x1a1218, 0x1a1840, 0x060a20),
};

// ---------- materials & geometries ----------
const M = (c: number, o: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color: c, ...o });
const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = true) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
};
const mats = {
  bottle: [M(0xa8d8f0), M(0x9be0b8), M(0xdce8f8), M(0x7fb0e8)],
  cap: [M(0x3a6ad8), M(0x2f9a4a), M(0xe04a3a)],
  bag: [M(0xf2eee6), M(0xe8e0f0), M(0xd8e8e0)],
  tyre: M(0x2c2a32),
  rust: [M(0x9a4a2a), M(0xb8602e), M(0x7a3a22)],
  cloth: [M(0xd8443a), M(0x8a4ab8), M(0x2f8a8a), M(0xf0c040), M(0x4a6ad0), M(0xe87aa8), M(0x6ab04a)],
  white: M(0xe8e2d4),
  dark: M(0x2a2a34),
  can: [M(0xd8d0c8), M(0xc84a3a)],
};
const G = {
  bottle: new THREE.CylinderGeometry(0.12, 0.12, 0.5, 8),
  neck: new THREE.CylinderGeometry(0.05, 0.12, 0.15, 8),
  cap: new THREE.CylinderGeometry(0.055, 0.055, 0.07, 8),
  blob: new THREE.SphereGeometry(0.3, 7, 5),
  tyre: new THREE.TorusGeometry(0.38, 0.15, 6, 14),
  beam: new THREE.BoxGeometry(1.6, 0.16, 0.2),
  barrel: new THREE.CylinderGeometry(0.33, 0.33, 0.85, 10),
  cloth: new THREE.SphereGeometry(0.45, 6, 4),
  box: new THREE.BoxGeometry(0.85, 0.85, 0.8),
  door: new THREE.CylinderGeometry(0.26, 0.26, 0.05, 14),
  gear: new THREE.CylinderGeometry(0.38, 0.38, 0.1, 8),
  can: new THREE.CylinderGeometry(0.09, 0.09, 0.22, 8),
  sphere: new THREE.SphereGeometry(1, 14, 10),
};
type Maker = () => THREE.Group;
const make: Record<string, Maker> = {
  bottle() {
    const g = new THREE.Group(), i = new THREE.Group(), m = pick(mats.bottle);
    i.add(mesh(G.bottle, m));
    const n = mesh(G.neck, m);
    n.position.y = 0.325;
    i.add(n);
    const c = mesh(G.cap, pick(mats.cap));
    c.position.y = 0.43;
    i.add(c);
    i.rotation.z = PI / 2;
    i.position.y = 0.12;
    g.add(i);
    return g;
  },
  bag() {
    const g = new THREE.Group(), b = mesh(G.blob, pick(mats.bag));
    b.scale.set(1, 0.62, 0.9);
    b.position.y = 0.17;
    g.add(b);
    return g;
  },
  tyre() {
    const g = new THREE.Group(), t = mesh(G.tyre, mats.tyre);
    t.rotation.x = PI / 2;
    t.position.y = 0.15;
    g.add(t);
    return g;
  },
  beam() {
    const g = new THREE.Group(), b = mesh(G.beam, pick(mats.rust));
    b.position.y = 0.09;
    g.add(b);
    return g;
  },
  barrel() {
    const g = new THREE.Group(), b = mesh(G.barrel, pick(mats.rust));
    if (rng() < 0.6) {
      b.rotation.z = PI / 2;
      b.position.y = 0.33;
    } else b.position.y = 0.43;
    g.add(b);
    return g;
  },
  cloth() {
    const g = new THREE.Group(), c = mesh(G.cloth, pick(mats.cloth));
    c.scale.set(1, 0.26, 0.8);
    c.rotation.y = R(0, 3);
    c.position.y = 0.1;
    g.add(c);
    return g;
  },
  machine() {
    const g = new THREE.Group(), b = mesh(G.box, mats.white);
    b.position.y = 0.43;
    g.add(b);
    const d = mesh(G.door, mats.dark, false);
    d.rotation.x = PI / 2;
    d.position.set(0, 0.43, 0.41);
    g.add(d);
    return g;
  },
  gear() {
    const g = new THREE.Group(), b = mesh(G.gear, pick(mats.rust));
    b.position.y = 0.05;
    g.add(b);
    return g;
  },
  can() {
    const g = new THREE.Group(), b = mesh(G.can, pick(mats.can));
    b.rotation.z = PI / 2;
    b.position.y = 0.09;
    g.add(b);
    return g;
  },
};
const PILES = [
  { kinds: ['bottle', 'bottle', 'bottle', 'bag', 'bag', 'can'], mound: 0x9aaabc },
  { kinds: ['beam', 'beam', 'gear', 'barrel', 'can'], mound: 0x6a4434 },
  { kinds: ['cloth'], mound: 0x7a6280 },
  { kinds: ['tyre', 'tyre', 'machine', 'barrel', 'bag', 'bottle', 'cloth'], mound: 0x5a5458 },
];
const SINGLES = ['bottle', 'bottle', 'bag', 'tyre', 'beam', 'barrel', 'cloth', 'cloth', 'machine', 'gear', 'can', 'can'];

function makeFactory() {
  const g = new THREE.Group();
  const chimneys: THREE.Vector3[] = [];
  const b = mesh(new THREE.BoxGeometry(2.6, 1.5, 1.8), M(0x8a8090));
  b.position.y = 0.75;
  g.add(b);
  const roof = mesh(new THREE.BoxGeometry(2.8, 0.14, 2), M(0x5a5262));
  roof.position.y = 1.55;
  g.add(roof);
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffb24a });
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.3), winMat);
    w.position.set(-0.9 + i * 0.6, 0.95, 0.91);
    g.add(w);
  }
  const red = M(0xd8483a);
  ([[-0.7, -0.35], [0.65, -0.25]] as const).forEach(([x, z], n) => {
    const hgt = n ? 2.6 : 3.2;
    const ch = mesh(new THREE.CylinderGeometry(0.2, 0.28, hgt, 10), M(0xe8e0d8));
    ch.position.set(x, hgt / 2, z);
    g.add(ch);
    [0.55, 0.85].forEach((f) => {
      const band = mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.22, 10), red);
      band.position.set(x, hgt * f, z);
      g.add(band);
    });
    chimneys.push(new THREE.Vector3(x, hgt + 0.1, z));
  });
  return { g, chimneys };
}

// ---------- robots ----------
type Bot = { g: THREE.Group; up: THREE.Group; arms: THREE.Group[]; wheel: THREE.Mesh; extras: Record<string, THREE.Object3D> };
function makeRobot(body = 0xe9b13a, lidC = 0xc8902c): Bot {
  const g = new THREE.Group(), up = new THREE.Group();
  g.add(up);
  const yellow = M(body), metal = M(0xb8a888), dark = M(0x2a2630);
  const b = mesh(new THREE.CylinderGeometry(0.5, 0.4, 0.85, 20), yellow);
  b.position.y = 0.78;
  up.add(b);
  const rim = mesh(new THREE.TorusGeometry(0.5, 0.05, 6, 20), M(lidC));
  rim.rotation.x = PI / 2;
  rim.position.y = 1.2;
  up.add(rim);
  const lid = mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.07, 20), M(lidC));
  lid.position.y = 1.21;
  up.add(lid);
  const ring = mesh(new THREE.TorusGeometry(0.2, 0.045, 6, 18), M(0x6a4a2a));
  ring.position.set(0, 0.86, 0.46);
  ring.rotation.x = -0.12;
  up.add(ring);
  const eye = new THREE.Mesh(new THREE.CircleGeometry(0.19, 18), new THREE.MeshBasicMaterial({ color: 0xffdc8a }));
  eye.position.set(0, 0.86, 0.47);
  eye.rotation.x = -0.12;
  up.add(eye);
  const ant = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.42, 5), dark);
  ant.position.set(0.18, 1.44, -0.06);
  up.add(ant);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3a2a }));
  bulb.position.set(0.18, 1.68, -0.06);
  up.add(bulb);
  const arms = [-1, 1].map((s) => {
    const sh = mesh(new THREE.SphereGeometry(0.07, 8, 6), metal);
    sh.position.set(s * 0.47, 0.86, 0.02);
    up.add(sh);
    const arm = new THREE.Group();
    arm.position.copy(sh.position);
    arm.rotation.z = s * 0.35;
    up.add(arm);
    const a = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 6), metal);
    a.position.y = -0.23;
    arm.add(a);
    [-1, 1].forEach((k) => {
      const c = mesh(new THREE.BoxGeometry(0.035, 0.13, 0.035), metal);
      c.position.set(k * 0.045, -0.5, 0);
      c.rotation.z = k * 0.35;
      arm.add(c);
    });
    return arm;
  });
  const wheel = mesh(new THREE.SphereGeometry(0.2, 12, 8), dark);
  wheel.position.y = 0.2;
  g.add(wheel);
  const fork = mesh(new THREE.BoxGeometry(0.5, 0.08, 0.12), metal);
  fork.position.y = 0.38;
  g.add(fork);
  return { g, up, arms, wheel, extras: {} };
}
function addBidinoExtras(bot: Bot) {
  const leaf = M(0x7cd04a);
  const sprout = new THREE.Group();
  const st = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 5), leaf);
  st.position.y = 0.1;
  sprout.add(st);
  [-1, 1].forEach((s) => {
    const l = mesh(new THREE.SphereGeometry(0.07, 8, 6), leaf);
    l.scale.set(1.4, 0.35, 0.8);
    l.position.set(s * 0.08, 0.2, 0);
    l.rotation.z = s * 0.4;
    sprout.add(l);
  });
  sprout.position.set(-0.12, 1.24, 0.05);
  bot.up.add(sprout);
  bot.extras.sprout = sprout;
  const solar = new THREE.Group();
  const panel = mesh(new THREE.BoxGeometry(0.62, 0.03, 0.42), M(0x2a3a8a, { emissive: 0x0a1030 }));
  panel.position.set(0, 0.25, 0);
  solar.add(panel);
  const pole = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.25, 5), M(0xb8a888));
  pole.position.y = 0.12;
  solar.add(pole);
  solar.position.set(0, 1.24, -0.2);
  solar.rotation.x = -0.5;
  bot.up.add(solar);
  bot.extras.solar = solar;
  const vac = new THREE.Group();
  const tank = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 10), M(0x8a6ab8));
  vac.add(tank);
  const hose = mesh(new THREE.TorusGeometry(0.28, 0.035, 6, 12, PI), M(0x6a5a8a));
  hose.position.set(0.15, -0.1, 0.1);
  hose.rotation.y = PI / 2;
  vac.add(hose);
  vac.position.set(0.32, 0.85, -0.38);
  bot.up.add(vac);
  bot.extras.vac = vac;
  const lamp = new THREE.PointLight(0xffc874, 5, 6, 1.6);
  lamp.position.set(0, 0.86, 0.85);
  bot.up.add(lamp);
}
function makeTruck() {
  const g = new THREE.Group();
  const cab = mesh(new THREE.BoxGeometry(0.9, 0.8, 0.8), M(0xe8e2d4));
  cab.position.set(0, 0.6, 0.85);
  g.add(cab);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.3), new THREE.MeshBasicMaterial({ color: 0x9ad0f0 }));
  win.position.set(0, 0.8, 1.26);
  g.add(win);
  const box = mesh(new THREE.BoxGeometry(1, 1, 1.5), M(0x4a9a4a));
  box.position.set(0, 0.7, -0.35);
  g.add(box);
  const wg = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 12), wm = M(0x2a2630);
  ([[0.5, 0.8], [-0.5, 0.8], [0.5, -0.6], [-0.5, -0.6]] as const).forEach(([x, z]) => {
    const w = mesh(wg, wm);
    w.rotation.z = PI / 2;
    w.position.set(x, 0.22, z);
    g.add(w);
  });
  return g;
}
function makeDrone() {
  const g = new THREE.Group();
  const b = mesh(new THREE.BoxGeometry(0.4, 0.12, 0.4), M(0xe9b13a));
  g.add(b);
  const rotors: THREE.Mesh[] = [];
  ([[0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]] as const).forEach(([x, z]) => {
    const r = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 10), M(0xdcd4c4), false);
    r.position.set(x, 0.1, z);
    g.add(r);
    rotors.push(r);
  });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffdc8a }));
  eye.position.set(0, -0.06, 0.18);
  g.add(eye);
  return g;
}

// ---------- animals ----------
function makeDeer() {
  const g = new THREE.Group(), fur = M(0xb87840), cream = M(0xf0e0c8), dk = M(0x5a3a24);
  const body = mesh(new THREE.SphereGeometry(0.35, 12, 8), fur);
  body.scale.set(0.75, 0.7, 1.4);
  body.position.y = 0.78;
  g.add(body);
  ([[0.14, 0.3], [-0.14, 0.3], [0.14, -0.32], [-0.14, -0.32]] as const).forEach(([x, z]) => {
    const l = mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.62, 6), fur);
    l.position.set(x, 0.32, z);
    g.add(l);
  });
  const head = new THREE.Group();
  head.position.set(0, 0.95, 0.42);
  g.add(head);
  const neck = mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.45, 7), fur);
  neck.position.set(0, 0.18, 0.05);
  neck.rotation.x = 0.45;
  head.add(neck);
  const hd = mesh(new THREE.SphereGeometry(0.14, 10, 8), fur);
  hd.scale.set(0.8, 0.85, 1.3);
  hd.position.set(0, 0.42, 0.16);
  head.add(hd);
  const snout = mesh(new THREE.SphereGeometry(0.06, 8, 6), cream);
  snout.position.set(0, 0.38, 0.32);
  head.add(snout);
  [-1, 1].forEach((s) => {
    const a = mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.36, 5), dk);
    a.position.set(s * 0.07, 0.62, 0.1);
    a.rotation.z = s * -0.45;
    head.add(a);
    const ear = mesh(new THREE.SphereGeometry(0.05, 6, 4), fur);
    ear.scale.set(0.6, 1.2, 0.4);
    ear.position.set(s * 0.12, 0.5, 0.08);
    head.add(ear);
  });
  const tail = mesh(new THREE.SphereGeometry(0.07, 6, 4), cream);
  tail.position.set(0, 0.9, -0.48);
  g.add(tail);
  return { g, head };
}
function makeRabbit() {
  const g = new THREE.Group(), w = M(0xf0e4d4);
  const b = mesh(new THREE.SphereGeometry(0.18, 10, 8), w);
  b.scale.set(1, 0.85, 1.2);
  b.position.y = 0.16;
  g.add(b);
  const h = mesh(new THREE.SphereGeometry(0.12, 10, 8), w);
  h.position.set(0, 0.34, 0.16);
  g.add(h);
  [-1, 1].forEach((s) => {
    const e = mesh(new THREE.SphereGeometry(0.04, 6, 6), w);
    e.scale.set(1, 3.6, 0.8);
    e.position.set(s * 0.05, 0.52, 0.12);
    e.rotation.z = s * 0.15;
    g.add(e);
  });
  return g;
}
function makeBird() {
  const g = new THREE.Group(), blue = M(0x6a94e0);
  const b = mesh(new THREE.SphereGeometry(0.11, 8, 6), blue);
  b.scale.set(1, 0.9, 1.4);
  g.add(b);
  const belly = mesh(new THREE.SphereGeometry(0.08, 8, 6), M(0xf0a070));
  belly.position.set(0, -0.03, 0.05);
  g.add(belly);
  const wings = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.x = s * 0.08;
    const w = mesh(new THREE.BoxGeometry(0.24, 0.02, 0.12), blue);
    w.position.x = s * 0.12;
    p.add(w);
    g.add(p);
    return p;
  });
  return { g, wings };
}

function glowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const x = cv.getContext('2d')!, gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.45, 'rgba(255,255,255,.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

type Item = { obj: THREE.Object3D; d: number; base: THREE.Vector3; pickedAt: number; k: number };
type Agent = { obj: THREE.Object3D; bot?: Bot; pos: THREE.Vector3; tgt: THREE.Vector3; wait: number; pick: number; yaw: number; speed: number; fly?: number };

export type WorldOpts = { stage: number; coast: boolean };

export function createWorld(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 900);
  camera.rotation.order = 'YXZ';
  const rt = new THREE.WebGLRenderTarget(2, 2, { samples: renderer.capabilities.isWebGL2 ? 4 : 0 });
  const maskRT = new THREE.WebGLRenderTarget(2, 2);

  // filtro a pastello: celle di grana, campionamento sfasato, pigmento, puntini; Bidino (maschera) resta nitido con contorno
  const post = new THREE.ShaderMaterial({
    uniforms: {
      t: { value: rt.texture },
      m: { value: maskRT.texture },
      res: { value: new THREE.Vector2(1, 1) },
      grain: { value: 2 },
      time: { value: 0 },
      vig: { value: new THREE.Color() },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D t; uniform sampler2D m; uniform vec2 res; uniform float grain; uniform float time; uniform vec3 vig;
      varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 cell = floor(gl_FragCoord.xy / grain);
        float f = floor(time * 4.);
        vec2 j = (vec2(h(cell + f * .37), h(cell + 19.1 + f * .11)) - .5) * grain * 1.7 / res;
        vec3 c = texture2D(t, vUv + j).rgb;
        vec3 c2 = texture2D(t, vUv - j * 1.8 + vec2(0., 1.2 * grain / res.y)).rgb;
        c = mix(c, c2, .3);
        float n = h(cell * 1.7 + 3.);
        c *= .88 + .22 * n;
        float s = h(cell + 7.7);
        c = mix(c, vec3(1., .96, .88), step(.986, s) * .25);
        c = mix(c, c * vec3(.5, .55, 1.), step(s, .025) * .55);
        float l = dot(c, vec3(.299, .587, .114));
        c = mix(vec3(l), c, 1.2);
        float mk = texture2D(m, vUv).r;
        vec2 o = 1.6 * grain / res; float e = 0.;
        e = max(e, texture2D(m, vUv + vec2(o.x, 0.)).r); e = max(e, texture2D(m, vUv - vec2(o.x, 0.)).r);
        e = max(e, texture2D(m, vUv + vec2(0., o.y)).r); e = max(e, texture2D(m, vUv - vec2(0., o.y)).r);
        e = max(e, texture2D(m, vUv + o * .7).r); e = max(e, texture2D(m, vUv - o * .7).r);
        vec3 sh = texture2D(t, vUv).rgb;
        sh = (sh - .5) * 1.18 + .5; float sl = dot(sh, vec3(.299, .587, .114)); sh = mix(vec3(sl), sh, 1.25);
        sh *= .96 + .08 * n;
        c = mix(c, sh, mk);
        c = mix(c, vec3(.09, .06, .13), clamp(e - mk, 0., 1.) * .92);
        vec2 q = vUv - .5;
        c = mix(c, vig, smoothstep(.45, .95, length(q * vec2(1., .85))) * .45);
        gl_FragColor = vec4(c, 1.);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const postScene = new THREE.Scene();
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post));
  const postCam = new THREE.Camera();
  const tmpC = new THREE.Color();

  // ---------- cielo, luci ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, stars: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 top, bot; uniform float stars; varying vec3 vP;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      void main(){ float y = vP.y * .5 + .5; vec3 c = mix(bot, top, smoothstep(-.02, .45, vP.y));
        float s = step(.9965, h(floor(vP * 160.))) * smoothstep(.55, .8, y) * stars; gl_FragColor = vec4(c + vec3(s), 1.); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), skyMat);
  scene.add(sky);
  scene.fog = new THREE.Fog(0x000000, 60, 200);
  const fog = scene.fog as THREE.Fog;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.8 * PI);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 0.9 * PI);
  sun.position.set(-18, 32, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 90 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  const glow = glowTexture();

  // ---------- Bidino e aiutanti (fissi tra le regioni) ----------
  const bidino = makeRobot();
  addBidinoExtras(bidino);
  bidino.g.scale.setScalar(1.7);
  scene.add(bidino.g);
  bidino.g.traverse((o) => o.layers.enable(1));
  const hero: Agent = { obj: bidino.g, bot: bidino, pos: new THREE.Vector3(1, 0, 1), tgt: new THREE.Vector3(1, 0, 1), wait: 0.5, pick: 0, yaw: 0, speed: 1.8 };
  const helpers: Agent[] = [];
  const MINI_COLORS = [[0x5ab8a8, 0x3a8a80], [0xe87a5a, 0xb85a40], [0x9a8ae0, 0x6a5ab0], [0x8ac85a, 0x5a9a3a]];
  let shown = { mini: 0, truck: 0, drone: 0 };

  // ---------- contenuto della regione (ricostruito a ogni regione) ----------
  let region = new THREE.Group();
  scene.add(region);
  let items: Item[] = [];
  let ground!: { geo: THREE.BufferGeometry; col: Float32Array; d: Float32Array; v: Float32Array };
  let veg: { inst: THREE.InstancedMesh; data: any[]; a: number; b: number }[] = [];
  let trees: { g: THREE.Group; d: number; s: number; x: number; z: number }[] = [];
  let puffs: { s: THREE.Sprite; e: any; phase: number; drift: number }[] = [];
  let smog: THREE.Sprite[] = [];
  let pond: { m: THREE.Mesh; d: number } | null = null;
  let deer: ReturnType<typeof makeDeer>;
  let rabbits: { g: THREE.Group; x: number; z: number; ph: number }[] = [];
  let birds: (ReturnType<typeof makeBird> & { ph: number; rad: number; sp: number })[] = [];
  let birdCenter = { x: 0, z: 0 };
  let ff: { geo: THREE.BufferGeometry; pos: Float32Array; base: number[][]; mat: THREE.PointsMaterial };
  let boat: THREE.Group | null = null;
  let sea = false;
  const trashRoot = () => region.getObjectByName('trash') as THREE.Group;
  const C_DIRTY = [new THREE.Color(0x6a6070), new THREE.Color(0x8a7e84)],
    C_SOIL = new THREE.Color(0x7a4c2c),
    C_GRASS = [new THREE.Color(0x4a9638), new THREE.Color(0x92d25a)];
  const cA = new THREE.Color(), cB = new THREE.Color();
  // il mare (regione costa) occupa l'orizzonte dietro la diagonale lontana
  const seaAt = (x: number, z: number) => (sea ? sstep(-70, -95, (x + z) / Math.SQRT2) : 0);
  const hAt = (x: number, z: number) => -0.03 + (noise2(x * 0.05, z * 0.05) * 0.5 + 0.5) * sstep(50, 200, Math.hypot(x, z)) * 4 * (1 - seaAt(x, z));

  function dispose(o: THREE.Object3D) {
    o.traverse((x: any) => {
      if (x.geometry && !Object.values(G).includes(x.geometry)) x.geometry.dispose();
    });
  }

  function build(opts: WorldOpts) {
    scene.remove(region);
    dispose(region);
    region = new THREE.Group();
    scene.add(region);
    seed = 7 + opts.stage * 101;
    sea = opts.coast;
    items = [];
    veg = [];
    trees = [];
    puffs = [];
    smog = [];
    rabbits = [];
    birds = [];
    const trash = new THREE.Group();
    trash.name = 'trash';
    region.add(trash);
    const addItem = (obj: THREE.Object3D, d: number) => {
      const it: Item = { obj, d, base: obj.scale.clone(), pickedAt: -1, k: 1 };
      obj.userData.item = it;
      items.push(it);
      trash.add(obj);
      return it;
    };
    const emitters: { local: THREE.Vector3; obj: THREE.Object3D; color: number; big: number; far?: boolean; world?: boolean }[] = [];

    // terreno di dettaglio + mondo esterno
    const GS = 120;
    const geo = new THREE.PlaneGeometry(80, 80, GS, GS);
    geo.rotateX(-PI / 2);
    const gp = geo.attributes.position;
    ground = { geo, col: new Float32Array(gp.count * 3), d: new Float32Array(gp.count), v: new Float32Array(gp.count) };
    for (let i = 0; i < gp.count; i++) {
      ground.d[i] = dAt(gp.getX(i), gp.getZ(i));
      ground.v[i] = rng();
    }
    geo.setAttribute('color', new THREE.BufferAttribute(ground.col, 3));
    const gm = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    gm.receiveShadow = true;
    region.add(gm);
    {
      const og = new THREE.PlaneGeometry(1200, 1200, 90, 90);
      og.rotateX(-PI / 2);
      const pp = og.attributes.position, col = new Float32Array(pp.count * 3);
      for (let i = 0; i < pp.count; i++) {
        const x = pp.getX(i), z = pp.getZ(i);
        pp.setY(i, hAt(x, z));
        cA.copy(C_DIRTY[0]).lerp(C_DIRTY[1], rng());
        col.set([cA.r, cA.g, cA.b], i * 3);
      }
      og.setAttribute('color', new THREE.BufferAttribute(col, 3));
      og.computeVertexNormals();
      const m = new THREE.Mesh(og, new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.receiveShadow = true;
      region.add(m);
    }
    if (sea) {
      const sg = new THREE.PlaneGeometry(1400, 700);
      sg.rotateX(-PI / 2);
      const s = new THREE.Mesh(sg, M(0x203a6a, { emissive: 0x0a1630 }));
      s.position.set(0, 0.25, 0);
      s.rotation.y = -PI / 4;
      s.translateZ(-(85 + 350));
      region.add(s);
      // isole di plastica
      for (let i = 0; i < 26; i++) {
        const along = R(-160, 160), out = R(95, 260);
        const x = (along - out) / Math.SQRT2, z = (-along - out) / Math.SQRT2;
        const isl = mesh(G.sphere, M(pick([0xd8e0e8, 0xb8c8d8, 0x8ab8a8, 0xe0d0a0])));
        isl.scale.set(R(3, 9), R(0.4, 1.2), R(3, 9));
        isl.position.set(x, 0.2, z);
        region.add(isl);
        for (let k = 0; k < 5; k++) {
          const it = make[pick(['bottle', 'bag', 'can', 'tyre'])]();
          it.position.set(x + R(-3, 3), 0.8, z + R(-3, 3));
          it.scale.setScalar(R(2, 4));
          it.rotation.set(R(-1, 1), R(0, 6), R(-1, 1));
          region.add(it);
        }
      }
    }

    // la fabbrica da smontare, i cumuli, i rifiuti sparsi
    {
      const f = makeFactory();
      const ang = R(0, PI * 2), r = R(16, 22);
      f.g.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      f.g.scale.setScalar(1.6);
      f.g.rotation.y = R(0, 6);
      addItem(f.g, dAt(f.g.position.x, f.g.position.z));
      f.chimneys.forEach((l) => emitters.push({ local: l, obj: f.g, color: 0x8a9064, big: 1.6 }));
    }
    const spots: { x: number; z: number }[] = [];
    for (let tries = 0; spots.length < 30 && tries < 2000; tries++) {
      const [x, z] = inDisk(3, 33);
      if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < 4.2)) continue;
      spots.push({ x, z });
    }
    spots.forEach((p, idx) => {
      const type = PILES[idx % PILES.length];
      const rad = R(1.2, 2.2), hgt = R(0.7, 1.6);
      const mound = mesh(G.sphere, M(type.mound));
      mound.scale.set(rad, hgt, rad);
      mound.position.set(p.x, -0.08, p.z);
      const g = new THREE.Group();
      g.add(mound);
      addItem(g, Math.min(0.99, dAt(p.x, p.z) + 0.035));
      const n = Math.round(rad * rad * 6);
      for (let i = 0; i < n; i++) {
        const r = rad * Math.sqrt(rng()) * 0.95, a = R(0, PI * 2);
        const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
        const it = make[pick(type.kinds)]();
        it.position.set(x, hgt * Math.sqrt(Math.max(0, 1 - (r / rad) ** 2)) - 0.12, z);
        it.rotation.set(R(-0.7, 0.7), R(0, 6.3), R(-0.7, 0.7));
        addItem(it, dAt(x, z) + R(-0.015, 0.015));
      }
      if (idx % 3 === 0) emitters.push({ local: new THREE.Vector3(p.x, hgt, p.z), obj: g, color: 0x7a6a5a, big: 0.7, world: true });
    });
    for (let i = 0; i < 220; i++) {
      const [x, z] = inDisk(1.5, 34);
      const it = make[pick(SINGLES)]();
      it.position.set(x, 0, z);
      it.rotation.y = R(0, 6.3);
      addItem(it, dAt(x, z));
    }

    // discarica lontana: scenario, si pulisce nelle regioni dopo
    const moundCols = [0x6a5a66, 0x7a6252, 0x5a5460, 0x8a7a80, 0x6a4a3a];
    for (let i = 0; i < 90; i++) {
      const [x, z] = inDisk(75, 340);
      if (seaAt(x, z) > 0.1) continue;
      const y0 = hAt(x, z) - 0.6;
      const m = mesh(G.sphere, M(pick(moundCols)));
      const r = R(7, 20), my = R(3, 8);
      m.scale.set(r, my, r * R(0.7, 1.3));
      m.position.set(x, y0, z);
      region.add(m);
      for (let k = 0; k < 14; k++) {
        const it = make[pick(SINGLES)]();
        const a = R(0, 6.3), q = Math.sqrt(rng()) * 0.85;
        it.position.set(x + Math.cos(a) * r * q, y0 + my * Math.sqrt(1 - q * q) - 0.4, z + (Math.sin(a) * r * q * m.scale.z) / r);
        it.rotation.set(R(-1, 1), R(0, 6), R(-1, 1));
        it.scale.setScalar(R(3, 6));
        region.add(it);
      }
    }
    for (let i = 0; i < 7; i++) {
      const a = R(0, PI * 2), r = R(55, 150), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (seaAt(x, z) > 0.1) continue;
      const f = makeFactory();
      f.g.position.set(x, hAt(x, z) - 0.3, z);
      f.g.scale.setScalar(R(3, 5));
      f.g.rotation.y = R(0, 6);
      region.add(f.g);
      f.chimneys.forEach((l) => emitters.push({ local: l, obj: f.g, color: 0x8a9064, big: 3.5, far: true }));
    }

    // fumo
    emitters.forEach((e) => {
      for (let i = 0; i < 9; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: e.color, transparent: true, depthWrite: false, opacity: 0 }));
        region.add(s);
        puffs.push({ s, e, phase: i / 9, drift: R(-0.4, 0.4) });
      }
    });
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x6a5a48, transparent: true, depthWrite: false, opacity: 0 }));
      const [x, z] = inDisk(0, 60);
      s.position.set(x, R(10, 18), z);
      s.scale.setScalar(R(20, 34));
      region.add(s);
      smog.push(s);
    }

    // natura
    const pondP = { x: 4.5, z: -3.5, r: 2 };
    const onLand = (m: number): [number, number] => {
      let x: number, z: number;
      do [x, z] = inDisk(0, 36 - m);
      while (Math.hypot(x - pondP.x, z - pondP.z) < pondP.r + 0.2);
      return [x, z];
    };
    const dummy = new THREE.Object3D();
    const instanced = (geo: THREE.BufferGeometry, n: number, a: number, b: number, place: () => any) => {
      const inst = new THREE.InstancedMesh(geo, M(0xffffff), n);
      const data: any[] = [];
      for (let i = 0; i < n; i++) {
        const p = place();
        data.push(p);
        inst.setColorAt(i, p.color);
        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.setScalar(1e-4);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.receiveShadow = true;
      region.add(inst);
      veg.push({ inst, data, a, b });
      return inst;
    };
    const greens = [0x3f8a32, 0x5aa83c, 0x7cc24a, 0x96d65c].map((c) => new THREE.Color(c));
    const grassGeo = new THREE.ConeGeometry(0.07, 0.4, 4);
    grassGeo.translate(0, 0.2, 0);
    instanced(grassGeo, 6000, 0.03, 0.12, () => {
      const [x, z] = onLand(0.15);
      return { x, y: 0, z, d: dAt(x, z) + R(0, 0.03), s: R(0.7, 1.4), r: R(0, 6.3), color: pick(greens) };
    });
    const flowerCols = [0xe8483a, 0xf4c43a, 0xf4f0e8, 0xf08ab0, 0x9a6ad8, 0xf08a3a, 0x6a9af0].map((c) => new THREE.Color(c));
    const flowerGeo = new THREE.IcosahedronGeometry(0.1, 0);
    flowerGeo.translate(0, 0.3, 0);
    instanced(flowerGeo, 1800, 0.02, 0.1, () => {
      const [x, z] = onLand(0.3);
      return { x, y: 0, z, d: dAt(x, z) + R(0.08, 0.14), s: R(0.8, 1.4), r: R(0, 6.3), color: pick(flowerCols) };
    });
    const bushes = instanced(new THREE.IcosahedronGeometry(0.45, 1), 200, 0.02, 0.12, () => {
      const [x, z] = onLand(0.6);
      return { x, y: 0.15, z, d: dAt(x, z) + R(0.12, 0.2), s: R(0.6, 1.2), r: R(0, 6.3), color: pick(greens.slice(0, 3)) };
    });
    bushes.castShadow = true;
    for (let i = 0; i < 40; i++) {
      const [x, z] = onLand(0.8);
      const r = mesh(new THREE.DodecahedronGeometry(R(0.25, 0.6), 0), M(pick([0x8a8296, 0x7a7488, 0x9a90a0])));
      r.position.set(x, 0.1, z);
      r.rotation.set(R(0, 3), R(0, 3), R(0, 3));
      r.scale.y = 0.7;
      region.add(r);
    }
    const pm = new THREE.Mesh(new THREE.CircleGeometry(pondP.r, 24), M(0x4a78d8, { emissive: 0x10204a }));
    pm.rotation.x = -PI / 2;
    pm.position.set(pondP.x, 0.02, pondP.z);
    region.add(pm);
    pond = { m: pm, d: dAt(pondP.x, pondP.z) };
    const trunkMat = M(0x7a4a2a), crownMats = [M(0x3f8a3a), M(0x5aa840), M(0x2f7a46)];
    for (let tries = 0; trees.length < 60 && tries < 3000; tries++) {
      const [x, z] = onLand(1.1);
      if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2.6)) continue;
      const g = new THREE.Group();
      const tr = mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.6, 7), trunkMat);
      tr.position.y = 0.8;
      g.add(tr);
      const cm = pick(crownMats);
      ([[0, 2.1, 0, 0.95], [0.55, 1.75, 0.2, 0.7], [-0.5, 1.8, -0.15, 0.72], [0.1, 2.55, -0.3, 0.62]] as const).forEach(([cx, cy, cz, r]) => {
        const c = mesh(new THREE.IcosahedronGeometry(r, 1), cm);
        c.position.set(cx, cy, cz);
        g.add(c);
      });
      g.position.set(x, 0, z);
      g.rotation.y = R(0, 6.3);
      region.add(g);
      trees.push({ g, x, z, d: dAt(x, z) + R(0.18, 0.26), s: R(0.8, 1.25) });
    }

    // animali
    deer = makeDeer();
    deer.g.position.set(2.5, 0, 3);
    deer.g.rotation.y = -0.9;
    region.add(deer.g);
    rabbits = ([[-3, 4], [6, 2], [-4, -3]] as const).map(([x, z], i) => {
      const g = makeRabbit();
      region.add(g);
      return { g, x, z, ph: i * 2.1 };
    });
    birds = [0, 1, 2].map((i) => {
      const b = makeBird();
      region.add(b.g);
      return Object.assign(b, { ph: i * 2.2, rad: R(1.6, 2.6), sp: R(0.6, 0.9) });
    });
    const bc = trees.slice().sort((a, b) => a.d - b.d)[0];
    birdCenter = bc ? { x: bc.x, z: bc.z } : { x: 0, z: 0 };
    const FF = 90, fpos = new Float32Array(FF * 3), fbase: number[][] = [];
    for (let i = 0; i < FF; i++) {
      const [x, z] = inDisk(0, 16);
      fbase.push([x, R(0.4, 2.8), z, R(0, 6.3)]);
    }
    const fgeo = new THREE.BufferGeometry();
    fgeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
    const fmat = new THREE.PointsMaterial({ size: 0.32, map: glow, color: 0xffe08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    region.add(new THREE.Points(fgeo, fmat));
    ff = { geo: fgeo, pos: fpos, base: fbase, mat: fmat };
    boat = null;
    if (sea) {
      boat = new THREE.Group();
      const hull = mesh(new THREE.CylinderGeometry(1.4, 0.9, 0.8, 16, 1, false, 0, PI), M(0x9a6a3a));
      hull.rotation.z = PI;
      hull.scale.set(1, 1, 2.4);
      hull.position.y = 0.55;
      boat.add(hull);
      const mast = mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), M(0x7a4a2a));
      mast.position.y = 1.9;
      boat.add(mast);
      const sail = mesh(new THREE.PlaneGeometry(1.6, 2), M(0xf0e8d8, { side: THREE.DoubleSide }));
      sail.position.set(0, 2.1, 0.1);
      boat.add(sail);
      boat.position.set(-14, 0, -14);
      boat.rotation.y = PI / 4;
      boat.visible = false;
      region.add(boat);
    }
    noMask.length = 0;
    lastC = -1;
  }

  // ---------- aggiornamenti ----------
  let c = 0, lastC = -1, lastPaint = 0;
  const dummy = new THREE.Object3D();
  function paint(c: number) {
    const g = ground;
    for (let i = 0; i < g.d.length; i++) {
      const k = clamp01((c - g.d[i]) / 0.12);
      cA.copy(C_DIRTY[0]).lerp(C_DIRTY[1], g.v[i]);
      cB.copy(C_GRASS[0]).lerp(C_GRASS[1], g.v[i]);
      if (k < 0.35) cA.lerp(C_SOIL, k / 0.35);
      else cA.copy(C_SOIL).lerp(cB, (k - 0.35) / 0.65);
      g.col[i * 3] = cA.r;
      g.col[i * 3 + 1] = cA.g;
      g.col[i * 3 + 2] = cA.b;
    }
    (g.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    for (const v of veg) {
      for (let i = 0; i < v.data.length; i++) {
        const p = v.data[i];
        const s = sstep(p.d + v.a, p.d + v.b, c) * p.s;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.r, 0);
        dummy.scale.setScalar(Math.max(s, 1e-4));
        dummy.updateMatrix();
        v.inst.setMatrixAt(i, dummy.matrix);
      }
      v.inst.instanceMatrix.needsUpdate = true;
    }
    trees.forEach((t) => {
      const s = sstep(t.d, t.d + 0.18, c) * t.s;
      t.g.scale.setScalar(Math.max(s, 1e-4));
      t.g.visible = s > 0.002;
    });
    if (pond) pond.m.scale.setScalar(Math.max(sstep(pond.d + 0.08, pond.d + 0.2, c), 1e-4));
    skyMat.uniforms.top.value.copy(k3(PAL.skyTop, c, tmpC));
    skyMat.uniforms.bot.value.copy(k3(PAL.skyBot, c, tmpC));
    skyMat.uniforms.stars.value = sstep(0.7, 1, c);
    fog.color.copy(k3(PAL.skyTop, c, tmpC)).lerp(k3(PAL.skyBot, c, cB), 0.45);
    hemi.color.copy(k3(PAL.hemiS, c, tmpC));
    hemi.groundColor.copy(k3(PAL.hemiG, c, tmpC));
    hemi.intensity = (0.8 - 0.1 * c) * PI;
    sun.color.copy(k3(PAL.sun, c, tmpC));
    sun.intensity = (0.95 - 0.35 * c) * PI;
    post.uniforms.vig.value.copy(k3(PAL.vig, c, tmpC));
    smog.forEach((s) => (s.material.opacity = 0.45 * (1 - sstep(0, 0.45, c))));
    ff.mat.opacity = sstep(0.68, 0.95, c);
    deer.g.scale.setScalar(Math.max(sstep(0.8, 0.9, c), 1e-4) * 1.4);
    rabbits.forEach((r) => r.g.scale.setScalar(Math.max(sstep(0.7, 0.8, c), 1e-4) * 1.5));
    birds.forEach((b) => b.g.scale.setScalar(Math.max(sstep(0.74, 0.84, c), 1e-4) * 1.6));
  }

  let time = 0;
  function updateItems() {
    for (const it of items) {
      const kc = 1 - sstep(it.d - 0.025, it.d + 0.005, c);
      const kp = it.pickedAt < 0 ? 1 : Math.max(0, 1 - (time - it.pickedAt) / 0.35);
      const k = kc * kp;
      it.k = k;
      it.obj.visible = k > 0.002;
      if (it.obj.visible) it.obj.scale.copy(it.base).multiplyScalar(Math.max(k, 1e-4));
    }
  }
  const wp = new THREE.Vector3();
  function updateSmoke() {
    for (const p of puffs) {
      const e = p.e, alive = e.obj.userData.item ? e.obj.userData.item.k : 1;
      const a = (time / 6 + p.phase) % 1;
      wp.copy(e.local);
      if (!e.world) e.obj.localToWorld(wp);
      p.s.position.set(wp.x + p.drift * a * 3 + a * 1.2, wp.y + a * 4.5 * e.big, wp.z + p.drift * a * 2 - a * 0.6);
      p.s.scale.setScalar((0.7 + a * 2.6) * e.big);
      p.s.material.opacity = Math.sin(PI * a) * 0.6 * alive * (e.far ? 0.8 : 1 - sstep(0.25, 0.6, c));
      p.s.visible = p.s.material.opacity > 0.01;
    }
  }
  const frontierR = () => Math.min(32, 6 + c * 30);
  function newTarget(a: Agent) {
    let best: [number, number] = [0, 0], bs = 1e9;
    for (let i = 0; i < 16; i++) {
      const [x, z] = inDisk(0, frontierR());
      const s = Math.abs(dAt(x, z) - c) + rng() * 0.06;
      if (s < bs) {
        bs = s;
        best = [x, z];
      }
    }
    a.tgt.set(best[0], 0, best[1]);
  }
  function updateAgent(a: Agent, dt: number) {
    const dx = a.tgt.x - a.pos.x, dz = a.tgt.z - a.pos.z, dist = Math.hypot(dx, dz);
    const moving = dist > 0.2 && a.wait <= 0;
    if (moving) {
      const sp = Math.min(dist, a.speed * dt);
      a.pos.x += (dx / dist) * sp;
      a.pos.z += (dz / dist) * sp;
      let diff = Math.atan2(dx, dz) - a.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      a.yaw += diff * Math.min(1, dt * 6);
    } else if (a.wait <= 0) {
      a.wait = R(0.8, 2);
      a.pick = 0.9;
    } else {
      a.wait -= dt;
      if (a.wait <= 0) newTarget(a);
    }
    a.pick = Math.max(0, a.pick - dt);
    a.obj.position.set(a.pos.x, a.fly ? a.fly + Math.sin(time * 2 + a.speed) * 0.3 : 0, a.pos.z);
    a.obj.rotation.y = a.yaw;
    if (a.bot) {
      const reach = Math.sin(clamp01(a.pick / 0.9) * PI);
      a.bot.arms.forEach((arm, i) => (arm.rotation.x = -reach * 1.2 + (moving ? Math.sin(time * 9 + i * 3) * 0.25 : 0)));
      a.bot.up.rotation.x = moving ? 0.12 : reach * 0.25;
      a.bot.up.position.y = moving ? Math.abs(Math.sin(time * 10)) * 0.03 : 0;
      a.bot.wheel.rotation.x += moving ? dt * 9 : 0;
    } else if (a.fly) {
      a.obj.children.forEach((ch, i) => i && i < 5 && (ch.rotation.y += dt * 40));
    }
  }
  function updateLife() {
    if (c > 0.68) {
      for (let i = 0; i < ff.base.length; i++) {
        const b = ff.base[i];
        ff.pos[i * 3] = b[0] + Math.sin(time * 0.4 + b[3]) * 0.8;
        ff.pos[i * 3 + 1] = b[1] + Math.sin(time * 0.9 + b[3] * 2) * 0.3;
        ff.pos[i * 3 + 2] = b[2] + Math.cos(time * 0.35 + b[3]) * 0.8;
      }
      (ff.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    if (c > 0.78) deer.head.rotation.x = (Math.sin(time * 0.5) > 0.3 ? 0.81 : 0) + Math.sin(time * 2) * 0.03;
    rabbits.forEach((r) => {
      const a = time * 0.5 + r.ph;
      r.g.position.set(r.x + Math.cos(a) * 0.9, Math.abs(Math.sin(time * 5 + r.ph)) * 0.18, r.z + Math.sin(a) * 0.9);
      r.g.rotation.y = -a;
    });
    birds.forEach((b) => {
      const a = time * b.sp + b.ph;
      b.g.position.set(birdCenter.x + Math.cos(a) * b.rad, 3.6 + Math.sin(time * 1.3 + b.ph) * 0.3, birdCenter.z + Math.sin(a) * b.rad);
      b.g.rotation.y = -a;
      b.wings.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * Math.sin(time * 16 + b.ph) * 0.7));
    });
  }

  // ---------- tesoro ----------
  const treasure = new THREE.Group();
  {
    const chest = mesh(new THREE.BoxGeometry(0.7, 0.45, 0.5), M(0xc08a3a, { emissive: 0x3a2008 }));
    chest.position.y = 0.3;
    treasure.add(chest);
    const lidT = mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.7, 10, 1, false, 0, PI), M(0xd89a42, { emissive: 0x3a2008 }));
    lidT.rotation.z = PI / 2;
    lidT.position.y = 0.52;
    treasure.add(lidT);
    const band = mesh(new THREE.BoxGeometry(0.1, 0.5, 0.52), M(0xf4d070, { emissive: 0x6a5010 }));
    band.position.y = 0.32;
    treasure.add(band);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xffe08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.scale.setScalar(3);
    sp.position.y = 0.6;
    treasure.add(sp);
    treasure.scale.setScalar(1.3);
    treasure.visible = false;
    scene.add(treasure);
  }
  let treasureUntil = 0;

  // ---------- camera ----------
  let az = PI / 4, dist = 30, viewW = 1, viewH = 1, offX = 0, offY = 0;
  const EL = 0.44;
  function fit() {
    camera.fov = camera.aspect < 1 ? 62 : 42;
    const base = camera.aspect < 1 ? 36 : 30;
    dist = base * (1 + 0.75 * c);
    fog.near = dist * 1.1;
    fog.far = dist * 7;
    camera.updateProjectionMatrix();
  }
  function resize(w: number, h: number, ox = 0, oy = 0) {
    const pr = renderer.getPixelRatio();
    viewW = w;
    viewH = h;
    offX = ox;
    offY = oy;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.setViewOffset(w, h, ox, oy, w, h);
    const pw = Math.round(w * pr), ph = Math.round(h * pr);
    rt.setSize(pw, ph);
    maskRT.setSize(pw, ph);
    post.uniforms.res.value.set(pw, ph);
    post.uniforms.grain.value = Math.max(2, Math.round(1.7 * pr));
    fit();
  }

  // ---------- maschera di Bidino ----------
  const blackMat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }), whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const noMask: THREE.Object3D[] = [];
  function renderMask() {
    if (!noMask.length) scene.traverse((o: any) => (o.isSprite || o.isPoints || o === sky) && noMask.push(o));
    const vis = noMask.map((o) => o.visible);
    noMask.forEach((o) => (o.visible = false));
    renderer.setRenderTarget(maskRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    scene.overrideMaterial = blackMat;
    renderer.render(scene, camera);
    renderer.autoClear = false;
    scene.overrideMaterial = whiteMat;
    camera.layers.set(1);
    renderer.render(scene, camera);
    renderer.autoClear = true;
    camera.layers.set(0);
    scene.overrideMaterial = null;
    noMask.forEach((o, i) => (o.visible = vis[i]));
  }

  // ---------- input ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
  function toNdc(x: number, y: number) {
    ndc.set((x / viewW) * 2 - 1, -(y / viewH) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }

  return {
    build,
    resize,
    rotate(dx: number) {
      az -= dx * 0.008;
    },
    get azimuth() {
      return az;
    },
    setC(v: number) {
      c = v;
    },
    setHelpers(n: { mini: number; truck: number; drone: number }) {
      const want = { mini: Math.min(n.mini, 10), truck: Math.min(n.truck, 4), drone: Math.min(n.drone, 8) };
      (['mini', 'truck', 'drone'] as const).forEach((kind) => {
        while (shown[kind] < want[kind]) {
          let obj: THREE.Object3D, bot: Bot | undefined, fly = 0, speed = 2.2;
          if (kind === 'mini') {
            const [b, l] = MINI_COLORS[shown.mini % MINI_COLORS.length];
            bot = makeRobot(b, l);
            obj = bot.g;
            obj.scale.setScalar(0.95);
          } else if (kind === 'truck') {
            obj = makeTruck();
            obj.scale.setScalar(1.5);
            speed = 3;
          } else {
            obj = makeDrone();
            obj.scale.setScalar(1.4);
            fly = R(4, 6);
            speed = 3.5;
          }
          obj.traverse((o) => o.layers.enable(1));
          scene.add(obj);
          const [x, z] = inDisk(0, 6);
          const a: Agent = { obj, bot, pos: new THREE.Vector3(x, 0, z), tgt: new THREE.Vector3(x, 0, z), wait: R(0, 1), pick: 0, yaw: R(0, 6), speed, fly };
          helpers.push(a);
          shown[kind]++;
        }
      });
    },
    setGear(g: { solar: boolean; vac: boolean; sprout: boolean; boat: boolean }) {
      bidino.extras.solar.visible = g.solar;
      bidino.extras.vac.visible = g.vac;
      bidino.extras.sprout.visible = g.sprout;
      if (boat) boat.visible = g.boat;
    },
    /** Tocco sul mondo: ritorna se ha colpito un rifiuto e manda Bidino lì. */
    tap(x: number, y: number) {
      toNdc(x, y);
      const hit = ray.intersectObjects(trashRoot().children, true).find((h) => {
        let o: THREE.Object3D | null = h.object;
        while (o && !o.userData.item) o = o.parent;
        return o && o.userData.item.k > 0.3 && o.userData.item.pickedAt < 0;
      });
      let item = false;
      if (hit) {
        let o: THREE.Object3D = hit.object;
        while (!o.userData.item) o = o.parent!;
        o.userData.item.pickedAt = time;
        hero.tgt.set(hit.point.x, 0, hit.point.z);
        item = true;
      } else if (ray.ray.intersectPlane(plane, hitP) && Math.hypot(hitP.x, hitP.z) < 40) hero.tgt.set(hitP.x, 0, hitP.z);
      hero.wait = 0;
      return item;
    },
    spawnTreasure(seconds: number) {
      const [x, z] = inDisk(4, Math.max(8, frontierR() - 2));
      treasure.position.set(x, 0, z);
      treasure.visible = true;
      treasureUntil = time + seconds;
    },
    get treasureOn() {
      return treasure.visible;
    },
    /** Il tesoro si prende toccandolo con un po' di tolleranza (60 px). */
    tapTreasure(x: number, y: number) {
      if (!treasure.visible) return false;
      const p = treasure.position.clone();
      p.y += 0.6;
      p.project(camera);
      const sx = ((p.x + 1) / 2) * viewW, sy = ((1 - p.y) / 2) * viewH;
      if (Math.hypot(sx - x, sy - y) > 60) return false;
      treasure.visible = false;
      hero.tgt.set(treasure.position.x, 0, treasure.position.z);
      return true;
    },
    frame(dt: number) {
      time += dt;
      if (Math.abs(c - lastC) > 0.0015 || (c !== lastC && time - lastPaint > 0.5)) {
        paint(c);
        lastC = c;
        lastPaint = time;
      }
      updateItems();
      updateSmoke();
      updateAgent(hero, dt);
      helpers.forEach((a) => updateAgent(a, dt));
      updateLife();
      if (treasure.visible) {
        treasure.rotation.y += dt * 1.5;
        treasure.position.y = Math.abs(Math.sin(time * 3)) * 0.25;
        if (time > treasureUntil) treasure.visible = false;
      }
      fit();
      camera.position.set(Math.cos(EL) * Math.sin(az) * dist, Math.sin(EL) * dist, Math.cos(EL) * Math.cos(az) * dist);
      camera.rotation.set(-(EL - (camera.aspect < 1 ? 0.13 : 0.09)), az, 0);
      renderer.shadowMap.needsUpdate = true;
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
      renderMask();
      renderer.setRenderTarget(null);
      post.uniforms.time.value = time;
      renderer.render(postScene, postCam);
    },
  };
}
export type World = ReturnType<typeof createWorld>;
