// Altri mondi (il prestigio) e zone con un carattere: per ogni tema i nomi delle sei zone, i colori del terreno,
// la forma (cumuli, fiume, campi, dune, lago…), lo scenario (lampioni, casolari, palazzi, pini, cactus…) e i pesi
// dei rifiuti. Niente three qui: lo usano anche field, sim e game. Il 3D dello scenario è in src/scenery.ts.
// Mondo n: tema THEMES[n % 4], seme (salt) diverso per ogni n (0 = il mondo di sempre, salvataggi vecchi validi).
import { STATIONS, TRASH, ZONES } from './data';
import { CELL, HALF, N, cellOf, fbm, hash, heightAt, world, zoneAt, zoneDist } from './field';
import { C as RC, P_N, clearance, fromB64, rleDecode, type PlaceData } from './real/place';
import { insideBld, parseBuildings, type Bld } from './real/bld';

export type ThemeId = 'campagna' | 'citta' | 'neve' | 'deserto' | 'italia';
type C3 = [number, number, number]; // colore lineare (come le costanti nello shader del terreno)

export type Theme = {
  id: ThemeId;
  name: string; // "Campagna", "Città"…
  blurb: string;
  zones: { name: string; blurb: string }[]; // sei zone
  sky: [number, number]; // cielo in alto, orizzonte (hex sRGB)
  hemi: [number, number]; // luce emisferica cielo/terra
  grass: [C3, C3, C3]; // terreno pulito: due toni + chiazze
  soil: C3[]; // terreno sporco per zona (0..5)
  pave: C3; // asfalto / lastricato
  sand: C3; // spiaggia, sabbia, ciottoli
  rows: [C3, C3]; // campi arati / coltivati
  water: [C3, C3]; // acqua profonda / bassa (fiume, lago, oasi)
  sea: [C3, C3];
  ice: boolean; // le acque interne sono ghiacciate
  snow: boolean; // neve sui tetti e sulle cime dello scenario
  tufts: number; // densità dei ciuffi d'erba che rinascono
  trees: Record<string, number>; // moltiplicatore per specie (trees.ts) — 0 = niente; 'palm' / 'cactus' da scenery.ts
  kinds: Record<string, number>; // moltiplicatore dei pesi di comparsa dei rifiuti
};

const G_CAMPAGNA: [C3, C3, C3] = [[0.22, 0.52, 0.12], [0.38, 0.66, 0.16], [0.62, 0.7, 0.22]];

export const THEMES: Theme[] = [
  {
    id: 'campagna', name: 'Campagna', blurb: 'La campagna veneta dove tutto è cominciato.',
    zones: ZONES.map((z) => ({ name: z.name, blurb: z.blurb })),
    sky: [0x4aa8f0, 0xd6eefc], hemi: [0xcfe8ff, 0x8a7a60],
    grass: G_CAMPAGNA,
    soil: [[0.36, 0.3, 0.24], [0.3, 0.28, 0.26], [0.33, 0.32, 0.3], [0.33, 0.29, 0.2], [0.4, 0.31, 0.2], [0.45, 0.38, 0.28]],
    pave: [0.2, 0.2, 0.21], sand: [0.86, 0.78, 0.58], rows: [[0.36, 0.22, 0.12], [0.62, 0.56, 0.2]],
    water: [[0.05, 0.22, 0.3], [0.16, 0.42, 0.45]], sea: [[0.12, 0.45, 0.62], [0.25, 0.7, 0.8]],
    ice: false, snow: false, tufts: 1, trees: {}, kinds: {},
  },
  {
    id: 'citta', name: 'Città', blurb: 'Palazzi, piazze e un porto: una città intera sotto i rifiuti.',
    zones: [
      { name: 'Il condominio', blurb: 'Il cortile del palazzo dove Bidino ha trovato casa.' },
      { name: 'Lo sfasciacarrozze', blurb: 'Colline di rottami e gomme fino al cavalcavia.' },
      { name: 'Il quartiere', blurb: 'Strade, palazzi e lampioni: nessuno ritira più niente.' },
      { name: 'Il canale', blurb: 'L’acqua scorre ancora tra le fondamenta.' },
      { name: 'Il centro storico', blurb: 'Piazze e fontane sotto montagne di sacchi.' },
      { name: 'Il porto', blurb: 'Il molo, le gru, il mare. E tutto quello che il mare ha portato.' },
    ],
    sky: [0x5c9fd6, 0xdde6ee], hemi: [0xd8e6f5, 0x7c7670],
    grass: [[0.2, 0.46, 0.13], [0.33, 0.6, 0.18], [0.5, 0.62, 0.25]],
    soil: [[0.32, 0.29, 0.26], [0.27, 0.25, 0.24], [0.3, 0.29, 0.28], [0.3, 0.28, 0.24], [0.33, 0.3, 0.27], [0.3, 0.3, 0.3]],
    pave: [0.15, 0.15, 0.17], sand: [0.52, 0.49, 0.45], rows: [[0.5, 0.36, 0.26], [0.55, 0.48, 0.38]],
    water: [[0.06, 0.2, 0.24], [0.14, 0.34, 0.36]], sea: [[0.1, 0.3, 0.42], [0.2, 0.48, 0.55]],
    ice: false, snow: false, tufts: 0.8, trees: { fir: 0, cypress: 0.3, willow: 0.2 },
    kinds: { auto: 2.5, furgone: 2, autobus: 3, cabina: 2, cassonetto: 2, vespina: 2, monopattino: 2, bici: 1.5, cono: 2, carrello: 1.5, insegna: 2, trattore: 0.1, barca: 0.6, vagone: 0.5 },
  },
  {
    id: 'neve', name: 'Neve', blurb: 'Montagne, pini e un lago ghiacciato. Fa freddo, ma si pulisce lo stesso.',
    zones: [
      { name: 'La baita', blurb: 'Il rifugio di Bidino, col camino acceso.' },
      { name: 'La discarica gelata', blurb: 'Cumuli di sacchi congelati, duri come il marmo.' },
      { name: 'Il villaggio', blurb: 'Baite, muretti e lampioni sepolti dalla roba.' },
      { name: 'Il lago ghiacciato', blurb: 'Sotto il ghiaccio dorme un lago. Sopra, frigoriferi.' },
      { name: 'Le piste', blurb: 'File di pini, baite e piste da sci da liberare.' },
      { name: 'Il fiordo', blurb: 'Scogli, ghiaccio e un mare scuro pieno di relitti.' },
    ],
    sky: [0x7fb2dc, 0xeef4fa], hemi: [0xe8f2ff, 0x8a96a8],
    grass: [[0.78, 0.82, 0.88], [0.9, 0.93, 0.97], [0.66, 0.74, 0.82]],
    soil: [[0.34, 0.33, 0.33], [0.28, 0.27, 0.28], [0.36, 0.35, 0.36], [0.32, 0.33, 0.35], [0.38, 0.37, 0.38], [0.3, 0.31, 0.33]],
    pave: [0.25, 0.26, 0.29], sand: [0.42, 0.43, 0.45], rows: [[0.85, 0.88, 0.94], [0.7, 0.76, 0.84]],
    water: [[0.3, 0.5, 0.64], [0.55, 0.74, 0.86]], sea: [[0.05, 0.2, 0.3], [0.12, 0.34, 0.42]],
    ice: true, snow: true, tufts: 0.25, trees: { oak: 0, cypress: 0, poplar: 0, willow: 0, birch: 0.5, fir: 3 },
    kinds: { barca: 0.4, trattore: 0.4, monopattino: 0.4, ventilatore: 0.4, condizionatore: 0.3, gomma: 1.6, valigia: 1.5 },
  },
  {
    id: 'deserto', name: 'Deserto', blurb: 'Dune, cactus e un’oasi: il vento ha portato qui di tutto.',
    zones: [
      { name: 'L’accampamento', blurb: 'La tenda di Bidino all’ombra delle palme.' },
      { name: 'La discarica nel deserto', blurb: 'Colline di sacchi cotti dal sole.' },
      { name: 'Il villaggio di fango', blurb: 'Case di terra cruda, muri crollati, un lampione.' },
      { name: 'L’oasi', blurb: 'Acqua e palme. E auto sventrate fino alla riva.' },
      { name: 'Le dune', blurb: 'Dune, cactus e rocce, a perdita d’occhio.' },
      { name: 'La costa', blurb: 'Dove il deserto incontra il mare.' },
    ],
    sky: [0x5aaee8, 0xf3e4c8], hemi: [0xfff0d8, 0xb08a5a],
    grass: [[0.62, 0.5, 0.28], [0.74, 0.6, 0.34], [0.42, 0.5, 0.2]],
    soil: [[0.4, 0.3, 0.2], [0.33, 0.27, 0.22], [0.42, 0.32, 0.22], [0.38, 0.3, 0.2], [0.46, 0.34, 0.2], [0.44, 0.36, 0.24]],
    pave: [0.5, 0.36, 0.22], sand: [0.9, 0.74, 0.48], rows: [[0.7, 0.55, 0.32], [0.6, 0.46, 0.26]],
    water: [[0.04, 0.3, 0.32], [0.12, 0.55, 0.5]], sea: [[0.08, 0.42, 0.58], [0.18, 0.72, 0.72]],
    ice: false, snow: false, tufts: 0.35, trees: { oak: 0, fir: 0, birch: 0, willow: 0, cypress: 0.15, poplar: 0, palm: 3, cactus: 4 },
    kinds: { gomma: 1.6, auto: 1.3, furgone: 1.3, bici: 0.4, materasso: 1.3, barca: 0.4, vespina: 0.5, cabina: 0.3, vagone: 1.5, escavatore: 1.5 },
  },
];

