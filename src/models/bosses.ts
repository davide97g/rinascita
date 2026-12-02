// I sei boss di rifiuti, uno per zona: creature colossali fatte coi rifiuti del gioco (stessi modelli e marchi finti).
// Ogni boss è fatto di "pezzi" (InstancedMesh per arto e tipo, geometria semplificata con meshoptimizer) che si
// staccano uno alla volta quando lo aspiri, più qualche decorazione fatta col kit (occhi, bocca, corona) fusa con
// optimizeModel. Origine: centro della base a terra, fronte verso +Z. ≤ ~15k triangoli ciascuno.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { trashGeometry, trashMaterial } from './trash';
import { PI, box, cyl, glow, mat, mesh, metal, rbox, sphere, torus } from './kit';
import { optimizeModel } from './optimize';

/** Pronto quando meshoptimizer è caricato (le geometrie semplificate servono per costruire i boss). */
export const bossKitReady = MeshoptSimplifier.ready;

// ---------- geometrie dei pezzi: rifiuti semplificati a un numero di triangoli ----------
const liteCache = new Map<string, THREE.BufferGeometry>();
export function liteGeometry(id: string, tris: number): THREE.BufferGeometry {
  const key = id + ':' + tris;
  let g = liteCache.get(key);
  if (g) return g;
  const src0 = trashGeometry(id);
  g = src0;
  try {
    const src = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color', 'uv']) if (src0.attributes[k]) src.setAttribute(k, src0.attributes[k]);
    if (src0.index) src.setIndex(src0.index);
    const m = mergeVertices(src, 1e-5);
    const idx = new Uint32Array(m.index!.array);
    const target = Math.max(12, Math.floor(tris) * 3);
    if (idx.length > target) {
      const pos = m.attributes.position.array as Float32Array;
      let [out] = MeshoptSimplifier.simplify(idx, pos, 3, target, 0.03, []);
      // pezzi fatti di tante parti staccate non scendono: grana grossa, alzando l'errore finché ci stanno
      for (let err = 0.05; out.length > target * 1.3 && err < 0.5; err *= 1.6) out = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target, err)[0];
      if (out.length >= 3) {
        m.setIndex(new THREE.BufferAttribute(out, 1));
        m.computeBoundingSphere();
        g = m;
      }
    }
  } catch {
    g = src0;
  }
  liteCache.set(key, g);
  return g;
}
const triCount = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ---------- tipi ----------
export type BossPart = { kind: string; limb: number; local: THREE.Matrix4; order: number; im: THREE.InstancedMesh; idx: number; size: number; gone: boolean };
export type BossAnimState = { suck: number; hurt: number; hp: number; dead: number };
export type BossModel = {
  group: THREE.Group;
  limbs: THREE.Object3D[];
  parts: BossPart[];
  /** Raggio d'ingombro (m) e altezza: collisione, portata del risucchio, barra. */
  radius: number;
  height: number;
  tris: number;
  hide(i: number): void;
  partWorld(i: number, out: THREE.Matrix4): THREE.Matrix4;
  anim(t: number, dt: number, st: BossAnimState): void;
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ---------- costruttore ----------
class Builder {
  root = new THREE.Group();
  /** Corpo interno: lo muove l'animazione comune (respiro, tremito, schiacciamento, inclinazione). */
  inner = new THREE.Group();
  limbs: THREE.Object3D[] = [];
  parts: Omit<BossPart, 'im' | 'idx'>[] = [];
  tris: Record<string, number> = {};
  constructor() {
    this.root.add(this.inner);
    this.limbs.push(this.inner);
  }
  /** Nuovo arto (pivot) agganciato a un altro, nella sua posizione locale. */
  limb(parent: number, p: [number, number, number], r: [number, number, number] = [0, 0, 0]) {
    const o = new THREE.Group();
    o.position.set(...p);
    o.rotation.set(...r);
    o.userData.r0 = o.rotation.clone();
    o.userData.p0 = o.position.clone();
    this.limbs[parent].add(o);
    this.limbs.push(o);
    return this.limbs.length - 1;
  }
  /** Un pezzo di rifiuto (staccabile). order basso = si stacca prima. */
  add(kind: string, limb: number, p: [number, number, number], r: [number, number, number], s: number | [number, number, number], order = 0, tris = 200) {
    _q.setFromEuler(_e.set(r[0], r[1], r[2]));
    return this.addQ(kind, limb, _p.set(...p), _q, s, order, tris);
  }
  addQ(kind: string, limb: number, p: THREE.Vector3, q: THREE.Quaternion, s: number | [number, number, number], order = 0, tris = 200) {
    const sc = typeof s === 'number' ? _s.setScalar(s) : _s.set(...s);
    const local = new THREE.Matrix4().compose(p, q, sc);
    this.tris[kind] = Math.max(this.tris[kind] || 0, tris);
    this.parts.push({ kind, limb, local, order, size: Math.max(sc.x, sc.y, sc.z), gone: false });
  }
  deco(limb: number, ...o: THREE.Object3D[]) {
    for (const x of o) this.limbs[limb].add(x);
  }
  finish(radius: number, height: number, anim: (t: number, dt: number, st: BossAnimState) => void): BossModel {
    // un'InstancedMesh per (arto, tipo)
    const bins = new Map<string, number[]>();
    this.parts.forEach((pt, i) => {
      const k = pt.limb + '|' + pt.kind;
      let a = bins.get(k);
      if (!a) bins.set(k, (a = []));
      a.push(i);
    });
    const parts = this.parts as BossPart[];
    let tris = 0;
    for (const [k, ids] of bins) {
      const [limb, kind] = [Number(k.split('|')[0]), k.split('|')[1]];
      const geo = liteGeometry(kind, this.tris[kind]);
      const im = new THREE.InstancedMesh(geo, trashMaterial, ids.length);
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      ids.forEach((pi, j) => {
        im.setMatrixAt(j, parts[pi].local);
        parts[pi].im = im;
        parts[pi].idx = j;
      });
      tris += triCount(geo) * ids.length;
      this.limbs[limb].add(im);
    }
    // anim comune + quella del boss; optimizeModel fonde le decorazioni ferme
    const inner = this.inner;
    const full = (t: number, dt: number, st: BossAnimState) => {
      const br = Math.sin(t * 1.7) * 0.015;
      const h = st.hurt;
      inner.scale.set(1 + h * 0.07 - br * 0.5, 1 - h * 0.12 + br, 1 + h * 0.07 - br * 0.5);
      inner.rotation.x = st.suck * 0.1 + Math.sin(t * 23) * 0.012 * st.suck + h * 0.06;
      inner.rotation.z = Math.sin(t * 0.9) * 0.03 + Math.sin(t * 31) * 0.01 * st.suck;
      inner.position.x = Math.sin(t * 41) * 0.05 * st.suck;
      anim(t, dt, st);
    };
    optimizeModel(
      this.root,
      () => {
        let t = 0;
        for (const suck of [0, 1]) for (const hp of [1, 0.5]) for (let i = 0; i < 8; i++) full((t += 0.37), 0.05, { suck, hurt: i % 2, hp, dead: 0 });
      },
      this.limbs,
    );
    full(0, 0.016, { suck: 0, hurt: 0, hp: 1, dead: 0 });
    let deco = 0;
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m as any).isInstancedMesh) deco += triCount(m.geometry);
      else if ((m as any).isInstancedMesh && !parts.some((p) => p.im === m)) deco += triCount(m.geometry) * (m as THREE.InstancedMesh).count;
    });
    this.root.userData.trisParts = Math.round(tris);
    this.root.userData.trisDeco = Math.round(deco);
    tris += deco;
    const limbs = this.limbs;
    return {
      group: this.root,
      limbs,
      parts,
      radius,
      height,
      tris: Math.round(tris),
      hide(i) {
        const p = parts[i];
        if (p.gone) return;
        p.gone = true;
        p.im.setMatrixAt(p.idx, ZERO);
        p.im.instanceMatrix.needsUpdate = true;
      },
      partWorld(i, out) {
        const p = parts[i];
        limbs[p.limb].updateWorldMatrix(true, false);
        return out.multiplyMatrices(limbs[p.limb].matrixWorld, p.local);
      },
      anim: full,
    };
  }
}

