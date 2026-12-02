// La rinascita: dove una cella torna pulita spuntano ciuffi d'erba, fiori, cespugli e alberi (con un "pop").
// Instanced, a chunk attorno alla camera come i rifiuti; il vento li fa ondeggiare nel vertex shader.
import * as THREE from 'three';
import { CELL, HALF, N, hash, type Field } from './field';
import { groundY } from './terrain';
import { PI, bake, cone, cyl, part, sphere } from './models/kit';

// ---------- geometrie ----------
function tuft() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * PI * 2, h = 0.22 + (i % 3) * 0.08;
    parts.push(part(cone(0.035, h, 3), i % 2 ? 0x5fae3a : 0x7cc544, { p: [Math.cos(a) * 0.06, h / 2, Math.sin(a) * 0.06], r: [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35] }));
  }
  return bake(parts);
}
function flower(petal: number) {
  const parts = [part(cyl(0.012, 0.012, 0.32, 4), 0x4f9a32, { p: [0, 0.16, 0] }), part(sphere(0.035, 6, 4), 0xffd34a, { p: [0, 0.33, 0] })];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2;
    parts.push(part(sphere(0.045, 6, 4), petal, { p: [Math.cos(a) * 0.055, 0.325, Math.sin(a) * 0.055], s: [1, 0.35, 1] }));
  }
  parts.push(part(sphere(0.05, 5, 3), 0x5fae3a, { p: [0.05, 0.12, 0], s: [1, 0.3, 0.5], r: [0, 0, 0.5] }));
  return bake(parts);
}
function bush() {
  const parts: THREE.BufferGeometry[] = [];
  const cs = [0x3f8f2e, 0x4fa236, 0x5bb33c];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + i, r = 0.25 + (i % 2) * 0.12;
    parts.push(part(sphere(0.32 + (i % 3) * 0.06, 10, 7), cs[i % 3], { p: [Math.cos(a) * r, 0.3 + (i % 2) * 0.12, Math.sin(a) * r] }));
  }
  parts.push(part(sphere(0.38, 10, 7), cs[2], { p: [0, 0.55, 0] }));
  for (let i = 0; i < 5; i++) parts.push(part(sphere(0.045, 5, 4), 0xe2433a, { p: [Math.cos(i * 2.1) * 0.42, 0.45 + (i % 2) * 0.2, Math.sin(i * 2.1) * 0.42] }));
  return bake(parts);
}
function roundTree() {
  const parts = [
    part(cyl(0.16, 0.26, 2.4, 9), 0x7a5232, { p: [0, 1.2, 0] }),
    part(cyl(0.07, 0.1, 0.9, 6), 0x7a5232, { p: [0.35, 2.0, 0], r: [0, 0, -0.8] }),
  ];
  const cs = [0x4f9e34, 0x5fb43c, 0x3f8a2c];
  const blobs: [number, number, number, number][] = [[0, 3.1, 0, 1.25], [0.8, 2.7, 0.3, 0.85], [-0.7, 2.8, -0.2, 0.9], [0.1, 2.6, -0.8, 0.8], [-0.1, 2.7, 0.8, 0.8], [0.2, 3.8, 0.1, 0.8]];
  blobs.forEach(([x, y, z, r], i) => parts.push(part(sphere(r, 12, 9), cs[i % 3], { p: [x, y, z] })));
  return bake(parts);
}
function pine() {
  const parts = [part(cyl(0.14, 0.22, 1.2, 8), 0x6a4428, { p: [0, 0.6, 0] })];
  const cs = [0x2f7a3a, 0x3a8c44, 0x2a6e34];
  for (let i = 0; i < 4; i++) parts.push(part(cone(1.4 - i * 0.28, 1.5, 12), cs[i % 3], { p: [0, 1.4 + i * 0.75, 0] }));
  return bake(parts);
}
function birch() {
  const parts = [part(cyl(0.1, 0.14, 3.2, 8), 0xeee8dc, { p: [0, 1.6, 0] })];
  for (let i = 0; i < 5; i++) parts.push(part(cyl(0.105, 0.105, 0.06, 8), 0x2c2a28, { p: [0, 0.4 + i * 0.55, 0], r: [0.1 * (i % 2), 0, 0.08] }));
  const cs = [0x8cc84a, 0x9fd455, 0x7bb83e];
  [[0, 3.6, 0, 0.9], [0.5, 3.1, 0.2, 0.7], [-0.45, 3.2, -0.1, 0.7], [0, 4.2, 0, 0.6]].forEach(([x, y, z, r], i) => parts.push(part(sphere(r, 10, 8), cs[i % 3], { p: [x, y, z], s: [1, 1.15, 1] })));
  return bake(parts);
}

