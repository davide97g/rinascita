// I rifiuti a schermo: per ogni tipo tre InstancedMesh (dettaglio pieno, medio, basso), riempite coi chunk
// attorno alla camera che cadono nell'inquadratura. Ogni gruppo di forza ha la sua distanza: lattine fino a ~60 m,
// frigoriferi ~170 m, container ~380 m. Più in là lo sporco lo disegna il terreno. Al bordo i rifiuti
// crescono/svaniscono nel vertex shader. I modelli semplificati li fa meshoptimizer all'avvio.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import { MAT, TRASH } from './data';
import { applyLook, lookOf, type LookClass } from './trashLook';
import { BIG_BASE, CELL, HALF, LAT, N, NL, hash, type Field, type Item } from './field';
import { groundNormal, groundY } from './terrain';
import { createPilePhysics, TRASH_SCALE } from './pilePhysics';
import { trashGeometry, trashMaterial } from './models/trash';

type Group = { tiers: number[]; chunk: number; radius: number; big: boolean };
const GROUPS: Group[] = [
  { tiers: [0], chunk: 8, radius: 36, big: false }, // minuzie: si vedono solo da vicino
  { tiers: [1, 2], chunk: 8, radius: 62, big: false }, // chunk in celle (8 celle = 32 m)
  { tiers: [3, 4], chunk: 16, radius: 170, big: false },
  { tiers: [5, 6], chunk: 4, radius: 380, big: true }, // chunk in punti del reticolo (4 = 64 m)
];
const CAP = (kind: number) => [2400, 9000, 6000, 5000, 3000, 900, 400][TRASH[kind].tier];
/** Distanze di passaggio fra i livelli di dettaglio: crescono con la taglia del rifiuto. */
const LOD_D = (kind: number) => {
  const d0 = 6 + TRASH[kind].size * 20;
  return [d0, d0 * 3];
};
const LODS = 3;
const NOLOOK = new URLSearchParams(location.search).has('nolook'); // prove: materiali di prima, senza ruggine e riflessi

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler();

/** Rifiuti piccoli ingranditi da cartone animato: si leggono anche dalla camera alta. */
export const TOON = TRASH_SCALE;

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

/** Versione semplificata di un modello (ratio dei triangoli, errore relativo alla taglia). */
function simplified(g: THREE.BufferGeometry, ratio: number, err: number, prune: boolean): THREE.BufferGeometry {
  const src = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color', 'uv']) if (g.attributes[k]) src.setAttribute(k, g.attributes[k]);
  if (g.index) src.setIndex(g.index);
  const m = mergeVertices(src, 1e-5);
  const idx = new Uint32Array(m.index!.array);
  const target = Math.max(12, Math.floor((idx.length * ratio) / 3) * 3);
  const pos = m.attributes.position.array as Float32Array;
  let [out] = MeshoptSimplifier.simplify(idx, pos, 3, target, err, prune ? ['Prune'] : []);
  // modelli fatti di tante parti staccate non scendono: allora semplificazione "a grana grossa"
  if (out.length > target * 1.5) out = MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, target, err * 2)[0];
  if (out.length < 3) return g;
  m.setIndex(new THREE.BufferAttribute(out, 1));
  m.computeBoundingSphere();
  return m;
}