// ---------- decorazioni: occhi, bocche ----------
/** Occhio a palla (bianco + pupilla + luccichio). Il gruppo si schiaccia in y per sbattere le palpebre. */
function googly(r: number, iris = 0x2a2a30) {
  const g = new THREE.Group();
  g.add(mesh(sphere(r, 16, 10), mat(0xffffff, { rough: 0.25 })));
  g.add(mesh(sphere(r * 0.52, 12, 8), mat(iris, { rough: 0.3 }), { p: [0, 0, r * 0.8], s: [1, 1, 0.45] }));
  g.add(mesh(sphere(r * 0.3, 10, 6), mat(0x0c0c10, { rough: 0.15 }), { p: [0, 0, r * 0.96], s: [1, 1, 0.45] }));
  g.add(mesh(sphere(r * 0.11, 6, 4), glow(0xffffff, 1.4), { p: [r * 0.16, r * 0.18, r * 1.08] }));
  return g;
}
/** Occhio cattivo luminoso (regge il bloom). */
function angry(r: number, color: number) {
  const g = new THREE.Group();
  g.add(mesh(sphere(r, 16, 10), glow(color, 2.6), { s: [1, 0.62, 0.5] }));
  g.add(mesh(sphere(r * 0.35, 10, 8), mat(0x101010), { p: [0, -r * 0.05, r * 0.38], s: [1, 1.2, 0.4] }));
  return g;
}
/** Sopracciglio: barra scura inclinata. */
const brow = (w: number, h: number, x: number, y: number, z: number, tilt: number, color = 0x1d1f24) => mesh(rbox(w, h, h * 0.9, h * 0.4, 1), mat(color, { rough: 0.7 }), { p: [x, y, z], r: [0, 0, tilt] });
/** Bocca: fessura scura con denti a blocchetti. */
function mouth(w: number, h: number, teeth: number, toothCol = 0xf4f0e0) {
  const g = new THREE.Group();
  g.add(mesh(rbox(w, h, 0.25, h * 0.45, 2), mat(0x3a0f12, { rough: 0.8 })));
  const tw = (w * 0.8) / teeth;
  for (let i = 0; i < teeth; i++) {
    const x = -w * 0.4 + tw * (i + 0.5);
    g.add(mesh(box(tw * 0.8, h * 0.32, 0.12), mat(toothCol, { rough: 0.4 }), { p: [x, h * 0.28, 0.12] }));
    if (i % 2) g.add(mesh(box(tw * 0.8, h * 0.28, 0.12), mat(toothCol, { rough: 0.4 }), { p: [x, -h * 0.3, 0.12] }));
  }
  return g;
}
/** Sbatte le palpebre ogni tanto (gruppo occhi). */
const blink = (t: number, seed: number) => {
  const k = (t * 0.37 + seed) % 3.3;
  return k < 0.12 ? 0.12 : 1;
};
/** Punti su un ellissoide (fibonacci): normale e posizione. */
function shell(n: number, rx: number, ry: number, rz: number, cy: number, f: (p: THREE.Vector3, nrm: THREE.Vector3, i: number) => void) {
  const ga = PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2, r = Math.sqrt(1 - y * y), a = i * ga;
    const nrm = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const p = new THREE.Vector3(nrm.x * rx, cy + nrm.y * ry, nrm.z * rz);
    f(p, new THREE.Vector3(nrm.x / rx, nrm.y / ry, nrm.z / rz).normalize(), i);
  }
}
/** Rotazione che porta l'alto del pezzo verso la normale (blend 0..1) con un'imbardata. */
function toward(nrm: THREE.Vector3, blend: number, yaw: number) {
  _n.copy(UP).lerp(nrm, blend).normalize();
  return new THREE.Quaternion().setFromUnitVectors(UP, _n).multiply(_q2.setFromAxisAngle(UP, yaw));
}