/** I luoghi veri d'Italia (src/real): colori da città italiana, rifiuti da città. Non sta nel giro dei temi. */
export const ITALIA: Theme = {
  id: 'italia', name: 'Italia', blurb: 'Un posto vero, con le sue strade e le sue piazze.',
  zones: ZONES.map((z) => ({ name: z.name, blurb: z.blurb })),
  sky: [0x4f9fe0, 0xdce9f2], hemi: [0xd8e8f8, 0x857a6a],
  grass: [[0.2, 0.48, 0.12], [0.34, 0.62, 0.17], [0.55, 0.64, 0.24]],
  soil: [[0.33, 0.3, 0.26], [0.3, 0.28, 0.25], [0.32, 0.3, 0.27], [0.31, 0.28, 0.24], [0.34, 0.3, 0.25], [0.36, 0.32, 0.26]],
  pave: [0.13, 0.13, 0.14], sand: [0.6, 0.55, 0.47], rows: [[0.42, 0.3, 0.18], [0.58, 0.54, 0.24]],
  water: [[0.06, 0.24, 0.3], [0.15, 0.4, 0.42]], sea: [[0.1, 0.38, 0.55], [0.22, 0.6, 0.7]],
  ice: false, snow: false, tufts: 0.8, trees: { fir: 0.2, cypress: 1, willow: 0.6 },
  kinds: { auto: 2, furgone: 1.6, autobus: 2, cabina: 1.5, cassonetto: 2.5, vespina: 2.5, monopattino: 2, bici: 2, cono: 2, carrello: 1.5, insegna: 1.5, trattore: 0.3, barca: 0.3, vagone: 0.3, escavatore: 0.6 },
};
let place: PlaceData | null = null;
/** Il luogo vero attivo (null nei mondi a tema). */
export const activePlace = () => place;
// densità dei rifiuti per classe di suolo
const REAL_MUL: Record<number, number> = {
  [RC.ground]: 0.75, [RC.road]: 1.05, [RC.path]: 0.9, [RC.square]: 1.15, [RC.water]: 0, [RC.sea]: 0, [RC.building]: 0,
  [RC.park]: 0.8, [RC.wood]: 0.55, [RC.farm]: 0.5, [RC.sand]: 0.8, [RC.rail]: 0.7, [RC.paved]: 1, [RC.town]: 0.95,
};
/**
 * Dopo applyWorld(n): il mondo n diventa un luogo vero (src/real). Altezze, suolo, zone coi nomi del posto,
 * celle bloccate dagli edifici (tranne attorno al rifugio e alle isole ecologiche, dove si demolisce).
 */
export function applyPlace(p: PlaceData) {
  place = p;
  T = ITALIA;
  let salt = 0;
  for (const ch of p.id) salt = (Math.imul(salt, 31) + ch.charCodeAt(0)) | 0;
  world.salt = salt || 1;
  world.shape = null;
  const cls = rleDecode(fromB64(p.cls), P_N * P_N);
  placeStations(cls);
  // il rifugio sta già in uno spazio aperto (il server sposta il centro) e le isole ecologiche nello slargo vero più
  // vicino: tutti gli edifici restano. Solo se proprio non c'è posto, quelli che toccano una piazzola non si
  // costruiscono (e quelli fuori dall'isola, nel mare)
  buildings = [];
  for (const b of parseBuildings(p)) {
    let out = Math.hypot(b.cx, b.cz) > 725;
    for (const r of b.rings) for (let i = 0; !out && i < r.length; i += 2) if (keepOut(r[i], r[i + 1], 0)) out = true;
    if (!out) {
      buildings.push(b);
      continue;
    }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < b.rings[0].length; i += 2) (x0 = Math.min(x0, b.rings[0][i])), (x1 = Math.max(x1, b.rings[0][i])), (z0 = Math.min(z0, b.rings[0][i + 1])), (z1 = Math.max(z1, b.rings[0][i + 1]));
    for (let j = Math.max(0, Math.floor((z0 + HALF) / CELL)); j <= Math.min(N - 1, Math.floor((z1 + HALF) / CELL)); j++)
      for (let i = Math.max(0, Math.floor((x0 + HALF) / CELL)); i <= Math.min(N - 1, Math.floor((x1 + HALF) / CELL)); i++) {
        const c = j * N + i;
        if (cls[c] === RC.building && insideBld(b, i * CELL - HALF + CELL / 2, j * CELL - HALF + CELL / 2)) cls[c] = RC.paved;
      }
  }
  for (let c = 0; c < N * N; c++) {
    if (cls[c] !== RC.building && cls[c] !== RC.water && cls[c] !== RC.sea) continue;
    const x = (c % N) * CELL - HALF + CELL / 2, z = Math.floor(c / N) * CELL - HALF + CELL / 2;
    if (keepOut(x, z, 0)) cls[c] = RC.paved;
  }
  const soft = (want: (k: number) => boolean) => {
    const a = new Float32Array(N * N), out = new Float32Array(N * N);
    for (let c = 0; c < N * N; c++) a[c] = want(cls[c]) ? 1 : 0;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let s = 0, n = 0;
        for (let v = -1; v <= 1; v++)
          for (let u = -1; u <= 1; u++) {
            const ii = i + u, jj = j + v;
            if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
            s += a[jj * N + ii] * (u || v ? 1 : 2);
            n += u || v ? 1 : 2;
          }
        out[j * N + i] = s / n;
      }
    return out;
  };
  const mul = new Float32Array(N * N);
  for (let c = 0; c < N * N; c++) mul[c] = REAL_MUL[cls[c]] ?? 0.8;
  world.real = { cls, h: Float32Array.from(p.h, (v) => v / 10), wet: soft((k) => k === RC.water), sea: soft((k) => k === RC.sea), mul };
  const mask = new Uint8Array(N * N);
  for (let c = 0; c < N * N; c++) if (cls[c] === RC.building || cls[c] === RC.water || cls[c] === RC.sea) mask[c] = 1;
  world.mask = mask;
  ZONES.forEach((z, i) => Object.assign(z, p.zones[i] ?? {}));
  buildWalls(buildings);
  const mulK = new Float32Array(TRASH.length).fill(1);
  TRASH.forEach((t, i) => (mulK[i] = ITALIA.kinds[t.id] ?? 1));
  world.kindMul = mulK;
  placed = null;
  realBlocks = cls;
}
let buildings: Bld[] = [];
/** Edifici da costruire nel luogo vero attivo (src/real/buildings.ts). */
export const placeBuildings = () => buildings;
/** Rifugio e isole ecologiche: lì gli edifici veri non si costruiscono (piazzale libero). */
export const keepOut = (x: number, z: number, r: number) => {
  const kc = place ? 13 : 16, ks = place ? 8 : 15; // nei luoghi veri solo la piazzola, il resto è com'è
  return Math.hypot(x, z) < kc + r || STATIONS.some((st) => Math.hypot(st.x - x, st.z - z) < ks + r);
};
const HOME = STATIONS.map((st) => ({ x: st.x, z: st.z }));
/**
 * Luogo vero: ogni isola ecologica va nello slargo vero più vicino al suo posto sul cerchio (piazza, parcheggio,
 * prato: almeno 11 m liberi da case e acqua), nella stessa zona e lontana dalle altre.
 */