export function createTrashView(field: Field, low: boolean) {
  const root = new THREE.Group();
  const piles = createPilePhysics(field);
  function matrix(it: Item, out: THREE.Matrix4) {
    const pose = it.id < BIG_BASE ? piles.pose(it) : undefined;
    if (!pose) return itemMatrix(it, out);
    const { origin, rotation, scale } = pose;
    return out.compose(_p.set(origin.x, origin.y, origin.z), _q.set(rotation.x, rotation.y, rotation.z, rotation.w), _s.setScalar(scale));
  }
  const fade = { uCam: { value: new THREE.Vector3() } };
  const radius = (gi: number) => GROUPS[gi].radius * (low ? 0.7 : 1);
  // una variante del materiale per gruppo (raggio di dissolvenza) e per classe di materiale (src/trashLook.ts)
  const mats = GROUPS.map((_, gi) => {
    const R = radius(gi);
    const fadeV = `#ifdef USE_INSTANCING
{ vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float dd = distance(ip.xz, uCam.xz);
  transformed *= smoothstep(${R.toFixed(1)}, ${(R * 0.82).toFixed(1)}, dd); }
#endif`;
    const byCls = {} as Record<LookClass, THREE.MeshStandardMaterial>;
    for (const cls of ['metal', 'tech', 'glass', 'plastic', 'other'] as LookClass[]) {
      const m = trashMaterial.clone();
      applyLook(m, NOLOOK ? 'other' : cls, { uCam: fade.uCam }, 'uniform vec3 uCam;', fadeV);
      byCls[cls] = m;
    }
    return byCls;
  });
  const clsOf = TRASH.map((t) => (t.id === 'vernice' ? 'other' : lookOf(MAT[t.id]))); // la vernice rovesciata non arrugginisce
  const groupOf = TRASH.map((t) => GROUPS.findIndex((g) => g.tiers.includes(t.tier)));
  const lodD = TRASH.map((_, k) => LOD_D(k));
  // [kind][lod]
  const meshes = TRASH.map((t, k) =>
    Array.from({ length: LODS }, (_, l) => {
      const im = new THREE.InstancedMesh(trashGeometry(t.id), mats[groupOf[k]][clsOf[k]], l === 0 ? Math.ceil(CAP(k) / 3) : CAP(k));
      im.count = 0;
      im.frustumCulled = false;
      // ombre solo da vicino: lontano non si vedono e costano il doppio dei triangoli
      im.castShadow = t.tier >= 2 && (l === 0 || (l === 1 && t.tier >= 3));
      im.receiveShadow = l < 2;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      root.add(im);
      return im;
    }),
  );
  void MeshoptSimplifier.ready.then(() => {
    TRASH.forEach((t, k) => {
      const g = trashGeometry(t.id);
      meshes[k][1].geometry = simplified(g, 0.22, 0.012, false);
      meshes[k][2].geometry = simplified(g, 0.05, 0.05, true);
    });
  });

  // ---------- chunk: matrici per tipo, già pronte da copiare ----------
  type Bucket = { ids: number[]; m: Float32Array };
  type Chunk = { gi: number; key: number; x: number; y: number; z: number; r: number; kinds: Map<number, Bucket> };
  const loaded = GROUPS.map(() => new Map<number, Chunk>());
  const where = new Map<number, Chunk>(); // id rifiuto -> chunk
  let dirty = true;
  const it = {} as Item;

  function loadChunk(gi: number, key: number) {
    const g = GROUPS[gi];
    const items: [number, number][] = []; // [kind, id]
    const size = (g.big ? g.chunk * LAT : g.chunk) * CELL;
    const per = (g.big ? NL : N) / g.chunk;
    const ci = key % per, cj = Math.floor(key / per);
    if (g.big) {
      for (let m = cj * g.chunk; m < (cj + 1) * g.chunk; m++)
        for (let l = ci * g.chunk; l < (ci + 1) * g.chunk; l++) {
          const li = m * NL + l;
          if (field.big[li] < 0 || field.isRemoved(BIG_BASE + li)) continue;
          field.item(BIG_BASE + li, it);
          items.push([it.kind, it.id]);
        }
    } else {
      for (let j = cj * g.chunk; j < (cj + 1) * g.chunk; j++)
        for (let i = ci * g.chunk; i < (ci + 1) * g.chunk; i++) {
          // slot normali + minuzie della cella
          field.cellIds(j * N + i, (id) => {
            if (field.isRemoved(id)) return;
            field.item(id, it);
            if (!g.tiers.includes(TRASH[it.kind].tier)) return;
            items.push([it.kind, id]);
          });
        }
    }
    const cx = (ci + 0.5) * size - HALF, cz = (cj + 0.5) * size - HALF;
    const ch: Chunk = { gi, key, x: cx, y: groundY(cx, cz), z: cz, r: size * 0.72 + 14, kinds: new Map() };
    const counts = new Map<number, number>();
    for (const [k] of items) counts.set(k, (counts.get(k) || 0) + 1);
    for (const [k, n] of counts) ch.kinds.set(k, { ids: [], m: new Float32Array(n * 16) });
    for (const [k, id] of items) {
      const b = ch.kinds.get(k)!;
      field.item(id, it);
      matrix(it, _m).toArray(b.m, b.ids.length * 16);
      b.ids.push(id);
      where.set(id, ch);
    }
    loaded[gi].set(key, ch);
    dirty = true;
  }
  function unloadChunk(gi: number, key: number) {
    const ch = loaded[gi].get(key);
    if (!ch) return;
    for (const b of ch.kinds.values()) for (const id of b.ids) where.delete(id);
    loaded[gi].delete(key);
    dirty = true;
  }
  /** Toglie un rifiuto dallo schermo (raccolto). */
  function hide(id: number) {
    if (id < BIG_BASE) piles.wake(id);
    const ch = where.get(id);
    if (!ch) return;
    where.delete(id);
    for (const b of ch.kinds.values()) {
      const i = b.ids.indexOf(id);
      if (i < 0) continue;
      const last = b.ids.length - 1;
      if (i !== last) {
        b.ids[i] = b.ids[last];
        b.m.copyWithin(i * 16, last * 16, last * 16 + 16);
      }
      b.ids.pop();
      break;
    }
    dirty = true;
  }

  // ---------- riempimento delle InstancedMesh: solo chunk inquadrati, livello per distanza ----------
  const frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
  const fill = new Int32Array(TRASH.length * LODS);
  const lastCam = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector3();
  const _dir = new THREE.Vector3();
  let sinceFill = 0;
  function refill(camera: THREE.Camera) {
    camera.updateMatrixWorld();
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(_pm);
    const cp = camera.position;
    fill.fill(0);
    for (let gi = 0; gi < GROUPS.length; gi++) {
      const R = radius(gi);
      for (const ch of loaded[gi].values()) {
        const dc = Math.hypot(ch.x - cp.x, ch.z - cp.z), half = ch.r - 14;
        const near = Math.max(0, dc - half), far = dc + half;
        if (near > R) continue;
        _sph.center.set(ch.x, ch.y, ch.z);
        _sph.radius = ch.r + 10; // margine: le ombre di chi è appena fuori
        if (!frustum.intersectsSphere(_sph)) continue;
        for (const [k, b] of ch.kinds) {
          const n = b.ids.length;
          if (!n) continue;
          const d = lodD[k];
          const lNear = near < d[0] ? 0 : near < d[1] ? 1 : 2, lFar = far < d[0] ? 0 : far < d[1] ? 1 : 2;
          if (lNear === lFar) {
            // tutto il chunk allo stesso livello: copia a blocco
            const im = meshes[k][lNear], fi = k * LODS + lNear, at = fill[fi];
            const room = Math.min(n, im.instanceMatrix.count - at);
            if (room <= 0) continue;
            (im.instanceMatrix.array as Float32Array).set(room === n ? b.m : b.m.subarray(0, room * 16), at * 16);
            fill[fi] = at + room;
            continue;
          }
          // a cavallo di una soglia: livello rifiuto per rifiuto
          const d0 = d[0] * d[0], d1 = d[1] * d[1], m = b.m;
          for (let i = 0; i < n; i++) {
            const o = i * 16, dx = m[o + 12] - cp.x, dz = m[o + 14] - cp.z, dd = dx * dx + dz * dz;
            const l = dd < d0 ? 0 : dd < d1 ? 1 : 2;
            const im = meshes[k][l], fi = k * LODS + l, at = fill[fi];
            if (at >= im.instanceMatrix.count) continue;
            (im.instanceMatrix.array as Float32Array).set(m.subarray(o, o + 16), at * 16);
            fill[fi] = at + 1;
          }
        }
      }
    }
    for (let k = 0; k < TRASH.length; k++)
      for (let l = 0; l < LODS; l++) {
        const im = meshes[k][l], n = fill[k * LODS + l];
        if (n === 0 && im.count === 0) continue;
        im.count = n;
        im.instanceMatrix.clearUpdateRanges();
        im.instanceMatrix.addUpdateRange(0, n * 16);
        im.instanceMatrix.needsUpdate = true;
      }
  }

  const queue: [number, number][] = [];
  let lastCx = 1e9, lastCz = 1e9;
  /** Aggiorna i chunk attorno a (x,z) e le istanze inquadrate. Carica al massimo `budget` chunk per frame. */
  function update(x: number, z: number, camera: THREE.Camera, dt = 0, budget = 3) {
    fade.uCam.value.set(x, 0, z);
    if (Math.abs(x - lastCx) > 8 || Math.abs(z - lastCz) > 8) {
      lastCx = x;
      lastCz = z;
      queue.length = 0;
      GROUPS.forEach((g, gi) => {
        const size = (g.big ? g.chunk * LAT : g.chunk) * CELL;
        const per = (g.big ? NL : N) / g.chunk;
        const R = radius(gi) + size * 0.75;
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
    if (dt > 0) {
      piles.prepare(x, z, refreshPiece);
      piles.update(dt, refreshPiece);
    }
    // riempie di nuovo se è cambiato qualcosa o la camera si è mossa/girata un po'
    sinceFill += dt;
    camera.getWorldDirection(_dir);
    if (dirty || sinceFill > 0.5 || camera.position.distanceToSquared(lastCam) > 9 || _dir.dot(lastDir) < 0.997) {
      refill(camera);
      lastCam.copy(camera.position);
      lastDir.copy(_dir);
      dirty = false;
      sinceFill = 0;
    }
  }
  function refreshPiece(id: number) {
    const ch = where.get(id);
    if (!ch) return;
    const item = field.item(id, it), b = ch.kinds.get(item.kind)!;
    matrix(item, _m).toArray(b.m, b.ids.indexOf(id) * 16);
    dirty = true;
  }
  /** Carica subito tutto (all'avvio, dietro il caricamento). */
  function warm(x: number, z: number, camera: THREE.Camera) {
    lastCx = 1e9;
    update(x, z, camera, 0, 0);
    while (queue.length) update(x, z, camera, 0, 50);
  }
  /** Tutto da rifare (dopo il recupero a gioco chiuso). */
  function reload() {
    piles.reset();
    for (let gi = 0; gi < GROUPS.length; gi++) for (const key of [...loaded[gi].keys()]) unloadChunk(gi, key);
    lastCx = 1e9;
  }
  const isShown = (id: number) => where.has(id);

  return { root, update, warm, hide, reload, isShown, meshes, matrix };
}