// =====================================================================================
// 0. Il Materassone (cortile): un materasso gigante in piedi, con le molle per denti
// =====================================================================================
function materassone(): BossModel {
  const b = new Builder(), R = rng(11);
  const S = 3; // materasso: 0.96 × 0.42 × 2.04 → in piedi 2.9 × 6.1 × 1.26
  const hips = 2.6;
  const legL = b.limb(0, [-0.75, hips, 0]), legR = b.limb(0, [0.75, hips, 0]);
  const body = b.limb(0, [0, hips, 0]);
  // corpo: il materassone (si stacca per ultimo)
  b.add('materasso', body, [0, 1.02 * S + 0.1, -0.21 * 4], [PI / 2, 0, 0], [3.2, 3, 4], 9, 700);
  const top = 2.04 * S + 0.1, front = 0.21 * 4 + 0.02, back = -0.21 * 4 - 0.02;
  // faccia: occhioni, sopracciglia, bocca con le molle
  const eyes = new THREE.Group();
  eyes.position.set(0, top - 1.45, front + 0.18);
  const eL = googly(0.52, 0x3a6ad0), eR = googly(0.6, 0x3a6ad0);
  eL.position.x = -0.66;
  eR.position.x = 0.7;
  eyes.add(eL, eR);
  b.deco(body, eyes, brow(0.8, 0.16, -0.66, top - 0.72, front + 0.15, 0.25, 0x6b4a8a), brow(0.8, 0.16, 0.72, top - 0.7, front + 0.15, -0.3, 0x6b4a8a));
  const jaw = new THREE.Group();
  jaw.position.set(0, top - 3, front + 0.08);
  jaw.add(mesh(rbox(1.7, 0.95, 0.2, 0.3, 2), mat(0x3a0f12, { rough: 0.8 })));
  for (let i = 0; i < 5; i++) {
    const coil = mesh(torus(0.13, 0.035, 5, 10), metal(0xd8dde4, 0.35), { p: [-0.56 + i * 0.28, 0.32, 0.12], r: [PI / 2, 0, 0] });
    const coil2 = mesh(torus(0.13, 0.035, 5, 10), metal(0xd8dde4, 0.35), { p: [-0.5 + i * 0.25, -0.3, 0.12], r: [PI / 2, 0, 0] });
    jaw.add(coil, coil2);
  }
  // una molla che spunta storta dalla testa
  b.deco(body, jaw, ...[0, 1, 2, 3].map((i) => mesh(torus(0.16, 0.04, 5, 10), metal(0xd8dde4, 0.35), { p: [0.9, top + 0.08 + i * 0.17, 0], r: [PI / 2 + 0.2, 0, 0] })));
  // macchie e cuciture (decorazioni ferme)
  b.deco(body, mesh(sphere(0.5, 12, 8), mat(0xd9c27a, { rough: 0.9 }), { p: [-0.8, 1.6, front - 0.18], s: [1.3, 0.8, 0.3] }));
  // braccia: materassi arrotolati che penzolano, mani a sacco
  const armL = b.limb(body, [-1.75, top - 1.4, 0.05], [0, 0, -0.25]), armR = b.limb(body, [1.75, top - 1.4, 0.05], [0, 0, 0.25]);
  for (const [a, sx] of [[armL, -1], [armR, 1]] as const) {
    b.add('materasso', a, [0, -1.25, 0], [-PI / 2, 0, PI / 2], [1.1, 1.3, 1.25], 6, 400);
    b.add('sacco', a, [sx * 0.05, -3.15, 0], [PI, 0.4, 0], 2.6, 6);
    b.add('pacco', a, [0, -0.1, 0], [0, 0.3, 0], 2, 5);
  }
  // gambe: pile di pacchi Amazzone, piedi a cartone della pizza
  for (const [l, side] of [[legL, -1], [legR, 1]] as const) {
    for (let i = 0; i < 3; i++) b.add('pacco', l, [0, -hips + i * 0.86, 0], [0, (R() - 0.5) * 0.4 + side * 0.1, 0], [2.6, 2.9, 2.6], 8, 160);
    b.add('pizza', l, [side * 0.1, -hips - 0.02, 0.35], [0, 0, 0], [3.2, 0.8, 3.6], 7, 160);
  }
  // roba appiccicata addosso: si stacca per prima
  const stuck = ['pizza', 'lattina', 'bottiglia', 'patatine', 'sacco', 'lattina2', 'bicchiere', 'prongles', 'pacco', 'bottiglia2'];
  for (let i = 0; i < 30; i++) {
    const kind = stuck[i % stuck.length];
    const small = ['lattina', 'lattina2', 'bottiglia', 'bottiglia2', 'bicchiere', 'prongles'].includes(kind);
    const s = small ? 5 + R() * 2 : kind === 'sacco' ? 2.2 : 2.6 + R();
    const side = i % 3;
    let x = (R() - 0.5) * 2.6, y = 0.4 + R() * (top - 0.6), z = side === 0 ? front : side === 1 ? back : 0;
    if (side === 0 && Math.abs(x) < 1.25 && y > top - 3.6) x = Math.sign(x || 1) * (1.15 + R() * 0.25); // non sulla faccia
    if (side === 2) {
      x = (R() < 0.5 ? -1 : 1) * 1.55;
      z = (R() - 0.5) * 1.4;
    }
    const rot: [number, number, number] = side === 2 ? [R() * 6, 0, Math.sign(x) * -PI / 2] : side === 0 ? [PI / 2, R() * 6, 0] : [-PI / 2, R() * 6, 0];
    b.add(kind, body, [x, y, z], rot, s, 0 + R(), small ? 110 : 170);
  }
  // capelli: bottiglie e lattine in cima
  for (let i = 0; i < 7; i++) b.add(i % 2 ? 'lattina' : 'bottiglia', body, [-1.2 + i * 0.4, top + 0.05, (R() - 0.5) * 0.6], [R() * 0.6, R() * 6, PI / 2 + (R() - 0.5) * 0.8], 6, 1 + R(), 110);
  return b.finish(2.3, 9, (t, _dt, st) => {
    const w = 1 + st.suck * 2;
    b.limbs[armL].rotation.z = -0.25 - Math.sin(t * 2.1) * 0.18 * w;
    b.limbs[armR].rotation.z = 0.25 + Math.sin(t * 2.1 + 1) * 0.18 * w;
    b.limbs[armL].rotation.x = Math.sin(t * 1.3) * 0.2 - st.suck * 0.6;
    b.limbs[armR].rotation.x = Math.sin(t * 1.3 + 2) * 0.2 - st.suck * 0.6;
    b.limbs[body].rotation.y = Math.sin(t * 0.8) * 0.08;
    b.limbs[legL].rotation.x = Math.sin(t * 2.4) * 0.05;
    b.limbs[legR].rotation.x = -Math.sin(t * 2.4) * 0.05;
    eyes.scale.y = blink(t, 0.3) * (1 - st.suck * 0.35);
    eL.rotation.y = Math.sin(t * 1.1) * 0.3;
    eR.rotation.y = Math.sin(t * 1.1 + 0.5) * 0.3;
    jaw.position.y = top - 3 - Math.abs(Math.sin(t * (st.suck ? 9 : 1.5))) * (0.12 + st.suck * 0.25);
    jaw.scale.y = 1 + st.suck * 0.4;
  });
}