function placeStations(cls: Uint8Array) {
  const cl = clearance(cls, (k) => k === RC.building || k === RC.water || k === RC.sea);
  const done: { x: number; z: number }[] = [];
  STATIONS.forEach((st, k) => {
    Object.assign(st, HOME[k]);
    if (k === 0) return done.push(st); // accanto al rifugio
    const ci = Math.floor((st.x + HALF) / CELL), cj = Math.floor((st.z + HALF) / CELL);
    let best: [number, number] | null = null, bd = Infinity;
    for (let j = cj - 40; j <= cj + 40; j++)
      for (let i = ci - 40; i <= ci + 40; i++) {
        if (i < 0 || j < 0 || i >= N || j >= N || cl[j * N + i] < 11) continue;
        const x = (i + 0.5) * CELL - HALF, z = (j + 0.5) * CELL - HALF, d = Math.hypot(x - st.x, z - st.z);
        if (d >= bd || Math.hypot(x, z) > 690 || zoneAt(x, z) !== st.zone || done.some((o) => Math.hypot(o.x - x, o.z - z) < 70)) continue;
        // un po' meglio le piazze e i piazzali, dove un'isola ecologica ci starebbe davvero
        const c = cls[j * N + i], w = c === RC.square || c === RC.paved ? 0.75 : c === RC.road ? 1.2 : 1;
        if (d * w < bd) (bd = d * w), (best = [x, z]);
      }
    if (best) [st.x, st.z] = best;
    done.push(st);
  });
}
// muri degli edifici veri per le collisioni: segmenti su una griglia da 8 m
const WG = 8, WN = Math.ceil((HALF * 2) / WG);
let walls = new Float32Array(0), wallGrid: Map<number, number[]> | null = null, bldGrid: Map<number, number[]> | null = null;
function buildWalls(list: Bld[]) {
  const segs: number[] = [];
  wallGrid = new Map();
  bldGrid = new Map();
  const add = (m: Map<number, number[]>, k: number, v: number) => {
    const a = m.get(k);
    if (a) a.push(v);
    else m.set(k, [v]);
  };
  const gi = (v: number) => Math.max(0, Math.min(WN - 1, Math.floor((v + HALF) / WG)));
  list.forEach((b, bi) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const r of b.rings) {
      const n = r.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1];
        x0 = Math.min(x0, ax);
        x1 = Math.max(x1, ax);
        z0 = Math.min(z0, az);
        z1 = Math.max(z1, az);
        const s = segs.length / 4;
        segs.push(ax, az, bx, bz);
        for (let v = gi(Math.min(az, bz)); v <= gi(Math.max(az, bz)); v++) for (let u = gi(Math.min(ax, bx)); u <= gi(Math.max(ax, bx)); u++) add(wallGrid!, v * WN + u, s);
      }
    }
    for (let v = gi(z0); v <= gi(z1); v++) for (let u = gi(x0); u <= gi(x1); u++) add(bldGrid!, v * WN + u, bi);
  });
  walls = Float32Array.from(segs);
}
let lastSeg = -1;
/** Punto del muro più vicino a (x, z) entro `cells` celle della griglia: [px, pz, distanza] (segmento in lastSeg). */
function nearestWall(x: number, z: number, cells: number): [number, number, number] {
  const u0 = Math.floor((x + HALF) / WG), v0 = Math.floor((z + HALF) / WG);
  let bx = 0, bz = 0, bd = Infinity;
  lastSeg = -1;
  const seen = new Set<number>();
  for (let v = v0 - cells; v <= v0 + cells; v++)
    for (let u = u0 - cells; u <= u0 + cells; u++) {
      const l = u < 0 || v < 0 || u >= WN || v >= WN ? undefined : wallGrid!.get(v * WN + u);
      if (!l) continue;
      for (const s of l) {
        if (seen.has(s)) continue;
        seen.add(s);
        const ax = walls[s * 4], az = walls[s * 4 + 1], dx = walls[s * 4 + 2] - ax, dz = walls[s * 4 + 3] - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
        if (d < bd) (bd = d), (bx = px), (bz = pz), (lastSeg = s);
      }
    }
  return [bx, bz, bd];
}
/** Dentro un edificio vero? */
export function inBuilding(x: number, z: number) {
  if (!bldGrid) return false;
  const l = bldGrid.get(Math.floor((z + HALF) / WG) * WN + Math.floor((x + HALF) / WG));
  return !!l && l.some((i) => insideBld(buildings[i], x, z));
}
/** Quota del tetto dell'edificio vero sopra (x, z), o -Infinity se lì non c'è un edificio. */
export function buildingTop(x: number, z: number) {
  if (!bldGrid) return -Infinity;
  const l = bldGrid.get(Math.floor((z + HALF) / WG) * WN + Math.floor((x + HALF) / WG));
  if (!l) return -Infinity;
  for (const i of l) if (insideBld(buildings[i], x, z)) return heightAt(x, z) + buildings[i].h;
  return -Infinity;
}
/** Muri veri vicini (per i cartelli delle vie): il punto di muro più vicino entro r metri e la direzione del muro. */
export function wallNear(x: number, z: number, r: number): [number, number, number, number] | null {
  if (!wallGrid) return null;
  const [px, pz, d] = nearestWall(x, z, Math.ceil(r / WG));
  if (d > r || lastSeg < 0) return null;
  const s = lastSeg, dx = walls[s * 4 + 2] - walls[s * 4], dz = walls[s * 4 + 3] - walls[s * 4 + 1], l = Math.hypot(dx, dz) || 1;
  return [px, pz, dx / l, dz / l];
}
/** Suolo aperto in un luogo vero: né dentro un edificio né in acqua. */
export function openGround(x: number, z: number) {
  if (inBuilding(x, z)) return false;
  const k = world.real?.cls[cellOf(x, z)];
  return k !== RC.water && k !== RC.sea;
}
let realBlocks: Uint8Array | null = null;
/** Cella in cui non si entra (edificio o mare) in un luogo vero. */
const solidCell = (i: number, j: number) => {
  if (!realBlocks || i < 0 || j < 0 || i >= N || j >= N) return false;
  const k = realBlocks[j * N + i];
  return k === RC.sea || (k === RC.building && !wallGrid);
};

