// La gru: una per isola ecologica (tranne quella del rifugio), dietro l'isola. Bidino sale sulla pedana della gru e la
// guida come l'officina: il braccio gira, il carrello va avanti e indietro, la bocchetta gigante appesa al cavo scende
// e, trascinata sul terreno, aspira fortissimo tutto quello che ha sotto (anche gli ingombranti troppo grossi per
// l'attrezzo); il tubo porta tutto nella pressa accanto. Qui: modello (statico
// cotto in poche geometrie condivise da tutte le gru), posa e fisica (oscillazione del carico appeso al cavo).
// La logica di gioco (cosa aspira, crediti, balle, coop) sta in main.ts.
import * as THREE from 'three';
import { PI, bake, box, cyl, glow, group, mat, mesh, metal, part, rbox, sphere, torus } from './models/kit';

export const CRANE = {
  H: 17, // altezza del braccio (sopra la base)
  REACH: [4, 38] as const, // corsa del carrello (m dal pilone)
  /** In coordinate dell'isola (+z verso il rifugio): pilone, pedana di guida, pressa. */
  mast: [0, -11] as const,
  pad: [3.4, -8.4] as const,
  hopper: [-4.6, -8.2] as const,
  PAD_R: 1.3, // raggio della pedana
  SUCK_R: 5.5, // raggio del risucchio sotto la bocchetta
  WORK_H: 2.4, // altezza della bocchetta sul terreno mentre aspira
  LEVEL: 8, // livello di Bidino che sblocca le gru
};
export const HOOK_TOP = CRANE.H - 2.6;

const YEL = 0xe2a72e, DARK = 0x34363a, STEEL = 0x6d7075, CONC = 0x8d8a83;
/** Trave fra due punti (parte cotta con colore). */
function beam(a: THREE.Vector3, b: THREE.Vector3, t: number, color: number) {
  const d = new THREE.Vector3().subVectors(b, a);
  const g = part(box(t, 1, t), color);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5),
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()),
    new THREE.Vector3(1, d.length(), 1),
  );
  return g.applyMatrix4(m);
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