// =====================================================================================
// 1. Re dei Sacchi (discarica): un re-budino di sacchi neri con la corona di lattine
// =====================================================================================
function reDeiSacchi(): BossModel {
  const b = new Builder(), R = rng(23);
  const cy = 3.1, rx = 3.3, ry = 2.9, rz = 3.0;
  const body = b.limb(0, [0, 0, 0]);
  // cuore: un sacco gigante (decorazione che si sgonfia con la vita)
  const core = mesh(sphere(1, 24, 16), mat(0x1d1f24, { rough: 0.35 }), { p: [0, cy, 0], s: [rx * 0.92, ry * 0.95, rz * 0.92] });
  b.deco(body, core);
  // nodo del sacco in cima, sotto la corona
  b.deco(body, mesh(sphere(0.6, 12, 8), mat(0x1d1f24, { rough: 0.35 }), { p: [0, cy + ry * 0.95, 0], s: [1, 0.6, 1] }));
  shell(46, rx, ry, rz, cy, (p, nrm, i) => {
    if (nrm.y < -0.55 || nrm.y > 0.86) return; // sotto e in cima (la corona): niente
    const face = nrm.z > 0.62 && nrm.y > -0.35 && nrm.y < 0.62;
    if (face) return;
    const cape = nrm.z < -0.45 && nrm.y < 0.45;
    const kind = cape ? (i % 3 ? 'pizza' : 'pacco') : i % 9 === 4 ? 'gomma' : 'sacco';
    const s = kind === 'sacco' ? 3.1 + R() * 0.8 : kind === 'gomma' ? 3.2 : 3.6;
    b.addQ(kind, body, p.set(p.x * 0.93, p.y, p.z * 0.93), toward(nrm, kind === 'sacco' ? 0.55 : 0.95, R() * 6), s, (p.y > cy + 1 ? 0 : 1) + R(), kind === 'sacco' ? 170 : 160);
  });
  // faccia
  const eyes = new THREE.Group();
  eyes.position.set(0, cy + 0.9, rz * 0.86);
  const eL = angry(0.55, 0xffd23a), eR = angry(0.55, 0xffd23a);
  eL.position.x = -0.95;
  eR.position.x = 0.95;
  eyes.add(eL, eR);
  const mo = mouth(2.2, 0.75, 7);
  mo.position.set(0, cy - 0.35, rz * 0.9);
  b.deco(body, eyes, mo, brow(1.1, 0.24, -0.95, cy + 1.55, rz * 0.83, -0.35), brow(1.1, 0.24, 0.95, cy + 1.55, rz * 0.83, 0.35));
  // corona: anello d'oro + lattine Moca Mola in piedi + gemme
  const crown = b.limb(body, [0, cy + ry * 1.02, 0]);
  b.deco(crown, mesh(torus(1.35, 0.18, 8, 28), metal(0xffc83a, 0.25), { r: [PI / 2, 0, 0] }));
  for (let i = 0; i < 3; i++) b.deco(crown, mesh(sphere(0.2, 10, 8), glow([0xff3a5a, 0x3aa0ff, 0x48c25a][i], 1.6), { p: [Math.sin(i * 2.1 - 2.1) * 1.4, 0.15, Math.cos(i * 2.1 - 2.1) * 1.4] }));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2;
    b.add(i % 2 ? 'lattina2' : 'lattina', crown, [Math.sin(a) * 1.3, -0.02, Math.cos(a) * 1.3], [0, a, PI / 2], 13, 3 + R() * 0.3, 120);
  }
  // braccia: catene di sacchi, bracciale a gomma, scettro (cono stradale... in piedi su una bottiglia)
  const armL = b.limb(body, [-rx * 0.9, cy + 0.2, 0.2], [0, 0, -0.5]), armR = b.limb(body, [rx * 0.9, cy + 0.2, 0.2], [0, 0, 0.5]);
  for (const [a, sx] of [[armL, -1], [armR, 1]] as const) {
    for (let i = 0; i < 3; i++) b.add('sacco', a, [sx * 0.1, -0.6 - i * 0.95, 0], [PI * (i % 2), R() * 6, sx * 0.2], 2.6 - i * 0.2, 2 + R(), 160);
    b.add('gomma', a, [0, -2.15, 0], [0, 0, 0], 2.6, 2.5, 160);
  }
  const scepter = b.limb(armR, [0.2, -3.3, 0.5], [0.4, 0, 0]);
  b.deco(scepter, mesh(cyl(0.1, 0.1, 3.2, 8), metal(0xffc83a, 0.3), { p: [0, 1, 0] }), mesh(sphere(0.42, 14, 10), glow(0xff3a5a, 1.8), { p: [0, 2.7, 0] }));
  return b.finish(3.2, 8, (t, _dt, st) => {
    const w = 1 + st.suck * 1.5;
    b.limbs[armL].rotation.z = -0.5 - Math.sin(t * 1.6) * 0.25 * w;
    b.limbs[armR].rotation.z = 0.5 + Math.sin(t * 1.6 + 1.5) * 0.3 * w;
    b.limbs[armR].rotation.x = -0.3 + Math.sin(t * 1.1) * 0.25;
    b.limbs[crown].rotation.z = Math.sin(t * 1.3) * 0.08;
    b.limbs[crown].position.y = cy + ry * 1.02 + Math.abs(Math.sin(t * 2.6)) * 0.08 * w;
    b.limbs[body].rotation.y = Math.sin(t * 0.6) * 0.1;
    const k = 0.75 + st.hp * 0.25;
    core.scale.set(rx * 0.92 * k, ry * 0.95 * k, rz * 0.92 * k);
    eyes.scale.y = blink(t, 1.1);
    mo.scale.y = 1 + Math.abs(Math.sin(t * 7)) * st.suck * 0.6;
  });
}