// ---------- quale mondo ----------
export const PRESTIGE_AT = 0.95; // frazione del mondo da pulire per partire verso il prossimo
export const PRESTIGE_STEP = 0.5; // +50% crediti e robot per ogni mondo pulito
export const prestigeMult = (n: number) => 1 + PRESTIGE_STEP * Math.max(0, n);
export const themeOf = (n: number) => THEMES[((n % THEMES.length) + THEMES.length) % THEMES.length];
/** Nome del mondo n: "Campagna", "Città"… e al secondo giro "Neve II". */
export function worldName(n: number) {
  const lap = Math.floor(n / THEMES.length);
  return themeOf(n).name + (lap ? ' ' + ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][Math.min(8, lap - 1)] : '');
}
/** Dopo i mondi a tema si va in Italia: il viaggio dal mondo n porta a un posto vero? */
export const italyNext = (n: number) => n + 1 >= THEMES.length;
/** Nome di dove si gioca adesso (il posto vero o il mondo a tema). */
export const hereName = () => place?.name ?? worldName(cur);
/** Nome della prossima meta dal mondo n. */
export const nextName = (n: number) => (italyNext(n) ? 'Italia' : worldName(n + 1));
const saltOf = (n: number) => (n === 0 ? 0 : (Math.imul(n, 0x9e3779b1) ^ 0x5bd1e995) | 0);

/** Stato del salvataggio che riparte in un mondo nuovo: si resetta l'economia, si tiene il resto (personaggi, album, trofei, livelli…). */
export const TRAVEL_RESET = ['kg', 'bin', 'binBonus', 'tool', 'tools', 'tracks', 'bots', 'perks', 'zoneSel', 'pos', 'field', 'surprise', 'pressed', 'explore', 'ab'] as const; // surprise: i boss tornano nel mondo nuovo
export function travelState<S extends { world: number }>(s: S, fresh: S): S {
  const out = { ...s } as Record<string, unknown>;
  for (const k of TRAVEL_RESET) if (k in fresh) out[k] = structuredClone((fresh as Record<string, unknown>)[k]);
  out.world = s.world + 1;
  return out as S;
}

// ---------- mondo attivo ----------
let cur = 0;
let T = THEMES[0];
export const activeWorld = () => cur;
export const activeTheme = () => T;

/** Imposta il mondo n prima di creare Field/terreno: seme, nomi delle zone, forma, pesi, scenario. */
export function applyWorld(n: number) {
  cur = Math.max(0, Math.floor(n) || 0);
  place = null;
  realBlocks = null;
  wallGrid = bldGrid = null;
  world.real = null;
  STATIONS.forEach((st, k) => Object.assign(st, HOME[k]));
  T = themeOf(cur);
  world.salt = saltOf(cur);
  world.shape = null;
  world.mask = null;
  ZONES.forEach((z, i) => Object.assign(z, T.zones[i])); // i nomi delle zone li leggono HUD, recinto, mappa
  const mul = new Float32Array(TRASH.length).fill(1);
  TRASH.forEach((t, i) => (mul[i] = T.kinds[t.id] ?? 1));
  world.kindMul = cur === 0 ? null : mul;
  world.shape = shapeFor(T.id);
  placed = null;
  world.mask = scenery().mask;
}

// ---------- geografia delle zone ----------
const R = ZONES.map((z) => z.r);
const lin = (x: number) => Math.min(1, Math.max(0, x));
const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Appartenenza morbida alla zona i (0..1) data la distanza zonale d. */
export function zoneW(d: number, i: number, B = 16) {
  const a = i ? sm(R[i - 1] - B, R[i - 1] + B, d) : 1;
  const b = i < R.length - 1 ? sm(R[i] - B, R[i] + B, d) : 0;
  return a * (1 - b);
}
/** Distanza dal fiume/canale che gira nella zona 3 (anello sinuoso). */
function riverDist(x: number, z: number) {
  const a = Math.atan2(z, x);
  const rc = (R[2] + R[3]) / 2 + Math.sin(a * 3 + 1 + world.salt * 1e-9) * 38 + Math.sin(a * 8 - 0.5) * 12;
  return Math.abs(Math.hypot(x, z) - rc);
}
const RIVER_W = 6;
/** Lago (neve) / pozze dell'oasi (deserto) nella zona 3. */
const lakeAt = (x: number, z: number, oasis: boolean) => (oasis ? sm(0.64, 0.7, fbm(x * 0.012, z * 0.012, 71, 3)) : sm(0.55, 0.61, fbm(x * 0.005, z * 0.005, 73, 3)));
/** Griglia delle strade in città (maglia 56 m). */
const STREET = 56;
function streetDist(x: number, z: number) {
  const fx = Math.abs((((x + 28) % STREET) + STREET) % STREET - STREET / 2);
  const fz = Math.abs((((z + 28) % STREET) + STREET) % STREET - STREET / 2);
  return Math.min(fx, fz);
}
/** Anello stradale della periferia (campagna). */
const ringRoad = (x: number, z: number) => Math.abs(Math.hypot(x, z) - (R[1] + R[2]) / 2 - 8 * Math.sin(Math.atan2(z, x) * 4));

