// La rinascita: dove una cella torna pulita spuntano ciuffi d'erba, fiori, cespugli e alberi (con un "pop").
// Instanced, a chunk attorno alla camera come i rifiuti; il vento li fa ondeggiare nel vertex shader.
import * as THREE from 'three';
import { CELL, HALF, N, hash, type Field } from './field';
import { STATIONS } from './data';
import { groundY } from './terrain';
import { PI, bake, cone, cyl, part, sphere } from './models/kit';
import { treeVariants } from './models/trees';
import { scaledParts, type QLib, type QPart } from './models/quaternius';
import { themeTrees } from './scenery';
import { activeTheme, blockedCell } from './worlds';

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
type Part = { geo: THREE.BufferGeometry; mat: THREE.Material; leaf?: boolean };
/** Chioma: le normali delle foglie puntano fuori dal centro della chioma (luce morbida da pittura, niente carte nere
 * girate al contrario); k = quanto, il resto resta la normale del modello. */
function roundNormals(g: THREE.BufferGeometry, k: number) {
  g.computeBoundingBox();
  const c = g.boundingBox!.getCenter(new THREE.Vector3());
  const size = g.boundingBox!.getSize(new THREE.Vector3());
  const pos = g.attributes.position, nor = g.attributes.normal;
  if (!nor) return;
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set((pos.getX(i) - c.x) / size.x, (pos.getY(i) - c.y) / size.y + 0.25, (pos.getZ(i) - c.z) / size.z).normalize();
    n.set(nor.getX(i), nor.getY(i), nor.getZ(i)).lerp(v, k).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  nor.needsUpdate = true;
}
/** Un tipo di pianta: una o più parti (corteccia, foglie) che condividono gli slot; lod = tipo da usare lontano. */
type Kind = { parts: Part[]; cap: number; tree?: boolean; shadow?: boolean; lod?: number };
// specie che diventano modelli Quaternius quando ci sono (le altre restano fatte in codice)
const Q_TREES: [string[], string, number, number][] = [
  [['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_4', 'CommonTree_5'], 'oak', 7.2, 1.5],
  [['Pine_1', 'Pine_2', 'Pine_3', 'Pine_4', 'Pine_5'], 'fir', 8.6, 0.7],
  [['TwistedTree_1', 'TwistedTree_2', 'TwistedTree_3'], 'willow', 6.4, 0.3],
];
const Q_BUSH: [string, number][] = [['Bush_Common', 1.0], ['Bush_Common_Flowers', 0.95]];
// sottobosco vicino: [modello, altezza, peso, solo dove c'è verde (tema), ondeggia]
const Q_UNDER: [string, number, number, boolean, boolean][] = [
  ['Fern_1', 0.6, 3, true, true], ['Plant_1', 0.42, 2.5, true, true], ['Plant_1_Big', 0.7, 1, true, true],
  ['Clover_1', 0.18, 2.5, true, true], ['Clover_2', 0.18, 2.5, true, true],
  ['Flower_3_Group', 0.38, 1.5, true, true], ['Flower_4_Group', 0.38, 1.5, true, true],
  ['Mushroom_Common', 0.26, 0.6, true, false], ['Mushroom_Laetiporus', 0.3, 0.4, true, false],
  ['Rock_Medium_1', 0.6, 0.8, false, false], ['Rock_Medium_2', 0.5, 0.8, false, false], ['Rock_Medium_3', 0.7, 0.8, false, false],
];
// foglie bianche (maschera) da tingere: alberi contorti e cespugli
const LEAF_TINT: Record<string, number> = { tree: 0x86a843, small: 0x5c9a3a };

export function createNature(field: Field, low: boolean) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const wind = { uTime: { value: 0 } };
  const SMALL_WIND = `#include <begin_vertex>
#ifdef USE_INSTANCING
{ vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float k = max(0.0, position.y) * 0.05;
  transformed.x += sin(uTime * 1.7 + ip.x * 0.3 + ip.z * 0.2) * k;
  transformed.z += cos(uTime * 1.3 + ip.z * 0.3) * k * 0.6; }
#endif`;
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
  // alberi: stesso vento ma la flessione cresce col quadrato dell'altezza (il piede sta fermo, la cima ondeggia)
  // e le foglie (vertici verdi) frullano un po' per conto loro
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  treeMat.customProgramCacheKey = () => 'nature-tree';
  const treeHook = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.uniforms.uTime = wind.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
