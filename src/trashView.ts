// I rifiuti a schermo: InstancedMesh per tipo, caricati a pezzi (chunk) attorno alla camera.
// Ogni gruppo di forza ha la sua distanza: lattine fino a ~60 m, frigoriferi ~170 m, container ~380 m.
// Più in là lo sporco lo disegna il terreno. Al bordo i rifiuti crescono/svaniscono nel vertex shader.
import * as THREE from 'three';
import { TRASH } from './data';
import { BIG_BASE, CELL, HALF, LAT, N, NL, SLOTS, hash, type Field, type Item } from './field';
import { groundNormal, groundY } from './terrain';
import { trashGeometry, trashMaterial } from './models/trash';

type Group = { tiers: number[]; chunk: number; radius: number; big: boolean };
const GROUPS: Group[] = [
  { tiers: [1, 2], chunk: 8, radius: 62, big: false }, // chunk in celle (8 celle = 32 m)
  { tiers: [3, 4], chunk: 16, radius: 170, big: false },
  { tiers: [5, 6], chunk: 4, radius: 380, big: true }, // chunk in punti del reticolo (4 = 64 m)
];
const CAP = (kind: number) => [0, 9000, 6000, 5000, 3000, 900, 400][TRASH[kind].tier];

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Rifiuti piccoli ingranditi da cartone animato: si leggono anche dalla camera alta. */
export const TOON = [1, 2.1, 1.7, 1.35, 1.1, 1, 1];

/** Matrice di un rifiuto appoggiato al terreno (inclinato sul pendio, yaw e tilt dall'hash). */
export function itemMatrix(it: Item, out = new THREE.Matrix4()) {
  const t = TRASH[it.kind];
  const y = groundY(it.x, it.z);
  groundNormal(it.x, it.z, _n);
  _q.setFromUnitVectors(UP, _n);
  _e.set(it.tilt * (t.tier >= 5 ? 0.3 : 1), it.yaw, it.tilt * 0.6 * (t.tier >= 5 ? 0.3 : 1));
  _q2.setFromEuler(_e);
  _q.multiply(_q2);
  // un po' affondati nei cumuli, con taglia che varia del ±12%
  const sc = (0.88 + hash(it.id, 40) * 0.24) * TOON[t.tier];
  _s.set(sc, sc, sc);
  _p.set(it.x, y - t.size * 0.04, it.z);
  return out.compose(_p, _q, _s);
}