// =====================================================================================
// 2. Frigo-Kong (periferia): gorilla di frigoriferi che si batte il petto
// =====================================================================================
function frigoKong(): BossModel {
  const b = new Builder(), R = rng(37);
  const hips = 2.4;
  const legL = b.limb(0, [-1.35, hips, 0]), legR = b.limb(0, [1.35, hips, 0]);
  const torso = b.limb(0, [0, hips, 0], [0.22, 0, 0]);
  // torace: tre frighi in piedi + uno coricato sulle spalle
  const F = 2.15; // frigo 0.64 × 1.61 × 0.82 → 1.38 × 3.46 × 1.76
  for (let i = -1; i <= 1; i++) b.add('frigo', torso, [i * 1.42, 0, 0], [0, (R() - 0.5) * 0.12, (R() - 0.5) * 0.05], F, i === 0 ? 8 : 4, 460);
  b.add('frigo', torso, [0, 1.61 * F + 0.05, -0.1], [0, 0, PI / 2], [2.6, 1.75, 2.4], 8, 460);
  b.add('tv', torso, [0, 1.55, 0.86], [PI / 2 - 0.05, 0, 0], 1.6, 1, 160);
  b.add('condizionatore', torso, [0, 2.2, -1.05], [0, PI, 0], 2.2, 1, 220);
  for (let i = 0; i < 4; i++) b.add('microonde', torso, [(i % 2 ? 1 : -1) * (1.2 + R() * 0.6), 3.65 + 0.6 * R(), -0.6 + R() * 0.6], [0, R() * 6, 0], 1.8, 0 + R(), 150);
  // testa: frigo coricato, occhi rossi, sopracciglio, mascella a microonde che si apre
  const top = 1.61 * F + 1.75 * 0.64;
  const head = b.limb(torso, [0, top + 0.1, 0.6]);
  b.add('frigo', head, [0, 0, 0], [0, 0, PI / 2], [1.6, 1.55, 2], 9, 460);
  const zf = 0.82 * 2 * 0.5 + 0.06;
  const eyes = new THREE.Group();
  eyes.position.set(0, 0.72, zf + 0.05);
  const eL = angry(0.32, 0xff3a2a), eR = angry(0.32, 0xff3a2a);
  eL.position.x = -0.55;
  eR.position.x = 0.55;
  eyes.add(eL, eR);
  b.deco(head, eyes, brow(2.3, 0.3, 0, 1.08, zf + 0.1, 0, 0x2b3140));
  b.deco(head, mesh(box(0.6, 0.2, 0.08), mat(0x7a2b2b), { p: [0, 0.36, zf + 0.04] })); // narici
  const jaw = b.limb(head, [0, 0.05, zf - 0.25]);
  b.add('microonde', jaw, [0, -0.5, 0.2], [0, PI / 2, 0], [1.8, 1.4, 1.5], 9, 150);
  const jm = mouth(1.5, 0.4, 6);
  jm.position.set(0, -0.12, 0.62);
  b.deco(jaw, jm);
  // braccia lunghe: frigo + frigo + pugno a lavatrice
  const armL = b.limb(torso, [-2.85, 4.4, 0.2], [0.3, 0, -0.2]), armR = b.limb(torso, [2.85, 4.4, 0.2], [0.3, 0, 0.2]);
  const foreL = b.limb(armL, [0, -2.5, 0], [-0.5, 0, 0]), foreR = b.limb(armR, [0, -2.5, 0], [-0.5, 0, 0]);
  for (const [a, f] of [[armL, foreL], [armR, foreR]] as const) {
    b.add('frigo', a, [0, -2.55, 0], [0, PI / 2, 0], [1.9, 1.58, 1.7], 3, 460);
    b.add('frigo', f, [0, -2.4, 0], [0, -PI / 2, 0], [1.8, 1.5, 1.6], 5, 460);
    b.add('lavatrice', f, [0, -3.3, 0.1], [0, PI / 2, 0], 1.9, 5, 300);
  }
  // gambe corte: lavastoviglie, piedi a microonde
  for (const [l, sx] of [[legL, -1], [legR, 1]] as const) {
    b.add('lavastoviglie', l, [0, -hips + 0.6, 0], [0, PI / 2 + sx * 0.1, 0], [1.9, 2.1, 1.6], 7, 260);
    b.add('microonde', l, [sx * 0.1, -hips, 0.5], [0, 0, 0], [2.2, 1.6, 2], 6, 150);
  }
  return b.finish(3.6, 9.5, (t, _dt, st) => {
    // si batte il petto: più forte quando lo aspiri
    const beat = st.suck > 0.1 ? Math.max(0, Math.sin(t * 9)) : Math.max(0, Math.sin(t * 1.4)) * Math.max(0, Math.sin(t * 0.31) - 0.5) * 2;
    const beat2 = st.suck > 0.1 ? Math.max(0, Math.sin(t * 9 + PI)) : 0;
    b.limbs[armL].rotation.x = 0.3 - beat * 1.4 + Math.sin(t * 1.2) * 0.1;
    b.limbs[armR].rotation.x = 0.3 - (st.suck > 0.1 ? beat2 : beat) * 1.4 + Math.sin(t * 1.2 + 1) * 0.1;
    b.limbs[armL].rotation.z = -0.2 + beat * 0.6;
    b.limbs[armR].rotation.z = 0.2 - (st.suck > 0.1 ? beat2 : beat) * 0.6;
    b.limbs[foreL].rotation.x = -0.5 - beat * 1.2;
    b.limbs[foreR].rotation.x = -0.5 - (st.suck > 0.1 ? beat2 : beat) * 1.2;
    b.limbs[head].rotation.y = Math.sin(t * 0.7) * 0.25;
    b.limbs[head].rotation.x = -0.15 + Math.sin(t * 1.9) * 0.05;
    b.limbs[jaw].rotation.x = 0.1 + Math.abs(Math.sin(t * (st.suck ? 6 : 1.2))) * (0.15 + st.suck * 0.35);
    b.limbs[torso].rotation.x = 0.22 + Math.sin(t * 1.4) * 0.04;
    b.limbs[legL].rotation.z = Math.sin(t * 2) * 0.04;
    b.limbs[legR].rotation.z = Math.sin(t * 2) * 0.04;
    eyes.scale.y = blink(t, 2.2);
  });
}