function shapeFor(id: ThemeId) {
  return (x: number, z: number, h0: number) => {
    const d = zoneDist(x, z), dr = Math.hypot(x, z);
    const w1 = zoneW(d, 1), w2 = zoneW(d, 2), w3 = zoneW(d, 3), w4 = zoneW(d, 4), w5 = zoneW(d, 5);
    // la discesa verso il mare (heightAt) si toglie e si rimette alla fine: si ritocca solo la terraferma
    const ct = dr > 700 ? -Math.pow((dr - 700) / 60, 2) * 4 : 0;
    let h = h0 - ct;
    // discarica: colline di rifiuti (tutti i temi)
    if (w1 > 0) h += Math.pow(fbm(x * 0.03, z * 0.03, 61, 3), 2.6) * 18 * w1;
    if (id === 'campagna') {
      h = h * (1 - 0.6 * w2) + 0.5 * w2; // periferia piana
      if (w3 > 0) {
        h = h + (h - 0.4) * 0.5 * w3; // pendii più ripidi
        h -= 2.6 * w3 * sm(RIVER_W + 7, RIVER_W - 2, riverDist(x, z)); // il letto del fiume
      }
      if (w4 > 0) h = h * (1 - 0.75 * w4) + 0.7 * w4; // pianura
      if (w5 > 0) h = h * (1 - 0.55 * w5) + 0.6 * w5;
    } else if (id === 'citta') {
      const flat = 1 - w1 * 0.3;
      h = h * (1 - 0.8 * flat) + 0.6 * flat; // la città è piana (lo sfasciacarrozze no)
      if (w3 > 0) h -= 2.4 * w3 * sm(RIVER_W + 6, RIVER_W - 1, riverDist(x, z)); // il canale
    } else if (id === 'neve') {
      h = h * 1.7 - 0.4; // montagne
      if (w3 > 0) {
        const lk = lakeAt(x, z, false);
        h = h * (1 - lk * w3) + (0.2 - lk * 1.2) * w3 * lk; // il lago piatto
      }
      if (w4 > 0) h = h * (1 - 0.3 * w4);
      if (w5 > 0) h = h * (1 - 0.4 * w5) + 0.6 * w5;
    } else {
      h = h * 0.55 + 0.3; // deserto: colline basse
      if (w3 > 0) h -= 1.8 * w3 * lakeAt(x, z, true);
      if (w4 > 0 || w2 > 0) {
        // dune: creste parallele deformate dal rumore
        const u = (x * 0.8 + z * 0.6) * 0.03 + fbm(x * 0.006, z * 0.006, 77, 2) * 5;
        const ridge = Math.pow(1 - Math.abs(Math.sin(u)), 1.6);
        h += ridge * (9 * w4 + 1.5 * w2) * (0.6 + 0.6 * fbm(x * 0.01, z * 0.01, 79, 2));
      }
      if (w5 > 0) h = h * (1 - 0.5 * w5) + 0.6 * w5;
    }
    // la costa scende dolce verso una spiaggia larga (riva a ~735 m)
    h += (0.5 - h) * sm(650, 698, dr);
    // mai sotto il livello del mare nell'entroterra (il piano del mare copre tutto il mondo a -1,2 m)
    return Math.max(h, -0.8) + ct;
  };
}

/**
 * Superficie del terreno in un punto per lo shader: [acqua, lastricato, campi, sabbia, lush]
 * (lush: +1 più verde, -1 più giallo). Calcolato per vertice (4 m) da terrain.ts.
 */
export function surfaceAt(x: number, z: number, h: number, out: number[]) {
  if (world.real) return realSurface(x, z, out);
  const d = zoneDist(x, z), dr = Math.hypot(x, z);
  const w1 = zoneW(d, 1), w2 = zoneW(d, 2), w3 = zoneW(d, 3), w4 = zoneW(d, 4), w5 = zoneW(d, 5);
  let water = 0, pave = 0, rows = 0, sand = 0, lush = 0;
  const beach = sm(640, 690, dr) * sm(3, 1, h);
  const id = T.id;
  if (id === 'campagna') {
    water = w3 * lin((RIVER_W + 6 - riverDist(x, z)) / 12); // lineare nella distanza: lo shader taglia a 0,5, riva liscia
    // anello stradale e piazzali d'asfalto rettangolari (maglia 24 m)
    pave = w2 * Math.max(sm(7, 4.5, ringRoad(x, z)), hash(Math.floor(x / 24) * 919 + Math.floor(z / 24), 81) < 0.22 ? 1 : 0);
    rows = w4;
    sand = Math.max(beach, w5 * sm(0.5, 0.62, fbm(x * 0.02, z * 0.02, 85, 3)) * 0.8); // dune con l'erba vicino al mare
    lush = w3 * 0.8 - w4 * 0.35 - w1 * 0.3;
  } else if (id === 'citta') {
    water = w3 * lin((RIVER_W + 3 - riverDist(x, z)) / 6);
    // strade d'asfalto (maglia 56 m), isolati lastricati chiari (sand), qualcuno a parco; fondamenta del canale, banchina del porto
    const st = sm(5.5, 3.5, streetDist(x, z)), wc = w2 + w4;
    pave = Math.max(wc * st, w5 * sm(670, 690, dr) * (h > -0.6 ? 1 : 0));
    const ci = Math.floor((x + 28) / STREET), cj = Math.floor((z + 28) / STREET);
    const piazza = w4 > 0.5 && hash(ci * 977 + cj, 91) < 0.4, park = hash(ci * 977 + cj, 92) < 0.25;
    sand = wc * (1 - st) * (piazza || !park ? 1 : 0);
    pave = Math.max(pave, w3 * lin((RIVER_W + 10 - riverDist(x, z)) / 8)); // fondamenta lungo il canale (sotto l'acqua)
    sand = Math.max(sand, beach * 0.6);
    lush = w3 * 0.3;
  } else if (id === 'neve') {
    water = w3 * lin(0.5 + (fbm(x * 0.005, z * 0.005, 73, 3) - 0.58) * 14);
    pave = w2 * sm(3.5, 2, ringRoad(x, z));
    sand = sm(660, 700, dr) * sm(2.5, 0.5, h);
    rows = 0;
  } else {
    water = w3 * lin(0.5 + (fbm(x * 0.012, z * 0.012, 71, 3) - 0.685) * 14);
    pave = w2 * sm(0.62, 0.68, fbm(x * 0.03, z * 0.03, 83, 2)) * 0.8;
    sand = Math.max(beach, w4 * 0.7 + w1 * 0.3);
    lush = w3 * sm(0.55, 0.64, fbm(x * 0.012, z * 0.012, 71, 3)) * 1.4 - w4;
  }
  out[0] = water;
  out[1] = Math.min(1, pave);
  out[2] = rows;
  out[3] = Math.min(1, sand);
  out[4] = Math.max(-1, Math.min(1, lush));
  return out;
}
/** Suolo di un luogo vero: per vertice (4 m) la media delle celle attorno, così i bordi non sono a scalini. */
function realSurface(x: number, z: number, out: number[]) {
  const cls = world.real!.cls;
  let water = 0, pave = 0, rows = 0, sand = 0, lush = 0;
  const i0 = Math.floor((x + HALF) / CELL - 0.5), j0 = Math.floor((z + HALF) / CELL - 0.5);
  for (let v = 0; v <= 1; v++)
    for (let u = 0; u <= 1; u++) {
      const i = Math.min(N - 1, Math.max(0, i0 + u)), j = Math.min(N - 1, Math.max(0, j0 + v));
      const k = cls[j * N + i];
      if (k === RC.water || k === RC.sea) water += 0.25;
      else if (k === RC.road || k === RC.rail) pave += 0.25;
      else if (k === RC.paved) pave += 0.18;
      else if (k === RC.square || k === RC.sand || k === RC.path) sand += 0.25;
      else if (k === RC.town || k === RC.building) (sand += 0.1), (lush -= 0.05);
      else if (k === RC.farm) rows += 0.25;
      else if (k === RC.park) lush += 0.2;
      else if (k === RC.wood) lush += 0.3;
    }
  const d = Math.hypot(x, z);
  if (d > 705) sand = Math.max(sand, Math.min(1, (d - 705) / 20)); // la riva del bordo
  out[0] = water;
  out[1] = Math.min(1, pave);
  out[2] = rows;
  out[3] = Math.min(1, sand);
  out[4] = Math.max(-1, Math.min(1, lush));
  return out;
}
/** Colore dello sporco (per vertice): mescola le tinte delle zone vicine. */
export function soilAt(x: number, z: number, out: number[]) {
  const d = zoneDist(x, z);
  out[0] = out[1] = out[2] = 0;
  let w = 0;
  for (let i = 0; i < 6; i++) {
    const k = zoneW(d, i, 20);
    if (k <= 0) continue;
    out[0] += T.soil[i][0] * k;
    out[1] += T.soil[i][1] * k;
    out[2] += T.soil[i][2] * k;
    w += k;
  }
  if (w > 0) for (let i = 0; i < 3; i++) out[i] /= w;
  else out.splice(0, 3, ...T.soil[5]);
  return out;
}