type Kind = { geo: THREE.BufferGeometry; cap: number; sway: number };

export function createNature(field: Field, low: boolean) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const wind = { uTime: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
#ifdef USE_INSTANCING
{ vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float k = max(0.0, position.y) * 0.05;
  transformed.x += sin(uTime * 1.7 + ip.x * 0.3 + ip.z * 0.2) * k;
  transformed.z += cos(uTime * 1.3 + ip.z * 0.3) * k * 0.6; }
#endif`,
    );
  };
  const KINDS: Kind[] = [
    { geo: tuft(), cap: low ? 9000 : 18000, sway: 1 },
    { geo: flower(0xffffff), cap: 4000, sway: 1 },
    { geo: flower(0xff7aa8), cap: 4000, sway: 1 },
    { geo: flower(0x9a7aff), cap: 4000, sway: 1 },
    { geo: bush(), cap: 2500, sway: 0.3 },
    { geo: roundTree(), cap: 3000, sway: 0.2 },
    { geo: pine(), cap: 3000, sway: 0.2 },
    { geo: birch(), cap: 3000, sway: 0.2 },
  ];
  const root = new THREE.Group();
  const meshes = KINDS.map((k, i) => {
    const im = new THREE.InstancedMesh(k.geo, mat, k.cap);
    im.count = 0;
    im.frustumCulled = false;
    im.castShadow = i >= 4;
    im.receiveShadow = true;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(im);
    return im;
  });
  const free: number[][] = KINDS.map(() => []);
  const high = new Int32Array(KINDS.length);
  const dirtyK = new Set<number>();
  const born = new Float32Array(N * N).fill(-1e9); // quando la cella è rinata (secondi di gioco)
  const wasClean = new Uint8Array(N * N);
  for (let c = 0; c < N * N; c++) wasClean[c] = field.cellZone[c] >= 0 && field.cellClean(c) >= 0.85 ? 1 : 0;

  const CH = 8; // celle per chunk (32 m)
  const PER = N / CH;
  const RAD = { small: low ? 48 : 70, big: low ? 200 : 320 };
  type Inst = { k: number; slot: number; x: number; y: number; z: number; yaw: number; s: number; cell: number };
  const chunks = new Map<number, { insts: Inst[]; far: boolean }>();
  const growing = new Set<Inst>();
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  let now = 0;

  const grow = (t: number) => {
    if (t >= 1) return 1;
    if (t <= 0) return 0;
    // pop elastico
    return 1 + Math.pow(2, -9 * t) * Math.sin((t * 9 - 0.75) * ((2 * PI) / 3)) * -1;
  };
  function setInst(o: Inst) {
    const g = grow((now - born[o.cell] - hash(o.slot, o.k) * 0.5) / 1.1);
    _q.setFromAxisAngle(UP, o.yaw);
    _s.setScalar(o.s * Math.max(0.0001, g));
    _v.set(o.x, o.y, o.z);
    meshes[o.k].setMatrixAt(o.slot, _m.compose(_v, _q, _s));
    dirtyK.add(o.k);
    return g >= 1;
  }
  function add(insts: Inst[], k: number, x: number, z: number, yaw: number, s: number, cell: number) {
    const f = free[k];
    const slot = f.length ? f.pop()! : high[k] < KINDS[k].cap ? high[k]++ : -1;
    if (slot < 0) return;
    const o: Inst = { k, slot, x, y: groundY(x, z) - 0.02, z, yaw, s, cell };
    insts.push(o);
    if (!setInst(o)) growing.add(o);
  }
  function build(key: number, far: boolean) {
    const ci = key % PER, cj = Math.floor(key / PER);
    const insts: Inst[] = [];
    for (let j = cj * CH; j < (cj + 1) * CH; j++)
      for (let i = ci * CH; i < (ci + 1) * CH; i++) {
        const c = j * N + i;
        if (!wasClean[c]) continue;
        const x0 = i * CELL - HALF, z0 = j * CELL - HALF;
        const dHome = Math.hypot(x0 + 2, z0 + 2);
        // alberi e cespugli (anche lontano)
        const ht = hash(c, 501);
        if (dHome > 12 && ht < 0.035) add(insts, 5 + (hash(c, 502) * 3) | 0, x0 + hash(c, 503) * 4, z0 + hash(c, 504) * 4, hash(c, 505) * 6.28, 0.8 + hash(c, 506) * 0.6, c);
        else if (ht < 0.09) add(insts, 4, x0 + hash(c, 507) * 4, z0 + hash(c, 508) * 4, hash(c, 509) * 6.28, 0.7 + hash(c, 510) * 0.6, c);
        if (far) continue;
        const nt = low ? 3 : 6;
        for (let t = 0; t < nt; t++) add(insts, 0, x0 + hash(c * 13 + t, 520) * 4, z0 + hash(c * 13 + t, 521) * 4, hash(c * 13 + t, 522) * 6.28, 0.8 + hash(c * 13 + t, 523) * 0.8, c);
        const nf = Math.floor(hash(c, 530) * 3);
        for (let t = 0; t < nf; t++) add(insts, 1 + ((hash(c * 7 + t, 531) * 3) | 0), x0 + hash(c * 7 + t, 532) * 4, z0 + hash(c * 7 + t, 533) * 4, hash(c * 7 + t, 534) * 6.28, 0.8 + hash(c * 7 + t, 535) * 0.5, c);
      }
    chunks.set(key, { insts, far });
  }
  function drop(key: number) {
    const ch = chunks.get(key);
    if (!ch) return;
    for (const o of ch.insts) {
      meshes[o.k].setMatrixAt(o.slot, _m.makeScale(0, 0, 0));
      free[o.k].push(o.slot);
      growing.delete(o);
      dirtyK.add(o.k);
    }
    chunks.delete(key);
  }

  let lx = 1e9, lz = 1e9;
  const rebuild = new Set<number>();
  /** Celle cambiate: quelle tornate pulite rinascono adesso (con il pop). */
  function cellsChanged(cells: Iterable<number>, instant = false) {
    for (const c of cells) {
      const cl = field.cellZone[c] >= 0 && field.cellClean(c) >= 0.85 ? 1 : 0;
      if (cl === wasClean[c]) continue;
      wasClean[c] = cl;
      if (cl) born[c] = instant ? -1e9 : now;
      const i = c % N, j = Math.floor(c / N);
      const key = Math.floor(j / CH) * PER + Math.floor(i / CH);
      if (chunks.has(key)) rebuild.add(key);
    }
  }
  function update(x: number, z: number, t: number) {
    now = t;
    wind.uTime.value = t;
    if (Math.abs(x - lx) > 8 || Math.abs(z - lz) > 8) {
      lx = x;
      lz = z;
      const size = CH * CELL;
      const want = new Map<number, boolean>();
      const R = RAD.big;
      for (let j = Math.max(0, Math.floor((z - R + HALF) / size)); j <= Math.min(PER - 1, Math.floor((z + R + HALF) / size)); j++)
        for (let i = Math.max(0, Math.floor((x - R + HALF) / size)); i <= Math.min(PER - 1, Math.floor((x + R + HALF) / size)); i++) {
          const d = Math.hypot((i + 0.5) * size - HALF - x, (j + 0.5) * size - HALF - z);
          if (d < R) want.set(j * PER + i, d > RAD.small);
        }
      for (const [key, ch] of [...chunks]) if (!want.has(key) || want.get(key) !== ch.far) drop(key);
      let budget = 6;
      for (const [key, far] of want) if (!chunks.has(key) && budget-- > 0) build(key, far);
      if (budget < 0) lx = 1e9; // il resto al prossimo frame
    }
    for (const key of rebuild) {
      const far = chunks.get(key)?.far ?? false;
      drop(key);
      build(key, far);
    }
    rebuild.clear();
    for (const o of growing) if (setInst(o)) growing.delete(o);
    for (const k of dirtyK) {
      meshes[k].count = high[k];
      meshes[k].instanceMatrix.needsUpdate = true;
    }
    dirtyK.clear();
  }
  function reload() {
    for (const key of [...chunks.keys()]) drop(key);
    lx = 1e9;
  }
  return { root, update, cellsChanged, reload };
}