// =====================================================================================
// 3. Il Ciclope di copertoni (valle): omone di gomme Pirello con un occhio solo e una Fiot Pando per clava
// =====================================================================================
function ciclope(): BossModel {
  const b = new Builder(), R = rng(41);
  const legH = 4.2;
  const legL = b.limb(0, [-1.55, legH, 0]), legR = b.limb(0, [1.55, legH, 0]);
  for (const [l, sx] of [[legL, -1], [legR, 1]] as const)
    for (let i = 0; i < 6; i++) b.add('gomma', l, [sx * (R() - 0.5) * 0.15, -legH + i * 0.7, (R() - 0.5) * 0.15], [(R() - 0.5) * 0.1, R() * 6, (R() - 0.5) * 0.1], [3.4 - i * 0.12, 3.2, 3.4 - i * 0.12], 6 + i * 0.1, 200);
  const torso = b.limb(0, [0, legH, 0]);
  for (let i = 0; i < 5; i++) {
    const s = [5.2, 5.8, 6.2, 6, 5.2][i];
    b.add('gomma', torso, [(R() - 0.5) * 0.2, i * 0.95, 0], [(R() - 0.5) * 0.08, R() * 6, (R() - 0.5) * 0.08], [s, 4.3, s], 3 + i * 0.2, 300);
  }
  // cintura: gommine piccole attorno alla pancia (si staccano per prime)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    b.add('gomma', torso, [Math.sin(a) * 2.05, 1.2, Math.cos(a) * 1.95], [PI / 2, a, 0], 1.8, R(), 200);
  }
  // testa: copertone gigante in piedi, con l'occhio nel buco
  const head = b.limb(torso, [0, 4.75, 0.1]);
  const HS = 8.4;
  b.add('gomma', head, [0, 2.75, -0.55], [PI / 2, 0, 0], [HS, 7.5, HS], 9, 420);
  const eye = new THREE.Group();
  eye.position.set(0, 2.75, 0.4);
  const ball = googly(1.25, 0x48a83a);
  eye.add(ball);
  b.deco(head, eye);
  b.deco(head, brow(2.2, 0.36, 0, 4.4, 0.85, 0.08, 0x2a2b2f));
  // bocca: sorriso storto sotto la testa
  const mo = mouth(1.7, 0.5, 5);
  mo.position.set(0, 0.55, 1.1);
  mo.rotation.z = 0.12;
  b.deco(head, mo);
  // braccia: gomme impilate (omino Pirello), clava = Fiot Pando
  const armL = b.limb(torso, [-3.2, 3.9, 0], [0, 0, -0.35]), armR = b.limb(torso, [3.2, 3.9, 0], [0, 0, 0.35]);
  const foreL = b.limb(armL, [0, -2.2, 0]), foreR = b.limb(armR, [0, -2.2, 0], [-0.6, 0, 0]);
  for (const [a, f] of [[armL, foreL], [armR, foreR]] as const) {
    for (let i = 0; i < 3; i++) b.add('gomma', a, [0, -0.5 - i * 0.62, 0], [0, R() * 6, 0], [2.8, 2.7, 2.8], 2 + R(), 180);
    for (let i = 0; i < 3; i++) b.add('gomma', f, [0, -0.3 - i * 0.6, 0], [0, R() * 6, 0], [2.5 - i * 0.15, 2.6, 2.5 - i * 0.15], 4 + R(), 180);
  }
  const club = b.limb(foreR, [0, -2.1, 0.2], [-1.2, 0, 0]);
  b.add('auto', club, [0, -0.3, 1.9], [PI / 2, 0, 0], 1.2, 7, 1300);
  return b.finish(3.6, 12, (t, _dt, st) => {
    const sw = Math.sin(t * 1.3);
    b.limbs[armR].rotation.x = -0.4 + sw * 0.45 - st.suck * 0.8 * Math.max(0, Math.sin(t * 5));
    b.limbs[armR].rotation.z = 0.35 + Math.sin(t * 0.9) * 0.1;
    b.limbs[armL].rotation.z = -0.35 - Math.sin(t * 1.7) * 0.15 * (1 + st.suck * 2);
    b.limbs[armL].rotation.x = Math.sin(t * 1.1) * 0.2;
    b.limbs[foreL].rotation.x = -0.3 - Math.sin(t * 1.7) * 0.25;
    b.limbs[head].rotation.y = Math.sin(t * 0.5) * 0.3;
    b.limbs[head].rotation.z = Math.sin(t * 0.8) * 0.05;
    b.limbs[legL].position.y = legH + Math.max(0, Math.sin(t * 2)) * 0.2;
    b.limbs[legR].position.y = legH + Math.max(0, -Math.sin(t * 2)) * 0.2;
    eye.scale.y = blink(t, 0.7) * (1 - st.suck * 0.25);
    ball.rotation.y = Math.sin(t * 1.3) * 0.35;
    ball.rotation.x = Math.sin(t * 0.7) * 0.15;
  });
}