// ---------- scenario: dove stanno i pezzi ----------
export type PropKind =
  | 'lamp' | 'wall' | 'farm' | 'bale' | 'poplar' | 'umbrella' | 'pier' | 'palazzo' | 'fountain' | 'pine' | 'chalet' | 'cactus' | 'palm' | 'rock' | 'adobe' | 'floe' | 'crane' | 'tent' | 'shed';
export type Prop = { k: PropKind; x: number; z: number; yaw: number; s: number; v: number; y?: number }; // v = variante
export type Solid = { x: number; z: number; r: number };
type Placed = { props: Prop[]; solids: Solid[]; mask: Uint8Array; grid: Map<number, Solid[]>; wet: Uint8Array };
let placed: Placed | null = null;

/** Lo scenario del mondo attivo (calcolato una volta). */
export function scenery(): Placed {
  if (placed) return placed;
  if (place) return (placed = realScenery());
  const props: Prop[] = [], solids: Solid[] = [];
  const mask = new Uint8Array(N * N);
  const free = (x: number, z: number, r: number) => {
    if (Math.hypot(x, z) < 24 + r) return false; // il rifugio e la partenza
    for (const st of STATIONS) if (Math.hypot(st.x - x, st.z - z) < 13 + r) return false;
    return true;
  };
  const block = (x: number, z: number, r: number) => {
    for (let i = Math.floor((x - r + HALF) / CELL); i <= Math.floor((x + r + HALF) / CELL); i++)
      for (let j = Math.floor((z - r + HALF) / CELL); j <= Math.floor((z + r + HALF) / CELL); j++) {
        if (i < 0 || j < 0 || i >= N || j >= N) continue;
        const cx = i * CELL - HALF + CELL / 2, cz = j * CELL - HALF + CELL / 2;
        if (Math.abs(cx - x) < r + 1 && Math.abs(cz - z) < r + 1) mask[j * N + i] = 1;
      }
  };
  /** Mette un pezzo: solid = raggio di collisione (0 niente), cover = raggio delle celle senza rifiuti (0 niente). */
  const put = (k: PropKind, x: number, z: number, yaw: number, s = 1, v = 0, solid = 0, cover = 0, y?: number) => {
    props.push({ k, x, z, yaw, s, v, y });
    if (solid > 0) solids.push({ x, z, r: solid });
    if (k === 'shed') for (const t of [-6.5, 0, 6.5]) solids.push({ x: x + t * s * Math.cos(yaw), z: z - t * s * Math.sin(yaw), r: 6.6 * s }); // capannone 22×12
    if (k === 'wall') for (const t of [-2, 0, 2]) solids.push({ x: x + t * s * Math.cos(yaw), z: z - t * s * Math.sin(yaw), r: 0.75 * s }); // muro lungo 6 m
    if (cover > 0) block(x, z, cover);
  };
  /** Punti su una griglia con jitter, nella zona `zone` (per distanza zonale), con probabilità p. */
  const scatter = (zone: number, step: number, p: number, seed: number, fn: (x: number, z: number, u: number) => void) => {
    const n = Math.ceil((2 * R[zone]) / step);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const id = j * 4096 + i;
        if (hash(id, seed) > p) continue;
        const x = -R[zone] + (i + 0.15 + hash(id, seed + 1) * 0.7) * step, z = -R[zone] + (j + 0.15 + hash(id, seed + 2) * 0.7) * step;
        const d = zoneDist(x, z);
        if (d < (zone ? R[zone - 1] + 6 : 0) || d > R[zone] - 6 || Math.hypot(x, z) > 738) continue;
        fn(x, z, hash(id, seed + 3));
      }
  };
  const wet = (x: number, z: number) => surfaceAt(x, z, heightAt(x, z), _s)[0] > 0.3;
  const _s: number[] = [];
  const id = T.id;
  const yawOut = (x: number, z: number) => Math.atan2(x, z);

  // --- discarica: in tutti i temi qualche lampione storto e rottami di muro
  scatter(1, 34, 0.35, 300, (x, z, u) => {
    if (!free(x, z, 3)) return;
    if (u < 0.5) put('wall', x, z, u * 20, 0.8 + u * 0.5, 1, 0, 3);
    else put('rock', x, z, u * 9, 1 + u, id === 'neve' ? 1 : 0, 1.2, 1.5);
  });

  if (id === 'campagna') {
    // periferia: lampioni lungo l'anello stradale, muri rotti sulle chiazze d'asfalto
    const rr = (R[1] + R[2]) / 2;
    for (let k = 0, n = Math.floor((2 * Math.PI * rr) / 24); k < n; k++) {
      const a = (k / n) * Math.PI * 2, r = rr + 8 * Math.sin(a * 4) + 5;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (free(x, z, 1)) put('lamp', x, z, a + Math.PI, 1, 0, 0.3);
    }
    scatter(2, 26, 0.45, 310, (x, z, u) => {
      if (u < 0.16) {
        if (free(x, z, 14)) put('shed', x, z, Math.floor(u * 100) * (Math.PI / 2), 1, Math.floor(u * 60) % 2, 0, 12);
        return;
      }
      if (!free(x, z, 4)) return;
      if (u < 0.7) put('wall', x, z, u * 30, 0.9 + u * 0.4, 0, 0, 3.2);
      else put('lamp', x, z, u * 9, 1, 1, 0.3);
    });
    // valle: rocce e massi lungo il fiume
    scatter(3, 30, 0.4, 320, (x, z, u) => {
      if (!free(x, z, 2) || wet(x, z)) return;
      put('rock', x, z, u * 9, 0.8 + u * 1.4, 0, 1.0 + u, 1.5);
    });
    // pianura: casolari, balle di fieno e filari di pioppi sui bordi dei campi (maglia 48 m)
    const P = 48, n = Math.ceil((2 * R[4]) / P);
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const x0 = i * P, z0 = j * P, cx = x0 + P / 2, cz = z0 + P / 2;
        const d = zoneDist(cx, cz);
        if (d < R[3] + 12 || d > R[4] - 10) continue;
        const h = hash(i * 1013 + j, 330);
        if (h < 0.3) {
          // filare di pioppi sul bordo nord (o ovest) del campo
          const alongX = hash(i * 1013 + j, 331) < 0.5;
          for (let t = 0; t < 8; t++) {
            const x = alongX ? x0 + 3 + t * 6 : x0, z = alongX ? z0 : z0 + 3 + t * 6;
            if (free(x, z, 1)) put('poplar', x, z, t * 1.7, 0.9 + hash(i + t, 332) * 0.3, 0, 0.45);
          }
        }
        if (h > 0.86 && free(cx, cz, 9)) put('farm', cx, cz, Math.floor(hash(i, j + 333) * 4) * (Math.PI / 2), 1, hash(i * 7 + j, 334) < 0.5 ? 0 : 1, 6.5, 8);
        else if (h > 0.55 && h < 0.75) {
          // balle di fieno sparse nel campo
          const nb = 2 + Math.floor(hash(i, j + 335) * 4);
          for (let b = 0; b < nb; b++) {
            const x = x0 + 8 + hash(i * 31 + b, j + 336) * 32, z = z0 + 8 + hash(i * 37 + b, j + 337) * 32;
            if (free(x, z, 2)) put('bale', x, z, hash(b, i + j) * 6.28, 1, 0, 1.0, 1.2);
          }
        }
      }
    coast(true);
  } else if (id === 'citta') {
    // quartiere e centro storico: palazzi negli isolati, lampioni agli incroci, fontane nelle piazze
    const n = Math.ceil(R[4] / STREET) + 1;
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const cx = i * STREET, cz = j * STREET; // centro dell'isolato
        const d = zoneDist(cx, cz);
        const zone = d < R[1] ? 1 : d < R[2] ? 2 : d < R[3] ? 3 : d < R[4] ? 4 : 5;
        // lampione all'incrocio
        const ix = cx + STREET / 2 - 5, iz = cz + STREET / 2 - 5;
        const di = zoneDist(ix, iz);
        if (di > R[1] && di < R[5] - 50 && free(ix, iz, 1) && !wet(ix, iz)) put('lamp', ix, iz, Math.PI / 4, 1.15, 0, 0.3);
        if (zone !== 2 && zone !== 4) continue;
        if (zone === 4 && hash(i * 977 + j, 91) < 0.4) {
          if (free(cx, cz, 3)) put('fountain', cx, cz, 0, 1, 0, 2.6, 3);
          // palazzi attorno alla piazza
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + Math.PI / 4, px = cx + Math.cos(a) * 30 * 0.72, pz = cz + Math.sin(a) * 30 * 0.72;
            if (free(px, pz, 6) && !wet(px, pz)) put('palazzo', px, pz, 0, 0.55, Math.floor(hash(i * 11 + k, j) * 4), 5.2, 5.5);
          }
          continue;
        }
        if (d < R[1] + 20 || hash(i * 977 + j, 92) < 0.25) continue; // isolati a parco
        const big = hash(i * 977 + j, 93);
        const v = Math.floor(hash(i * 977 + j, 94) * 4);
        if (free(cx, cz, 16) && !wet(cx, cz)) {
          if (big < 0.5) put('palazzo', cx, cz, 0, 1, v, 0, 0);
          else for (let k = 0; k < 2; k++) put('palazzo', cx + (k ? 10 : -10), cz, 0, 0.6, (v + k) % 4, 0, 0);
          // collisione: quadrato dell'isolato come 4 cerchi
          const half = big < 0.5 ? 13 : 9;
          for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) solids.push({ x: cx + ox * half * 0.55, z: cz + oz * half * 0.55, r: half * 0.62 });
          block(cx, cz, big < 0.5 ? 13 : 15);
        }
      }
    // canale: lampioni sugli argini
    const rr = (R[2] + R[3]) / 2;
    for (let k = 0, m = 120; k < m; k++) {
      const a = (k / m) * Math.PI * 2, r = rr + Math.sin(a * 3 + 1) * 38 + Math.sin(a * 8 - 0.5) * 12 + (k % 2 ? 1 : -1) * (RIVER_W + 3);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (free(x, z, 1)) put('lamp', x, z, a, 1, 0, 0.3);
    }
    coast(false);
  } else if (id === 'neve') {
    // villaggio: baite e muretti di pietra; lampioni sulla strada
    const rr = (R[1] + R[2]) / 2;
    for (let k = 0, n = Math.floor((2 * Math.PI * rr) / 30); k < n; k++) {
      const a = (k / n) * Math.PI * 2, r = rr + 8 * Math.sin(a * 4) + 4;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (free(x, z, 1)) put('lamp', x, z, a, 1, 0, 0.3);
    }
    scatter(2, 30, 0.5, 410, (x, z, u) => {
      if (!free(x, z, 6)) return;
      if (u < 0.5) put('chalet', x, z, Math.floor(u * 40) * (Math.PI / 2), 0.9 + u * 0.3, Math.floor(u * 6) % 2, 4.6, 5.5);
      else if (u < 0.8) put('wall', x, z, u * 30, 1, 0, 0, 3);
      else put('pine', x, z, u * 9, 0.9 + u * 0.4, 0, 0.5);
    });
    scatter(3, 18, 0.5, 420, (x, z, u) => {
      if (!free(x, z, 2) || wet(x, z)) return;
      put(u < 0.7 ? 'pine' : 'rock', x, z, u * 9, 0.8 + u * 0.6, 1, u < 0.7 ? 0.5 : 1.2, u < 0.7 ? 0 : 1.5);
    });
    // le piste: file di pini e baite
    scatter(4, 22, 0.55, 430, (x, z, u) => {
      if (!free(x, z, 6)) return;
      if (u < 0.1) put('chalet', x, z, Math.floor(u * 40) * (Math.PI / 2), 1, 1, 4.6, 5.5);
      else for (let t = 0; t < 3; t++) put('pine', x + t * 5, z + (u - 0.5) * t * 4, u * 9 + t, 0.8 + hash(t, u * 1e6) * 0.6, 0, 0.5);
    });
    coast(false);
    // lastroni di ghiaccio nel mare
    for (let k = 0; k < 160; k++) {
      const a = hash(k, 440) * Math.PI * 2, r = 748 + hash(k, 441) * 150;
      put('floe', Math.cos(a) * r, Math.sin(a) * r, hash(k, 442) * 6.28, 1 + hash(k, 443) * 3, 0, 0, 0, -1.15);
    }
  } else {
    // villaggio di fango: case di terra, muri crollati, qualche lampione
    scatter(2, 26, 0.5, 510, (x, z, u) => {
      if (!free(x, z, 6)) return;
      if (u < 0.5) put('adobe', x, z, Math.floor(u * 40) * (Math.PI / 2), 0.9 + u * 0.4, Math.floor(u * 6) % 2, 4, 5);
      else if (u < 0.8) put('wall', x, z, u * 30, 1, 2, 0, 3);
      else put('lamp', x, z, u * 9, 1, 1, 0.3);
    });
    // oasi: palme attorno alle pozze, cactus fuori
    scatter(3, 11, 0.6, 520, (x, z, u) => {
      if (!free(x, z, 2) || wet(x, z)) return;
      const lk = lakeAt(x + 8, z, true) + lakeAt(x - 8, z, true) + lakeAt(x, z + 8, true) + lakeAt(x, z - 8, true);
      if (lk > 0.2) put('palm', x, z, u * 9, 0.9 + u * 0.5, 0, 0.4);
      else if (u < 0.25) put('cactus', x, z, u * 30, 0.8 + u * 1.2, 0, 0.45);
    });
    // dune: cactus e rocce
    scatter(4, 20, 0.55, 530, (x, z, u) => {
      if (!free(x, z, 2)) return;
      if (u < 0.65) put('cactus', x, z, u * 30, 0.8 + u * 0.8, Math.floor(u * 9) % 2, 0.45);
      else put('rock', x, z, u * 9, 1 + u * 2, 2, 1.2 + u, 2);
    });
    coast(true);
  }

  /** Costa: ombrelloni (o gru e moli in città), pontili. */
  function coast(beach: boolean) {
    // pontili: 3 nel mondo, dalla riva verso il mare
    for (let k = 0; k < (id === 'citta' ? 5 : 3); k++) {
      const a = (k / (id === 'citta' ? 5 : 3)) * Math.PI * 2 + hash(k, 600) * 0.8;
      let r = 660;
      while (r < 760 && heightAt(Math.cos(a) * r, Math.sin(a) * r) > -0.4) r += 2;
      const x = Math.cos(a) * (r - 6), z = Math.sin(a) * (r - 6);
      if (free(x, z, 4)) put('pier', x, z, yawOut(x, z), 1, id === 'citta' ? 1 : 0, 0, 0, 0.05);
      if (id === 'citta') {
        const cx = Math.cos(a + 0.03) * (r - 18), cz = Math.sin(a + 0.03) * (r - 18);
        if (free(cx, cz, 4)) put('crane', cx, cz, yawOut(cx, cz), 1, 0, 1.6, 3);
      }
    }
    if (!beach) {
      scatter(5, 26, 0.35, 610, (x, z, u) => {
        const h = heightAt(x, z);
        if (!free(x, z, 2) || h < -0.6) return;
        if (id === 'neve') put(u < 0.6 ? 'pine' : 'rock', x, z, u * 9, 0.8 + u, 1, u < 0.6 ? 0.5 : 1.3, u < 0.6 ? 0 : 1.5);
        else put('lamp', x, z, u * 9, 1, 0, 0.3);
      });
      return;
    }
    // ombrelloni a file sulla spiaggia, palme dietro (deserto)
    scatter(5, 9, 0.5, 620, (x, z, u) => {
      const dr = Math.hypot(x, z), h = heightAt(x, z);
      if (dr < 692 || h < -0.7 || !free(x, z, 1)) return;
      put('umbrella', x, z, u * 6.28, 1, Math.floor(u * 3), 0, 0);
    });
    scatter(5, 24, 0.5, 630, (x, z, u) => {
      const dr = Math.hypot(x, z);
      if (dr > 688 || !free(x, z, 2)) return;
      if (id === 'deserto') put('palm', x, z, u * 9, 0.9 + u * 0.5, 0, 0.4);
      else if (u < 0.4) put('lamp', x, z, u * 9, 1, 1, 0.3);
      else if (u < 0.55) put('tent', x, z, yawOut(x, z), 1, Math.floor(u * 9) % 2, 2.2, 2.5);
    });
  }

  // griglia delle collisioni (16 m)
  const grid = new Map<number, Solid[]>();
  for (const s of solids) {
    for (let i = Math.floor((s.x - s.r) / 16); i <= Math.floor((s.x + s.r) / 16); i++)
      for (let j = Math.floor((s.z - s.r) / 16); j <= Math.floor((s.z + s.r) / 16); j++) {
        const k = (i + 100) * 1000 + j + 100;
        let a = grid.get(k);
        if (!a) grid.set(k, (a = []));
        a.push(s);
      }
  }
  // celle d'acqua (fiume, lago, oasi): lì non rinascono erba e alberi
  const wetMask = new Uint8Array(N * N);
  for (let c = 0; c < N * N; c++) {
    const x = (c % N) * CELL - HALF + CELL / 2, z = Math.floor(c / N) * CELL - HALF + CELL / 2;
    if (zoneW(zoneDist(x, z), 3) <= 0) continue;
    if (surfaceAt(x, z, heightAt(x, z), _s)[0] > 0.42) wetMask[c] = 1;
  }
  placed = { props, solids, mask, grid, wet: wetMask };
  return placed;
}