let shared: { mast: THREE.BufferGeometry; slew: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; padTex: THREE.CanvasTexture } | null = null;
function geos() {
  if (shared) return shared;
  const H = CRANE.H, W = 0.8, SEG = 2;
  // pilone a traliccio: 4 montanti, traversi e diagonali su ogni faccia
  const m: THREE.BufferGeometry[] = [part(box(3.2, 0.7, 3.2), CONC, { p: [0, 0.35, 0] })];
  for (const [x, z] of [[-W, -W], [W, -W], [W, W], [-W, W]]) m.push(part(box(0.16, H, 0.16), YEL, { p: [x, 0.7 + H / 2 - 0.35, z] }));
  for (let y = 0.7; y < H - 0.5; y += SEG) {
    const y1 = Math.min(H - 0.3, y + SEG);
    const corners = [V(-W, 0, -W), V(W, 0, -W), V(W, 0, W), V(-W, 0, W)];
    for (let f = 0; f < 4; f++) {
      const a = corners[f], b = corners[(f + 1) % 4];
      m.push(beam(V(a.x, y, a.z), V(b.x, y, b.z), 0.09, YEL));
      const flip = ((y / SEG) | 0) % 2 === 0;
      m.push(beam(V((flip ? a : b).x, y, (flip ? a : b).z), V((flip ? b : a).x, y1, (flip ? b : a).z), 0.07, YEL));
    }
  }
  // fascia a strisce di pericolo alla base
  for (let i = 0; i < 4; i++) m.push(part(box(1.75, 0.18, 0.05), i % 2 ? DARK : YEL, { p: [0, 1.2 + i * 0.18, W + 0.05] }));
  const mast = bake(m);

  // parte che gira (in coordinate della ralla, in cima al pilone): braccio, controbraccio, cabina, puntone, tiranti
  const s: THREE.BufferGeometry[] = [part(cyl(1.25, 1.25, 0.6, 20), DARK, { p: [0, 0.3, 0] })];
  const L = CRANE.REACH[1] + 2, B = 0.65, T = 1.3, y0 = 0.6;
  for (const x of [-B, B]) s.push(part(box(0.14, 0.14, L), YEL, { p: [x, y0, L / 2] }));
  s.push(part(box(0.14, 0.14, L - 1), YEL, { p: [0, y0 + T, (L - 1) / 2] }));
  for (let z = 0; z < L - 1.5; z += 2) {
    for (const x of [-B, B]) s.push(beam(V(x, y0, z), V(0, y0 + T, z + 1), 0.07, YEL), beam(V(0, y0 + T, z + 1), V(x, y0, z + 2), 0.07, YEL));
    s.push(beam(V(-B, y0, z), V(B, y0, z), 0.07, YEL));
  }
  s.push(part(box(1.5, 0.3, 0.6), YEL, { p: [0, y0 + 0.2, L] })); // punta
  // controbraccio con zavorre di cemento
  const C = 11;
  for (const x of [-0.75, 0.75]) s.push(part(box(0.16, 0.2, C), YEL, { p: [x, y0, -C / 2] }));
  s.push(part(box(1.5, 0.08, C - 1), STEEL, { p: [0, y0 + 0.1, -C / 2 - 0.5] }));
  for (let i = 0; i < 3; i++) s.push(part(box(1.9, 1.5, 0.75), CONC, { p: [0, y0 - 0.5, -C + 0.6 + i * 0.85] }));
  // puntone e tiranti
  for (const x of [-0.5, 0.5]) s.push(beam(V(x, y0, -0.6), V(0, y0 + 5.5, 0), 0.14, YEL), beam(V(x, y0, 0.6), V(0, y0 + 5.5, 0), 0.14, YEL));
  s.push(beam(V(0, y0 + 5.5, 0), V(0, y0 + T, L * 0.7), 0.05, STEEL), beam(V(0, y0 + 5.5, 0), V(0, y0 + T, L * 0.35), 0.05, STEEL));
  for (const x of [-0.75, 0.75]) s.push(beam(V(0, y0 + 5.5, 0), V(x, y0, -C + 0.5), 0.05, STEEL));
  // cabina del gruista
  s.push(part(rbox(1.5, 1.6, 1.9, 0.12), 0xd9d2bf, { p: [1.6, -0.6, 0.9] }), part(box(1.3, 0.8, 0.05), 0x22313c, { p: [1.6, -0.4, 1.86] }), part(box(0.05, 0.8, 1.4), 0x22313c, { p: [2.36, -0.4, 0.9] }));
  // cartello sul controbraccio
  s.push(part(box(0.06, 1.1, 4.2), YEL, { p: [0.86, y0 + 0.9, -5.5] }), part(box(0.07, 0.5, 3.8), DARK, { p: [0.87, y0 + 0.9, -5.5] }));
  const slew = bake(s);

  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#e8a93a';
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#1c1712';
  for (let i = -128; i < 256; i += 32) {
    x.beginPath();
    x.moveTo(i, 0);
    x.lineTo(i + 16, 0);
    x.lineTo(i + 16 - 128, 128);
    x.lineTo(i - 128, 128);
    x.fill();
  }
  const padTex = new THREE.CanvasTexture(c);
  padTex.colorSpace = THREE.SRGBColorSpace;
  padTex.wrapS = padTex.wrapT = THREE.RepeatWrapping;
  padTex.repeat.set(5, 1);
  shared = { mast, slew, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 }), padTex };
  return shared;
}