// =====================================================================================
// 4. Montagna di Moca Mola (pianura): vulcano di distributori che erutta lattine
// =====================================================================================
function montagna(): BossModel {
  const b = new Builder(), R = rng(53);
  const body = b.limb(0, [0, 0, 0]);
  // anelli di distributori inclinati verso il centro, la faccia davanti
  const rings: [number, number, number, number, number][] = [
    [11, 5.4, 0, 0.22, 2.1], // n, raggio, y, inclinazione, scala
    [8, 3.6, 3.4, 0.3, 1.9],
    [5, 1.85, 6.4, 0.42, 1.7],
  ];
  rings.forEach(([n, r, y, tilt, s], ri) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + (ri % 2) * 0.5) / n) * PI * 2;
      if (ri < 2 && Math.cos(a) > 0.9) continue; // la faccia
      const q = new THREE.Quaternion().setFromEuler(_e.set(-tilt, a + PI + (R() - 0.5) * 0.2, 0, 'YXZ'));
      b.addQ('distributore', body, new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r), q, s, 5 - ri * 1.5 + R() * 0.8 + (ri === 0 ? 3 : 0), 330);
    }
  });
  // la roccia sotto: un cono marrone Moca Mola (si vede tra i distributori)
  const rock = mesh(cyl(1.4, 6.2, 9.4, 18), mat(0x5a2a1a, { rough: 0.9, flat: true }), { p: [0, 4.6, 0] });
  b.deco(body, rock);
  // cratere che bolle (lago di Moca Mola)
  const lava = mesh(cyl(1.5, 1.5, 0.2, 20), glow(0xc0381a, 1.2), { p: [0, 9.25, 0] });
  b.deco(body, lava);
  // faccia
  const eyes = new THREE.Group();
  eyes.position.set(0, 5.6, 4.0);
  const eL = googly(0.95, 0xb02020), eR = googly(0.95, 0xb02020);
  eL.position.x = -1.25;
  eR.position.x = 1.25;
  eyes.add(eL, eR);
  const mo = mouth(3.2, 1.2, 8);
  mo.position.set(0, 3.2, 5.0);
  mo.rotation.x = -0.25;
  b.deco(body, eyes, mo, brow(1.6, 0.3, -1.25, 6.85, 3.9, -0.3, 0x3a1a10), brow(1.6, 0.3, 1.25, 6.85, 3.9, 0.3, 0x3a1a10));
  // bottiglie e lattine appiccicate (cadono per prime)
  for (let i = 0; i < 14; i++) {
    const a = R() * PI * 2, h = R() * 7.5, r = 5.9 - h * 0.62;
    if (Math.cos(a) > 0.82 && h > 2) continue;
    b.add(i % 2 ? 'bottiglia' : 'lattina', body, [Math.sin(a) * r, h + 0.3, Math.cos(a) * r], [R() * 6, a, R() * 6], i % 2 ? 7 : 9, R(), 110);
  }
  // braccetti: distributori coricati che salutano
  const armL = b.limb(body, [-5.2, 3.6, 0.4], [0, 0, 0.6]), armR = b.limb(body, [5.2, 3.6, 0.4], [0, 0, -0.6]);
  b.add('distributore', armL, [-0.2, 0, 0], [0, 0, PI / 2], 1.6, 2, 330);
  b.add('distributore', armR, [0.2, 0, 0], [0, 0, -PI / 2], 1.6, 2, 330);
  // fontana di lattine dal cratere (decorazione instanziata, non si stacca)
  const FN = 26;
  const fount = new THREE.InstancedMesh(liteGeometry('lattina', 90), trashMaterial, FN);
  fount.frustumCulled = false;
  fount.castShadow = true;
  b.deco(body, fount);
  const fm = new THREE.Matrix4(), fq = new THREE.Quaternion(), fs = new THREE.Vector3(), fp = new THREE.Vector3();
  return b.finish(5.6, 11, (t, _dt, st) => {
    b.limbs[armL].rotation.z = 0.6 + Math.sin(t * 2.2) * 0.35 * (1 + st.suck);
    b.limbs[armR].rotation.z = -0.6 - Math.sin(t * 2.2 + 1.2) * 0.35 * (1 + st.suck);
    eyes.scale.y = blink(t, 0.2) * (1 - st.suck * 0.3);
    eL.rotation.y = eR.rotation.y = Math.sin(t * 0.9) * 0.3;
    mo.scale.y = 1 + Math.abs(Math.sin(t * 2.5)) * 0.25 + st.suck * 0.5;
    (lava.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + Math.sin(t * 3) * 0.3;
    const rate = 1 + st.suck * 1.5;
    for (let i = 0; i < FN; i++) {
      const k = ((t * 0.6 * rate + i / FN) % 1), a = i * 2.39, tt = k * 1.5;
      const r = 0.6 + tt * (2 + (i % 5) * 0.6);
      fp.set(Math.sin(a) * r, 9.6 + (9 + (i % 3)) * tt - 8 * tt * tt, Math.cos(a) * r);
      fq.setFromEuler(_e.set(t * 4 + i, t * 3 + i, 0));
      fs.setScalar((k < 0.1 ? k * 10 : k > 0.9 ? (1 - k) * 10 : 1) * 7 * st.hp);
      fount.setMatrixAt(i, fm.compose(fp, fq, fs));
    }
    fount.instanceMatrix.needsUpdate = true;
  });
}