/** Scenario di un luogo vero: gli edifici sono a parte (src/real/buildings.ts); qui lampioni lungo le strade e le
 * celle dove l'erba non rinasce (asfalto, piazze, binari, acqua). */
function realScenery(): Placed {
  const props: Prop[] = [];
  const cls = world.real!.cls;
  const wet = new Uint8Array(N * N);
  for (let c = 0; c < N * N; c++) {
    const k = cls[c];
    if (k === RC.water || k === RC.sea || k === RC.road || k === RC.square || k === RC.paved || k === RC.rail) wet[c] = 1;
  }
  // lampioni: celle di strada al bordo (accanto a una non-strada), radi
  for (let j = 1; j < N - 1; j++)
    for (let i = 1; i < N - 1; i++) {
      const c = j * N + i;
      if (cls[c] !== RC.road || hash(c, 701) > 0.045) continue;
      const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([u, v]) => { const k = cls[c + u + v * N]; return k !== RC.road && k !== RC.building && k !== RC.water && k !== RC.sea; });
      if (!side) continue;
      const x = i * CELL - HALF + CELL / 2 + side[0] * 1.6, z = j * CELL - HALF + CELL / 2 + side[1] * 1.6;
      if (Math.hypot(x, z) > 700 || keepOut(x, z, 2) || inBuilding(x, z)) continue;
      props.push({ k: 'lamp', x, z, yaw: Math.atan2(-side[0], -side[1]), s: 1, v: 0 });
    }
  return { props, solids: [], mask: world.mask!, grid: new Map(), wet };
}