export type CraneModel = ReturnType<typeof buildCrane>;
/** Una gru: `group` va messo nel pilone (figlio dell'isola, stessa rotazione); pedana e pressa sono figli a parte. */
export function buildCrane() {
  const G = geos();
  const g = group();
  const mastM = new THREE.Mesh(G.mast, G.mat);
  mastM.castShadow = mastM.receiveShadow = true;
  const slew = group([], { p: [0, CRANE.H - 0.6, 0] });
  const slewM = new THREE.Mesh(G.slew, G.mat);
  slewM.castShadow = true;
  slew.add(slewM);
  const tipLight = mesh(sphere(0.16, 8, 6), glow(0xff3b2a, 3), { p: [0, 0.9, CRANE.REACH[1] + 2] }, false);
  const topLight = mesh(sphere(0.16, 8, 6), glow(0xff3b2a, 3), { p: [0, 6.2, 0] }, false);
  slew.add(tipLight, topLight);
  // carrello che corre sotto il braccio
  const trolley = group([mesh(box(1.1, 0.35, 1.2), metal(DARK, 0.5), { p: [0, 0, 0] }), mesh(cyl(0.18, 0.18, 1.3, 10), metal(STEEL, 0.4), { p: [0, -0.25, 0], r: [0, 0, PI / 2] })], { p: [0, 0.35, 10] });
  slew.add(trolley);
  // cavo e gancio (nel sistema della gru, non del braccio: il carico oscilla per conto suo)
  const cable = mesh(cyl(0.11, 0.11, 1, 10), mat(0x1d1e20, { rough: 0.85 }), {}, false); // tubo dell'aspirazione
  const suckGlow = mat(0xffb347, { emissive: 0xffb347, emissiveIntensity: 0 });
  const bellMat = mat(YEL, { rough: 0.5 });
  bellMat.side = THREE.DoubleSide;
  const hook = group([
    mesh(cyl(0.6, 1.55, 1.3, 28, true), bellMat, { p: [0, -0.2, 0] }), // campana della bocchetta, aperta sotto
    mesh(torus(1.55, 0.13, 8, 32), mat(0x1d1e20, { rough: 0.9 }), { p: [0, -0.85, 0], r: [PI / 2, 0, 0] }), // bordo di gomma
    mesh(rbox(1.15, 0.75, 1.15, 0.08), metal(DARK, 0.5), { p: [0, 0.8, 0] }), // motore
    mesh(box(1.2, 0.14, 1.2), mat(YEL, { rough: 0.5 }), { p: [0, 0.5, 0] }),
    mesh(cyl(0.58, 0.58, 0.05, 24), suckGlow, { p: [0, 0.42, 0] }, false), // gola che si accende quando aspira
    mesh(cyl(0.12, 0.12, 0.5, 8), metal(STEEL, 0.4), { p: [0.7, 1.0, 0], r: [0, 0, 0.5] }),
  ]);
  /** Bocca della bocchetta, in coordinate del gancio: i rifiuti volano qui. */
  const mouth = new THREE.Vector3(0, -0.4, 0);
  // anello a terra sotto la bocchetta: quanto aspira (ambra quando aspira)
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48), ringMat);
  ring.rotation.x = -PI / 2;
  ring.renderOrder = 2;
  g.add(mastM, slew, cable, hook);
  return { group: g, slew, trolley, cable, hook, suckGlow, mouth, ring, ringMat };
}