// =====================================================================================
// 5. La Balena di plastica (costa): balena di bottiglie, sacchetti e patatine, con lo sbuffo
// =====================================================================================
function balena(): BossModel {
  const b = new Builder(), R = rng(67);
  const L = 10, H = 3.3; // mezza lunghezza, raggio massimo
  const body = b.limb(0, [0, 0, 0]);
  const rad = (z: number) => {
    const u = z / L; // -1 coda … +1 testa
    return H * Math.sqrt(Math.max(0, 1 - u * u)) * (u > 0 ? 1 - u * u * u * 0.3 : 1 - (u * u) * 0.25);
  };
  const cy = 3;
  // corpo: profilo ruotato (lathe) blu plastica, pancia chiara
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const z = -L + (i / 24) * 2 * L;
    prof.push(new THREE.Vector2(Math.max(0.01, rad(z)), z));
  }
  const coreGeo = new THREE.LatheGeometry(prof, 28);
  coreGeo.rotateX(PI / 2);
  const core = mesh(coreGeo, mat(0x4a8fc0, { rough: 0.3 }), { p: [0, cy, 0], s: [1, 0.92, 1] });
  b.deco(body, core);
  b.deco(body, mesh(sphere(1, 20, 12), mat(0xdfeef5, { rough: 0.35 }), { p: [0, cy - H * 0.55, 1.5], s: [H * 0.75, H * 0.45, L * 0.72] }));
  // pezzi: anelli lungo il corpo
  const kinds = ['bottiglia2', 'bottiglia', 'sacco', 'patatine', 'bicchiere', 'bottiglia2', 'prongles'];
  let k = 0;
  for (let zi = 0; zi < 11; zi++) {
    const z = -L * 0.82 + zi * 1.7;
    const r = rad(z);
    const n = Math.max(3, Math.round((r * PI * 1.25) / 1.6));
    for (let i = 0; i < n; i++) {
      const a = -PI * 0.12 + (i / (n - 1)) * PI * 1.24 + (zi % 2) * 0.12; // solo sopra e sui fianchi
      const nx = Math.cos(a), ny = Math.sin(a);
      if (z > L * 0.55 && ny < 0.6 && ny > -0.1 && Math.abs(nx) > 0.3) continue; // occhi
      const kind = kinds[k++ % kinds.length];
      const small = kind !== 'sacco' && kind !== 'patatine';
      const nrm = new THREE.Vector3(nx, ny, 0).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(UP, nrm).multiply(_q2.setFromAxisAngle(UP, small ? PI / 2 + (R() - 0.5) * 0.6 : R() * 6));
      const p = new THREE.Vector3(nx * r * 0.96, cy + ny * r * 0.88, z + (R() - 0.5) * 0.5);
      b.addQ(kind, body, p, q, small ? 8.5 + R() * 2 : kind === 'sacco' ? 2.6 : 5.5, (ny > 0.8 ? 0 : 1) + R() + (z < 0 ? 0.5 : 0), small ? 130 : 150);
    }
  }
  // occhi sui lati della testa, bocca lunga
  const eyes: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const e = googly(0.62, 0x1a2a3a);
    const z = L * 0.62, r = rad(z);
    e.position.set(sx * r * 0.88, cy + 0.35, z);
    e.rotation.y = sx * PI * 0.42;
    eyes.push(e);
    b.deco(body, e);
    const lip = mesh(torus(r * 0.98, 0.09, 6, 24, PI * 0.55), mat(0x16324a, { rough: 0.6 }), { p: [0, cy - 0.65, L * 0.5], r: [PI / 2, sx > 0 ? -0.1 : PI + 0.1, 0], s: [1, 2.1, 1] });
    b.deco(body, lip);
  }
  // pinne
  const finL = b.limb(body, [-H * 0.85, cy - 1.2, 3], [0, 0, -0.5]), finR = b.limb(body, [H * 0.85, cy - 1.2, 3], [0, 0, 0.5]);
  b.add('patatine', finL, [-1.2, 0, 0], [0, PI / 2, PI / 2 - 0.2], [8, 4, 6], 3, 150);
  b.add('patatine', finR, [1.2, 0, 0], [0, PI / 2, -PI / 2 + 0.2], [8, 4, 6], 3, 150);
  // coda: due sacchetti di patatine giganti a pinna caudale
  const tail = b.limb(body, [0, cy + 0.3, -L * 0.95]);
  b.deco(tail, mesh(cyl(0.9, 0.35, 2.6, 12), mat(0x4a8fc0, { rough: 0.3 }), { p: [0, 0, -1.1], r: [PI / 2, 0, 0] }));
  b.add('patatine', tail, [-1.6, 0.2, -2.6], [0, 0.9, 0], [10, 3, 8], 4, 150);
  b.add('patatine', tail, [1.6, 0.2, -2.6], [0, -0.9, 0], [10, 3, 8], 4, 150);
  // sbuffo: getto d'acqua (decorazione instanziata)
  const SN = 30;
  const spout = new THREE.InstancedMesh(sphere(0.18, 6, 4), glow(0x9fdcff, 0.9), SN);
  spout.frustumCulled = false;
  b.deco(body, spout);
  const sm = new THREE.Matrix4(), sq = new THREE.Quaternion(), ss = new THREE.Vector3(), sp = new THREE.Vector3();
  return b.finish(6, 9, (t, _dt, st) => {
    b.limbs[tail].rotation.x = Math.sin(t * 1.6) * 0.3 * (1 + st.suck);
    b.limbs[finL].rotation.z = -0.5 + Math.sin(t * 2) * 0.3;
    b.limbs[finR].rotation.z = 0.5 - Math.sin(t * 2) * 0.3;
    b.limbs[body].position.y = Math.sin(t * 1.1) * 0.15;
    b.limbs[body].rotation.x = Math.sin(t * 1.1 + 1) * 0.02;
    for (const e of eyes) e.scale.y = blink(t, 0.5) * (1 - st.suck * 0.3);
    // lo sbuffo va a ondate (sempre, più forte quando la aspiri)
    const puff = Math.max(0, Math.sin(t * 0.8)) * (1 + st.suck);
    for (let i = 0; i < SN; i++) {
      const k = (t * 0.9 + i / SN) % 1, a = i * 2.4;
      const spr = 0.4 + k * 1.6;
      sp.set(Math.sin(a) * spr, cy + H * 0.9 + k * 6 * puff - k * k * 2.5 * puff, L * 0.3 + Math.cos(a) * spr);
      ss.setScalar((1 - k) * 1.6 * puff * (0.4 + st.hp * 0.6));
      spout.setMatrixAt(i, sm.compose(sp, sq, ss));
    }
    spout.instanceMatrix.needsUpdate = true;
  });
}

export const BOSS_MAKERS = [materassone, reDeiSacchi, frigoKong, ciclope, montagna, balena];
export function makeBoss(zone: number): BossModel {
  return BOSS_MAKERS[Math.max(0, Math.min(BOSS_MAKERS.length - 1, zone))]();
}