export function createTrashView(field: Field, low: boolean) {
  const root = new THREE.Group();
  const fade = { uCam: { value: new THREE.Vector3() } };
  const mats = GROUPS.map((g) => {
    const m = trashMaterial.clone();
    const R = g.radius * (low ? 0.7 : 1);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uCam = fade.uCam;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uCam;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
{ vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float dd = distance(ip.xz, uCam.xz);
  transformed *= smoothstep(${R.toFixed(1)}, ${(R * 0.82).toFixed(1)}, dd); }
#endif`,
      );
    };
    return m;
  });
  const meshes = TRASH.map((t, k) => {
    const gi = GROUPS.findIndex((g) => g.tiers.includes(t.tier));
    const im = new THREE.InstancedMesh(trashGeometry(t.id), mats[gi], CAP(k));
    im.count = 0;
    im.frustumCulled = false;
    im.castShadow = t.tier >= 2;
    im.receiveShadow = true;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(im);
    return im;
  });
  const free: number[][] = TRASH.map(() => []);
  const high = new Int32Array(TRASH.length); // slot massimo usato (= count)
  const where = new Map<number, number>(); // id rifiuto -> kind * 1e5 + slot
  const dirtyKinds = new Set<number>();

  function alloc(kind: number): number {
    const f = free[kind];
    if (f.length) return f.pop()!;
    if (high[kind] >= CAP(kind)) return -1;
    return high[kind]++;
  }
  function place(it: Item) {
    const slot = alloc(it.kind);
    if (slot < 0) return;
    meshes[it.kind].setMatrixAt(slot, itemMatrix(it, _m));
    where.set(it.id, it.kind * 1e5 + slot);
    dirtyKinds.add(it.kind);
  }
  /** Toglie un rifiuto dallo schermo (raccolto o chunk scaricato). */
  function hide(id: number) {
    const w = where.get(id);
    if (w === undefined) return;
    const kind = Math.floor(w / 1e5), slot = w % 1e5;
    meshes[kind].setMatrixAt(slot, ZERO);
    free[kind].push(slot);
    where.delete(id);
    dirtyKinds.add(kind);
  }

  // ---------- chunk ----------
  type Chunk = { ids: number[] };
  const loaded = GROUPS.map(() => new Map<number, Chunk>());
  const it = {} as Item;
  function loadChunk(gi: number, key: number) {
    const g = GROUPS[gi], ids: number[] = [];
    if (g.big) {
      const per = NL / g.chunk;
      const ci = key % per, cj = Math.floor(key / per);
      for (let m = cj * g.chunk; m < (cj + 1) * g.chunk; m++)
        for (let l = ci * g.chunk; l < (ci + 1) * g.chunk; l++) {
          const li = m * NL + l;
          if (field.big[li] < 0 || field.isRemoved(BIG_BASE + li)) continue;
          field.item(BIG_BASE + li, it);
          place(it);
          ids.push(it.id);
        }
    } else {
      const per = N / g.chunk;
      const ci = key % per, cj = Math.floor(key / per);
      for (let j = cj * g.chunk; j < (cj + 1) * g.chunk; j++)
        for (let i = ci * g.chunk; i < (ci + 1) * g.chunk; i++) {
          const c = j * N + i, n = field.cellCount[c];
          for (let s = 0; s < n; s++) {
            const id = c * SLOTS + s;
            if (field.isRemoved(id)) continue;
            field.item(id, it);
            if (!g.tiers.includes(TRASH[it.kind].tier)) continue;
            place(it);
            ids.push(id);
          }
        }
    }
    loaded[gi].set(key, { ids });
  }
  function unloadChunk(gi: number, key: number) {
    const ch = loaded[gi].get(key);
    if (!ch) return;
    for (const id of ch.ids) hide(id);
    loaded[gi].delete(key);
  }

  const queue: [number, number][] = [];
  let lastCx = 1e9, lastCz = 1e9;
  /** Aggiorna i chunk attorno a (x,z). Carica al massimo `budget` chunk per frame (niente scatti). */
  function update(x: number, z: number, budget = 3) {
    fade.uCam.value.set(x, 0, z);
    if (Math.abs(x - lastCx) > 8 || Math.abs(z - lastCz) > 8) {
      lastCx = x;
      lastCz = z;
      queue.length = 0;
      GROUPS.forEach((g, gi) => {
        const size = (g.big ? g.chunk * LAT : g.chunk) * CELL;
        const per = (g.big ? NL : N) / g.chunk;
        const R = g.radius * (low ? 0.7 : 1) + size * 0.75;
        const want = new Map<number, number>();
        const i0 = Math.max(0, Math.floor((x - R + HALF) / size)), i1 = Math.min(per - 1, Math.floor((x + R + HALF) / size));
        const j0 = Math.max(0, Math.floor((z - R + HALF) / size)), j1 = Math.min(per - 1, Math.floor((z + R + HALF) / size));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const cx = (i + 0.5) * size - HALF, cz = (j + 0.5) * size - HALF;
            const d = Math.hypot(cx - x, cz - z);
            if (d < R) want.set(j * per + i, d);
          }
        for (const key of [...loaded[gi].keys()]) if (!want.has(key)) unloadChunk(gi, key);
        for (const [key, d] of want) if (!loaded[gi].has(key)) queue.push([gi, key + d / 1e4]);
      });
      queue.sort((a, b) => (a[1] % 1) - (b[1] % 1));
    }
    let n = 0;
    while (queue.length && n < budget) {
      const [gi, k] = queue.shift()!;
      const key = Math.floor(k);
      if (!loaded[gi].has(key)) loadChunk(gi, key);
      n++;
    }
    flush();
  }
  /** Carica subito tutto (all'avvio, dietro il caricamento). */
  function warm(x: number, z: number) {
    lastCx = 1e9;
    update(x, z, 0);
    while (queue.length) update(x, z, 50);
  }
  function flush() {
    for (const k of dirtyKinds) {
      const im = meshes[k];
      im.count = high[k];
      im.instanceMatrix.needsUpdate = true;
    }
    dirtyKinds.clear();
  }
  /** Tutto da rifare (dopo il recupero a gioco chiuso). */
  function reload() {
    for (let gi = 0; gi < GROUPS.length; gi++) for (const key of [...loaded[gi].keys()]) unloadChunk(gi, key);
    lastCx = 1e9;
  }
  const isShown = (id: number) => where.has(id);

  return { root, update, warm, hide, reload, isShown, flush, meshes };
}