/** La pedana di guida: anello giallo e nero, leggio con la leva, cartello GRU. Bagliore = proximity (0..1). */
export function buildCranePad() {
  const G = geos();
  const g = group();
  const rim = new THREE.Mesh(new THREE.RingGeometry(CRANE.PAD_R - 0.2, CRANE.PAD_R, 40, 1), new THREE.MeshStandardMaterial({ map: G.padTex, roughness: 0.7 }));
  rim.rotation.x = -PI / 2;
  rim.position.y = 0.07;
  const plate = mesh(cyl(CRANE.PAD_R - 0.18, CRANE.PAD_R - 0.18, 0.06, 32), metal(0x5d5a55, 0.55), { p: [0, 0.03, 0] }, false);
  plate.receiveShadow = true;
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc860, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const padGlow = new THREE.Mesh(new THREE.RingGeometry(CRANE.PAD_R + 0.02, CRANE.PAD_R + 0.18, 40), glowMat);
  padGlow.rotation.x = -PI / 2;
  padGlow.position.y = 0.09;
  // leggio con la leva, dietro la pedana (verso il pilone)
  const desk = group([
    mesh(box(0.12, 1.0, 0.12), metal(DARK, 0.5), { p: [0, 0.5, 0] }),
    mesh(rbox(0.8, 0.14, 0.5, 0.04), mat(YEL, { rough: 0.5 }), { p: [0, 1.05, 0], r: [-0.3, 0, 0] }),
    mesh(cyl(0.025, 0.025, 0.3, 6), metal(STEEL, 0.3), { p: [0.15, 1.25, 0.02], r: [0.3, 0, 0.2] }),
    mesh(sphere(0.06, 8, 6), mat(0xd23a2a, { rough: 0.4 }), { p: [0.19, 1.39, 0.06] }),
    mesh(sphere(0.045, 8, 6), glow(0x55e07a, 2), { p: [-0.2, 1.12, 0.05] }, false),
  ], { p: [0, 0, -CRANE.PAD_R - 0.35] });
  // cartello GRU
  const sc = document.createElement('canvas');
  sc.width = 256;
  sc.height = 96;
  const x = sc.getContext('2d')!;
  x.fillStyle = '#1c1712';
  x.fillRect(0, 0, 256, 96);
  x.strokeStyle = '#e8a93a';
  x.lineWidth = 6;
  x.strokeRect(5, 5, 246, 86);
  x.fillStyle = '#e8a93a';
  x.font = '800 58px "Big Shoulders Display", system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('GRU', 128, 52);
  const st = new THREE.CanvasTexture(sc);
  st.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.34), new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.4, roughness: 0.6 }));
  sign.position.set(0, 1.75, -CRANE.PAD_R - 0.35);
  const post = mesh(box(0.08, 0.6, 0.08), metal(DARK, 0.5), { p: [0, 1.35, -CRANE.PAD_R - 0.4] });
  g.add(rim, plate, padGlow, desk, sign, post);
  return { group: g, glowMat };
}

/** La pressa accanto alla gru: vasca d'acciaio aperta in alto, bordo a strisce, pistoni. Bagliore quando c'è un carico. */
export function buildHopper() {
  const G = geos();
  const g = group();
  const wall = metal(0x4a4d50, 0.55), W = 3.2, Hh = 1.5, t = 0.2;
  g.add(
    mesh(box(W, 0.3, W), metal(0x2c2e31, 0.6), { p: [0, 0.15, 0] }),
    mesh(box(W, Hh, t), wall, { p: [0, Hh / 2, W / 2 - t / 2] }),
    mesh(box(W, Hh, t), wall, { p: [0, Hh / 2, -W / 2 + t / 2] }),
    mesh(box(t, Hh, W), wall, { p: [W / 2 - t / 2, Hh / 2, 0] }),
    mesh(box(t, Hh, W), wall, { p: [-W / 2 + t / 2, Hh / 2, 0] }),
  );
  const rimMat = new THREE.MeshStandardMaterial({ map: G.padTex, roughness: 0.6 });
  for (const [px, pz, w, d] of [[0, W / 2, W + 0.1, 0.25], [0, -W / 2, W + 0.1, 0.25], [W / 2, 0, 0.25, W], [-W / 2, 0, 0.25, W]] as const)
    g.add(mesh(box(w, 0.14, d), rimMat, { p: [px, Hh + 0.07, pz] }));
  // pistoni della pressa ai lati
  for (const s of [-1, 1]) g.add(mesh(cyl(0.22, 0.22, 2.4, 12), metal(0x8a8f95, 0.25), { p: [s * (W / 2 + 0.3), 1.2, 0] }), mesh(cyl(0.3, 0.3, 0.9, 12), mat(YEL, { rough: 0.5 }), { p: [s * (W / 2 + 0.3), 0.45, 0] }));
  const plateTop = mesh(box(W - 0.5, 0.25, W - 0.5), metal(0x6d7075, 0.4), { p: [0, 0.45, 0] }); // piatto che schiaccia
  g.add(plateTop);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffc860, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.75, 40), glowMat);
  ring.rotation.x = -PI / 2;
  ring.position.y = 0.1;
  g.add(ring);
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m !== ring) m.castShadow = m.receiveShadow = true;
  });
  return { group: g, glowMat, plateTop, top: Hh };
}