/** Spinge fuori dallo scenario un cerchio di raggio r in (x,z): ritorna la posizione corretta. */
export function collide(x: number, z: number, r = 0.6): [number, number] {
  if (realBlocks) {
    // luogo vero: i muri veri degli edifici (sagoma OSM), poi il mare a celle
    if (wallGrid) {
      if (inBuilding(x, z)) {
        // finito dentro (spawn, spinta): esce dal muro più vicino
        const [px, pz] = nearestWall(x, z, 4), dx = px - x, dz = pz - z, d = Math.hypot(dx, dz) || 1;
        x = px + (dx / d) * (r + 0.05);
        z = pz + (dz / d) * (r + 0.05);
      }
      for (let it = 0; it < 2; it++) {
        const [px, pz, d] = nearestWall(x, z, 1);
        if (d >= r) break;
        const dx = x - px, dz = z - pz, l = Math.hypot(dx, dz);
        if (l < 1e-4) break;
        x = px + (dx / l) * r;
        z = pz + (dz / l) * r;
      }
    }
    const ci = Math.floor((x + HALF) / CELL), cj = Math.floor((z + HALF) / CELL);
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        if (!solidCell(i, j)) continue;
        const x0 = i * CELL - HALF, z0 = j * CELL - HALF;
        const px = Math.max(x0, Math.min(x0 + CELL, x)), pz = Math.max(z0, Math.min(z0 + CELL, z));
        const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d > 1e-4) {
          x = px + (dx / d) * r;
          z = pz + (dz / d) * r;
        } else {
          // dentro la cella: esce dal lato più vicino
          const l = x - x0, rr = x0 + CELL - x, t = z - z0, b = z0 + CELL - z, m = Math.min(l, rr, t, b);
          if (m === l) x = x0 - r;
          else if (m === rr) x = x0 + CELL + r;
          else if (m === t) z = z0 - r;
          else z = z0 + CELL + r;
        }
      }
    return [x, z];
  }
  const g = scenery().grid.get((Math.floor(x / 16) + 100) * 1000 + Math.floor(z / 16) + 100);
  if (!g) return [x, z];
  for (const s of g) {
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz), m = s.r + r;
    if (d < m && d > 1e-4) {
      x = s.x + (dx / d) * m;
      z = s.z + (dz / d) * m;
    }
  }
  return [x, z];
}
/** Cella occupata dallo scenario o sott'acqua (niente erba né alberi che rinascono lì). */
export const blockedCell = (c: number) => (world.mask ? world.mask[c] === 1 : false) || (placed ? placed.wet[c] === 1 : false);
export const blockedAt = (x: number, z: number) => blockedCell(cellOf(x, z));