#ifdef USE_INSTANCING
{ vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float y = max(0.0, position.y);
  float k = y * y * 0.0035;
  float ph = uTime * 1.2 + ip.x * 0.3 + ip.z * 0.2;
  transformed.x += (sin(ph) + 0.3 * sin(ph * 2.7 + 1.0)) * k;
  transformed.z += cos(uTime * 0.9 + ip.z * 0.3) * k * 0.6;
#if defined(TM_LEAF)
  float leaf = min(1.0, y * 0.5);
#elif defined(USE_COLOR) && !defined(TM_BARK)
  float leaf = clamp((color.g - color.r) * 6.0, 0.0, 1.0) * min(1.0, y * 0.5);
#else
  float leaf = 0.0;
#endif
  {
  vec3 q = position * 2.5 + ip;
  transformed += leaf * 0.035 * vec3(sin(uTime * 5.0 + q.y + q.x), 0.5 * sin(uTime * 4.3 + q.z), cos(uTime * 4.7 + q.z + q.x));
  }
}
#endif`,
    );
  };
  treeMat.onBeforeCompile = treeHook;
  const smallHook = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.uniforms.uTime = wind.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', SMALL_WIND);
  };
  // materiali Quaternius con il vento: uno per materiale d'origine e modo, condivisi fra i modelli
  const qMats = new Map<string, THREE.Material>();
  function windMat(src: THREE.MeshStandardMaterial, mode: 'tree' | 'small' | 'still', leaf: boolean) {
    const key = src.uuid + mode + leaf;
    let m = qMats.get(key);
    if (!m) {
      const c = src.clone();
      if (leaf && /TwistedTree/.test(src.name)) c.color.setHex(LEAF_TINT[mode] ?? LEAF_TINT.small);
      else if (leaf && mode === 'tree') c.color.multiplyScalar(1.3); // chiome un po' più chiare, come quelle fatte in codice
      if (mode === 'tree') {
        c.defines = { ...c.defines, [leaf ? 'TM_LEAF' : 'TM_BARK']: '' };
        c.onBeforeCompile = treeHook;
        c.customProgramCacheKey = () => 'nature-qtree-' + leaf;
      } else if (mode === 'small') {
        c.onBeforeCompile = smallHook;
        c.customProgramCacheKey = () => 'nature-qsmall';
      }
      qMats.set(key, (m = c));
    }
    return m;
  }
  const qParts = (parts: QPart[], s: number, mode: 'tree' | 'small' | 'still'): Part[] =>
    scaledParts(parts, s).map((p) => {
      if (p.foliage && mode !== 'still') roundNormals(p.geo, mode === 'tree' ? 0.85 : 0.7);
      return { geo: p.geo, mat: windMat(p.mat, mode, p.foliage), leaf: p.foliage };
    });

  const GEO = { tuft: tuft(), f1: flower(0xffffff), f2: flower(0xff7aa8), f3: flower(0x9a7aff), bush: bush() };
  const procTrees = themeTrees(treeVariants()); // specie del tema del mondo (worlds.ts)
  let KINDS: Kind[] = [];
  let TREES: { species: string; weight: number; k: number }[] = [];
  let BUSHQ: number[] = [];
  let UNDER: { k: number; w: number; green: boolean }[] = [];
  let ALL: number[] = [];
  let SPECIES = new Map<string, number[]>();
  let meshes: THREE.InstancedMesh[][] = [];
  let free: number[][] = [];
  let high = new Int32Array(0);
  const root = new THREE.Group();
  const WHITE = new THREE.Color(1, 1, 1);
  const dirtyK = new Set<number>();

  /** Costruisce i tipi di pianta: fatti in codice, più i modelli Quaternius se ci sono (q). */
  function setup(q: QLib | null) {
    for (const ms of meshes)
      for (const im of ms) {
        root.remove(im);
        im.dispose();
      }
    const T = activeTheme();
    const kinds: Kind[] = [
      { parts: [{ geo: GEO.tuft, mat }], cap: low ? 9000 : 18000 },
      { parts: [{ geo: GEO.f1, mat }], cap: 4000 },
      { parts: [{ geo: GEO.f2, mat }], cap: 4000 },
      { parts: [{ geo: GEO.f3, mat }], cap: 4000 },
      { parts: [{ geo: GEO.bush, mat }], cap: 2500, shadow: true },
    ];
    TREES = [];
    BUSHQ = [];
    UNDER = [];
    const qSpecies = new Set<string>();
    if (q)
      for (const [names, species, h, w] of Q_TREES) {
        const weight = w * (T.trees[species] ?? 1);
        if (weight <= 0) continue;
        for (const name of names) {
          const md = q.get(name);
          if (!md) continue;
          qSpecies.add(species);
          const s = h / md.height;
          const k = kinds.push({ parts: qParts(md.parts, s, 'tree'), cap: 500, tree: true, shadow: true }) - 1;
          if (md.lod) kinds[k].lod = kinds.push({ parts: qParts(md.lod, s, 'tree'), cap: 1200, tree: true, shadow: true }) - 1;
          TREES.push({ species, weight, k });
        }
      }
    for (const t of procTrees) {
      if (qSpecies.has(t.species)) continue;
      const k = kinds.push({ parts: [{ geo: t.geo, mat: treeMat }], cap: 1500, tree: true, shadow: true }) - 1;
      TREES.push({ species: t.species, weight: t.weight, k });
    }
    if (q) {
      for (const [name, h] of Q_BUSH) {
        const md = q.get(name);
        if (md) BUSHQ.push(kinds.push({ parts: qParts(md.parts, h / md.height, 'small'), cap: 600, shadow: true }) - 1);
      }
      for (const [name, h, w, green, sway] of Q_UNDER) {
        const md = q.get(name);
        if (!md) continue;
        const k = kinds.push({ parts: qParts(md.parts, h / md.height, sway ? 'small' : 'still'), cap: 400, shadow: !sway }) - 1;
        UNDER.push({ k, w, green });
      }
    }
    KINDS = kinds;
    ALL = TREES.map((_, i) => i);
    SPECIES = new Map();
    TREES.forEach((t, i) => SPECIES.set(t.species, [...(SPECIES.get(t.species) ?? []), i]));
    meshes = KINDS.map((k) =>
      k.parts.map((p) => {
        const im = new THREE.InstancedMesh(p.geo, p.mat, k.cap);
        im.count = 0;
        im.visible = false;
        im.frustumCulled = false;
        im.castShadow = !!k.shadow;
        if (k.tree) im.setColorAt(0, WHITE); // crea instanceColor (tinta per istanza, bianco = neutro)
        im.receiveShadow = !p.leaf; // le chiome con le foglie ritagliate si farebbero ombra da sole: tutte nere
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        root.add(im);
        return im;
      }),
    );
    free = KINDS.map(() => []);
    high = new Int32Array(KINDS.length);
  }
  setup(null);
  // scelta dell'albero: a chiazze di qualche cella domina una specie (boschetti), il resto è misto
  const pickW = (u: number, list: number[]) => {
    let tot = 0;
    for (const v of list) tot += TREES[v].weight;
    u *= tot;
    for (const v of list) if ((u -= TREES[v].weight) <= 0) return v;
    return list[list.length - 1];
  };
  function pickTree(c: number) {
    const i = c % N, j = Math.floor(c / N);
    const reg = Math.floor(j / 6) * 1000 + Math.floor(i / 6);
    const dom = TREES[pickW(hash(reg, 540), ALL)].species;
    const v = hash(c, 541) < 0.6 ? pickW(hash(c, 502), SPECIES.get(dom)!) : pickW(hash(c, 502), ALL);
    return TREES[v].k;
  }
  function pickUnder(u: number, green: number) {
    let tot = 0;
    for (const e of UNDER) tot += e.w * (e.green ? green : 1);
    u *= tot;
    for (const e of UNDER) if ((u -= e.w * (e.green ? green : 1)) <= 0) return e.k;
    return UNDER[UNDER.length - 1].k;
  }
  const setM = (k: number, slot: number, m: THREE.Matrix4) => {
    for (const im of meshes[k]) im.setMatrixAt(slot, m);
  };
  const born = new Float32Array(N * N).fill(-1e9); // quando la cella è rinata (secondi di gioco)
  const wasClean = new Uint8Array(N * N);
  for (let c = 0; c < N * N; c++) wasClean[c] = field.cellZone[c] >= 0 && field.cellClean(c) >= 0.85 ? 1 : 0;

  const CH = 8; // celle per chunk (32 m)
  const PER = N / CH;
  const RAD = { small: low ? 48 : 70, big: low ? 200 : 320 };
  type Inst = { k: number; slot: number; x: number; y: number; z: number; yaw: number; s: number; sy: number; cell: number };
  const _tint = new THREE.Color();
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
    const sc = o.s * Math.max(0.0001, g);
    _s.set(sc, sc * o.sy, sc);
    _v.set(o.x, o.y, o.z);
    setM(o.k, o.slot, _m.compose(_v, _q, _s));
    dirtyK.add(o.k);
    return g >= 1;
  }
  function add(insts: Inst[], k: number, x: number, z: number, yaw: number, s: number, cell: number, sy = 1) {
    const f = free[k];
    const slot = f.length ? f.pop()! : high[k] < KINDS[k].cap ? high[k]++ : -1;
    if (slot < 0) return;
    const o: Inst = { k, slot, x, y: groundY(x, z) - 0.02, z, yaw, s, sy, cell };
    if (KINDS[k].tree) {
      // ogni albero un po' diverso: più chiaro/scuro, più giallo o più blu
      const b = 0.86 + hash(cell, 512) * 0.26, w = (hash(cell, 513) - 0.5) * 0.16;
      _tint.setRGB(b * (1 + w), b * (1 + w * 0.4), b * (1 - w));
      for (const im of meshes[k]) {
        im.setColorAt(slot, _tint);
        im.instanceColor!.needsUpdate = true;
      }
    }
    insts.push(o);
    if (!setInst(o)) growing.add(o);
  }
  // piazzole delle isole ecologiche (isola, officina, pila di balle): niente alberi né cespugli
  const padCells = new Set<number>();
  for (const st of STATIONS)
    for (let dz = -16; dz <= 16; dz += CELL)
      for (let dx = -16; dx <= 16; dx += CELL) if (Math.hypot(dx, dz) <= 16) padCells.add(Math.floor((st.z + dz + HALF) / CELL) * N + Math.floor((st.x + dx + HALF) / CELL));
  /** Lontano gli alberi Quaternius usano la versione semplificata. */
  function treeKind(c: number, far: boolean) {
    const k = pickTree(c);
    return far && KINDS[k].lod !== undefined ? KINDS[k].lod! : k;
  }
  function build(key: number, far: boolean) {
    const ci = key % PER, cj = Math.floor(key / PER);
    const insts: Inst[] = [];
    for (let j = cj * CH; j < (cj + 1) * CH; j++)
      for (let i = ci * CH; i < (ci + 1) * CH; i++) {
        const c = j * N + i;
        if (!wasClean[c] || blockedCell(c)) continue; // sotto case e palazzi non rinasce niente
        const x0 = i * CELL - HALF, z0 = j * CELL - HALF;
        const dHome = Math.hypot(x0 + 2, z0 + 2);
        // alberi e cespugli (anche lontano)
        const ht = hash(c, 501);
        const pad = padCells.has(c);
        if (pad) { /* piazzola dell'isola (officina, balle): solo erba */ }
        else if (dHome > 12 && ht < 0.035) add(insts, treeKind(c, far), x0 + hash(c, 503) * 4, z0 + hash(c, 504) * 4, hash(c, 505) * 6.28, 0.75 + hash(c, 506) * 0.5, c, 0.88 + hash(c, 511) * 0.27);
        else if (ht < 0.09) add(insts, !far && BUSHQ.length ? BUSHQ[(hash(c, 512) * BUSHQ.length) | 0] : 4, x0 + hash(c, 507) * 4, z0 + hash(c, 508) * 4, hash(c, 509) * 6.28, 0.7 + hash(c, 510) * 0.6, c);
        if (far) continue;
        const nt = Math.round((low ? 3 : 6) * activeTheme().tufts); // meno ciuffi nella neve e nel deserto
        for (let t = 0; t < nt; t++) add(insts, 0, x0 + hash(c * 13 + t, 520) * 4, z0 + hash(c * 13 + t, 521) * 4, hash(c * 13 + t, 522) * 6.28, 0.8 + hash(c * 13 + t, 523) * 0.8, c);
        const nf = Math.floor(hash(c, 530) * 3);
        for (let t = 0; t < nf; t++) add(insts, 1 + ((hash(c * 7 + t, 531) * 3) | 0), x0 + hash(c * 7 + t, 532) * 4, z0 + hash(c * 7 + t, 533) * 4, hash(c * 7 + t, 534) * 6.28, 0.8 + hash(c * 7 + t, 535) * 0.5, c);
        // sottobosco Quaternius: felci, piante, trifoglio, fiori, funghi, sassi (meno nel deserto e nella neve)
        if (UNDER.length && !pad && hash(c, 560) < 0.32) {
          const green = Math.min(1, activeTheme().tufts);
          const nu = hash(c, 561) < 0.3 ? 2 : 1;
          for (let t = 0; t < nu; t++) {
            const h = c * 5 + t;
            add(insts, pickUnder(hash(h, 562), green), x0 + hash(h, 563) * 4, z0 + hash(h, 564) * 4, hash(h, 565) * 6.28, 0.75 + hash(h, 566) * 0.6, c);
          }
        }
      }
    chunks.set(key, { insts, far });
  }
  function drop(key: number) {
    const ch = chunks.get(key);
    if (!ch) return;
    for (const o of ch.insts) {
      setM(o.k, o.slot, _m.makeScale(0, 0, 0));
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
      for (const im of meshes[k]) {
        im.count = high[k];
        im.visible = high[k] > 0;
        im.instanceMatrix.needsUpdate = true;
      }
    }
    dirtyK.clear();
  }
  function reload() {
    for (const key of [...chunks.keys()]) drop(key);
    lx = 1e9;
  }
  /** Arrivati i modelli Quaternius: stesse piante negli stessi posti, già cresciute, con i modelli nuovi. */
  function upgrade(q: QLib | null) {
    if (!q) return;
    for (const key of [...chunks.keys()]) drop(key);
    growing.clear();
    setup(q);
    lx = 1e9;
  }
  return { root, update, cellsChanged, reload, upgrade };
}