/** Stato e fisica di una gru: braccio (yaw), carrello (r), gancio (h, altezza sopra la base), oscillazione (sw). */
export class CraneCtl {
  yaw = 0;
  r = 14;
  h = HOOK_TOP;
  hT = HOOK_TOP; // altezza voluta della bocchetta (giù a terra quando aspira)
  vyaw = 0;
  vr = 0;
  sw = new THREE.Vector2();
  swv = new THREE.Vector2();
  private p0 = new THREE.Vector2(NaN, NaN);
  private v0 = new THREE.Vector2();
  /** Avanza: turn (-1..1) gira il braccio, out (-1..1) sposta il carrello; la bocchetta va verso hT. */
  step(dt: number, turn: number, out: number) {
    const dtc = Math.min(dt, 0.05);
    this.vyaw += (turn * 0.75 - this.vyaw) * Math.min(1, dtc * 3);
    this.vr += (out * 9 - this.vr) * Math.min(1, dtc * 4);
    this.yaw += this.vyaw * dtc;
    this.r = Math.min(CRANE.REACH[1], Math.max(CRANE.REACH[0], this.r + this.vr * dtc));
    if ((this.r <= CRANE.REACH[0] && this.vr < 0) || (this.r >= CRANE.REACH[1] && this.vr > 0)) this.vr = 0;
    const hT = Math.min(HOOK_TOP, this.hT);
    this.h += Math.max(-10 * dtc, Math.min(7 * dtc, hT - this.h));
    // pendolo: il carrello accelera, la bocchetta resta indietro e poi oscilla (smorzata; più rigida vicino a terra)
    const px = Math.sin(this.yaw) * this.r, pz = Math.cos(this.yaw) * this.r;
    if (Number.isNaN(this.p0.x)) this.p0.set(px, pz);
    const vx = (px - this.p0.x) / dtc, vz = (pz - this.p0.y) / dtc;
    const ax = (vx - this.v0.x) / dtc, az = (vz - this.v0.y) / dtc;
    this.p0.set(px, pz);
    this.v0.set(vx, vz);
    const L = Math.max(1, CRANE.H - 0.3 - this.h);
    const k = 9.8 / L, c = 1.8;
    this.swv.x += (-k * this.sw.x - c * this.swv.x - Math.max(-30, Math.min(30, ax)) * 0.7) * dtc;
    this.swv.y += (-k * this.sw.y - c * this.swv.y - Math.max(-30, Math.min(30, az)) * 0.7) * dtc;
    this.sw.addScaledVector(this.swv, dtc);
    const lim = L * 0.3;
    if (this.sw.length() > lim) this.sw.setLength(lim);
  }
  /** Gancio in coordinate della gru. */
  hookLocal(out: THREE.Vector3) {
    return out.set(Math.sin(this.yaw) * this.r + this.sw.x, this.h, Math.cos(this.yaw) * this.r + this.sw.y);
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
/** Mette il modello nella posa dello stato. */
export function poseCrane(m: CraneModel, c: { yaw: number; r: number; h: number; sw: THREE.Vector2 }) {
  m.slew.rotation.y = c.yaw;
  m.trolley.position.z = c.r;
  m.hook.position.set(Math.sin(c.yaw) * c.r + c.sw.x, c.h, Math.cos(c.yaw) * c.r + c.sw.y);
  m.hook.rotation.y = c.yaw;
  _a.set(Math.sin(c.yaw) * c.r, CRANE.H - 0.45, Math.cos(c.yaw) * c.r); // sotto il carrello
  _b.copy(m.hook.position).setY(m.hook.position.y + 0.6);
  const d = _b.sub(_a);
  const len = d.length();
  m.cable.position.copy(_a).addScaledVector(d, 0.5);
  m.cable.quaternion.copy(_q.setFromUnitVectors(UP, d.multiplyScalar(1 / Math.max(1e-4, len))));
  m.cable.scale.set(1, len, 1);
}
