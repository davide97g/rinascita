// Il campo dei rifiuti: mondo quadrato di 1536 m, celle da 4 m, fino a 8 rifiuti per cella più i colossi
// (auto, furgoni, container) su un reticolo di 16 m. Tutto deriva da un hash: si salva solo un bit per rifiuto
// ("raccolto"), il resto si ricalcola. Nessuna dipendenza da three: lo usano anche sim e test.
import { STATIONS, STATION_R, TRASH, ZONES, type Tier } from './data';

export const WORLD = 1536;
export const HALF = WORLD / 2;
export const CELL = 4;
export const PILE_TRAVEL = 3;
export const N = WORLD / CELL; // 384 celle per lato
export const SLOTS = 8;
export const LAT = 4; // reticolo dei colossi: una cella ogni 4
export const NL = N / LAT; // 96
export const BIG_BASE = N * N * SLOTS; // id dei colossi = BIG_BASE + indice reticolo
// minuzie (forza 0: polvere, briciole, mozziconi…): uno strato a parte, solo in un riquadro attorno al rifugio.
// Gli id vengono dopo i colossi, così i salvataggi vecchi (bitset più corto) restano validi: le minuzie risultano da raccogliere.
export const MICRO_BASE = BIG_BASE + NL * NL;
export const MB = 48; // lato del riquadro delle minuzie in celle (192 m, centrato sul rifugio)
export const MSLOTS = 14; // minuzie per cella al massimo
const MB0 = N / 2 - MB / 2; // prima cella (i e j) del riquadro
export const ITEMS = MICRO_BASE + MB * MB * MSLOTS;
/** Il rifiuto è un colosso (reticolo)? */
export const isBig = (id: number) => id >= BIG_BASE && id < MICRO_BASE;
/** Indice della cella nel riquadro delle minuzie, -1 fuori. */
export function microCell(c: number) {
  const i = (c % N) - MB0, j = Math.floor(c / N) - MB0;
  return i < 0 || j < 0 || i >= MB || j >= MB ? -1 : j * MB + i;
}
/** Quante minuzie in un punto: tante nel cortile attorno al rifugio, poi sfumano dentro la discarica (0 oltre ~70 m). */
export function microDensity(d: number) {
  if (d < 7) return 0; // il rifugio
  if (d < 30) return 1;
  return Math.max(0, 1 - (d - 30) / 42);
}

/**
 * Mondo attivo (prestigio = altri mondi, vedi src/worlds.ts che lo imposta con applyWorld prima di new Field()).
 * salt 0 = il mondo di sempre (salvataggi vecchi validi). shape ritocca l'altezza per zona/tema, kindMul i pesi dei
 * rifiuti per tema, mask le celle occupate dallo scenario (case, muri, palazzi: lì niente rifiuti).
 */
export const world = {
  salt: 0,
  shape: null as null | ((x: number, z: number, h: number) => number),
  kindMul: null as null | Float32Array,
  mask: null as null | Uint8Array,
  /** Luogo vero d'Italia (src/real): altezze, acqua e densità dei rifiuti per cella al posto della geografia inventata. */
  real: null as null | RealGrid,
};
export type RealGrid = {
  cls: Uint8Array; // classe di suolo per cella (src/real/place.ts C)
  h: Float32Array; // altezze di gioco (m) sulla griglia da 16 m, 97 × 97
  wet: Float32Array; // acqua (fiumi, laghi) per cella, ammorbidita 0..1
  sea: Float32Array; // mare per cella, ammorbidito 0..1
  mul: Float32Array; // densità dei rifiuti per cella (strade e piazze più sporche, boschi meno)
};
const RH = 16, RHN = WORLD / RH + 1;
/** Valore bilineare di un campo per cella (centri delle celle). */
function cellField(a: Float32Array, x: number, z: number) {
  const fx = Math.min(N - 1.001, Math.max(0, (x + HALF) / CELL - 0.5)), fz = Math.min(N - 1.001, Math.max(0, (z + HALF) / CELL - 0.5));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
  return a[k] * (1 - u) * (1 - v) + a[k + 1] * u * (1 - v) + a[k + N] * (1 - u) * v + a[k + N + 1] * u * v;
}
/** Altezza di un luogo vero: il rilievo (Terrarium) con gli alvei scavati, il mare sotto il pelo dell'acqua e il bordo
 * del mondo che scende in mare come nelle isole a tema. */
function realHeight(x: number, z: number) {
  const R = world.real!;
  const fx = Math.min(RHN - 1.001, Math.max(0, (x + HALF) / RH)), fz = Math.min(RHN - 1.001, Math.max(0, (z + HALF) / RH));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * RHN + i;
  let h = R.h[k] * (1 - u) * (1 - v) + R.h[k + 1] * u * (1 - v) + R.h[k + RHN] * (1 - u) * v + R.h[k + RHN + 1] * u * v;
  h -= 1.7 * cellField(R.wet, x, z); // fiumi e laghi: il letto più basso delle rive
  const sea = cellField(R.sea, x, z);
  h = h * (1 - sea) + -3 * sea;
  const d = Math.hypot(x, z);
  if (d > 700) h += (-2.6 - h) * Math.min(1, ((d - 700) / 48) ** 1.5); // il bordo: una riva che scende in mare
  return Math.max(h, -4);
}

// ---------- hash & rumore ----------
export function hash(a: number, b = 0): number {
  let h = (Math.imul((a ^ world.salt) | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ 0x9e3779b9) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, z: number, seed: number) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi * 7919 + seed, zi), b = hash((xi + 1) * 7919 + seed, zi);
  const c = hash(xi * 7919 + seed, zi + 1), d = hash((xi + 1) * 7919 + seed, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, z: number, seed = 1, oct = 4) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x * f, z * f, seed + i * 101);
    amp *= 0.5;
    f *= 2.03;
  }
  return s / (1 - Math.pow(0.5, oct));
}

// ---------- geografia ----------
/** Distanza "zonale": il raggio deformato da rumore, così i confini non sono cerchi perfetti. */
export function zoneDist(x: number, z: number) {
  const d = Math.hypot(x, z);
  const a = Math.atan2(z, x);
  const wob = Math.sin(a * 3 + 1.3) * 0.045 + Math.sin(a * 7 - 0.4) * 0.025 + (fbm(x * 0.01, z * 0.01, 9, 2) - 0.5) * 0.12;
  return d * (1 + wob);
}
/** Zona di un punto, -1 fuori mappa (spiaggia e mare). */
export function zoneAt(x: number, z: number): number {
  const d = zoneDist(x, z);
  for (let i = 0; i < ZONES.length; i++) if (d < ZONES[i].r) return i;
  return -1;
}
/** Altezza del terreno: colline dolci, cumuli dove c'era la discarica, piatto vicino al rifugio. */
/** Altezza del terreno, con le piazzole delle isole ecologiche spianate (isola, officina e pila di balle sopra: niente
 * pezzi sospesi sul pendio). */
export function heightAt(x: number, z: number): number {
  const h = rawHeight(x, z);
  const pads = stationPads();
  let best = -1, bd = PAD_OUT;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (Math.abs(p.x - x) > PAD_OUT || Math.abs(p.z - z) > PAD_OUT) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  if (best < 0) return h;
  const k = Math.min(1, Math.max(0, (PAD_OUT - bd) / (PAD_OUT - PAD_IN)));
  return h + (pads[best].y - h) * k * k * (3 - 2 * k);
}
const PAD_IN = 13.5, PAD_OUT = 24; // piatto fino a 13,5 m dal centro (officina e balle comprese), raccordo fino a 24
const pads = { salt: NaN, shape: null as unknown, list: [] as { x: number; z: number; y: number }[] };
function stationPads() {
  if (pads.salt !== world.salt || pads.shape !== world.shape) {
    pads.salt = world.salt;
    pads.shape = world.shape;
    pads.list = STATIONS.map((st) => ({ x: st.x, z: st.z, y: rawHeight(st.x, st.z) }));
  }
  return pads.list;
}
function rawHeight(x: number, z: number): number {
  const d = Math.hypot(x, z);
  if (world.real) return realHeight(x, z) + siteBump(x, z) * 0.5 * Math.min(1, Math.max(0, (d - 14) / 16));
  const flat = Math.min(1, Math.max(0, (d - 18) / 50));
  const hills = (fbm(x * 0.004, z * 0.004, 3, 4) - 0.5) * 34;
  // più lontano dal rifugio, montagnole di scarti più alte
  const mounds = Math.pow(fbm(x * 0.022, z * 0.022, 5, 3), 2.2) * 9 * (1 + 0.7 * Math.min(1, Math.max(0, (d - 45) / 160)));
  const coast = d > 700 ? -Math.pow((d - 700) / 60, 2) * 4 : 0;
  const h = Math.max(0.4, (hills + mounds) * flat + 0.4) + siteBump(x, z) * Math.min(1, Math.max(0, (d - 14) / 16)) + coast; // vicino al rifugio niente montagnole
  return world.shape ? world.shape(x, z, h) : h;
}
// ---------- cumuli: punti fissi per zona dove la roba è ammucchiata, su una montagnola di terra ----------
export type PileSite = { x: number; z: number; r: number; h: number; zone: number; seed: number };
const sites = { salt: NaN, list: [] as PileSite[], grid: new Map<number, PileSite[]>() };
const SITE_G = 64;
export function pileSites() {
  if (sites.salt === world.salt) return sites.list;
  sites.salt = world.salt;
  sites.list = [];
  sites.grid.clear();
  for (let zone = 0; zone < ZONES.length; zone++) {
    const count = 8 + zone * 7;
    const inner = zone === 0 ? 13 : ZONES[zone - 1].r;
    const outer = ZONES[zone].r;
    for (let i = 0; i < count; i++) {
      const seed = zone * 100 + i;
      const angle = (i + hash(seed, 81) * 0.65) * Math.PI * 2 / count;
      const distance = inner + (outer - inner) * (0.2 + 0.6 * hash(seed, 82));
      const x = Math.cos(angle) * distance, z = Math.sin(angle) * distance;
      if (STATIONS.some((st) => Math.hypot(st.x - x, st.z - z) < STATION_R + 16)) continue;
      if (world.real && world.mask?.[cellOf(x, z)]) continue; // luogo vero: niente cumuli sopra case e fiumi
      const r = zone === 0 ? 7 : 11 + hash(seed, 83) * 9;
      const h = zone === 0 ? 0.6 : 2 + hash(seed, 84) * 3;
      const site = { x, z, r, h, zone, seed };
      sites.list.push(site);
      for (let gx = Math.floor((x - r - 8) / SITE_G); gx <= Math.floor((x + r + 8) / SITE_G); gx++)
        for (let gz = Math.floor((z - r - 8) / SITE_G); gz <= Math.floor((z + r + 8) / SITE_G); gz++) {
          const k = gx * 1000 + gz;
          let b = sites.grid.get(k);
          if (!b) sites.grid.set(k, (b = []));
          b.push(site);
        }
    }
  }
  return sites.list;
}
/** Montagnola sotto un cumulo: dolce, larga il cumulo più 8 m. */
function siteBump(x: number, z: number) {
  pileSites();
  const b = sites.grid.get(Math.floor(x / SITE_G) * 1000 + Math.floor(z / SITE_G));
  if (!b) return 0;
  let h = 0;
  for (const s of b) {
    const k = 1 - Math.hypot(x - s.x, z - s.z) / (s.r + 8);
    if (k > 0) h = Math.max(h, s.h * k * k * (3 - 2 * k));
  }
  return h;
}
const inSite = (x: number, z: number) => {
  pileSites();
  const b = sites.grid.get(Math.floor(x / SITE_G) * 1000 + Math.floor(z / SITE_G));
  return !!b && b.some((s) => Math.hypot(x - s.x, z - s.z) < s.r);
};

/** Quanta roba c'è in un punto: cumuli (alto) e radure (basso). */
export function pileAt(x: number, z: number) {
  return Math.min(1.35, Math.max(0.3, fbm(x * 0.03, z * 0.03, 11, 3) * 1.6 + 0.05));
}

// ---------- celle e rifiuti ----------
export const cellOf = (x: number, z: number) => {
  const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
  return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
};
export const cellX = (c: number) => (c % N) * CELL - HALF;
export const cellZ = (c: number) => Math.floor(c / N) * CELL - HALF;

const SMALL = TRASH.map((t, i) => ({ t, i })).filter((k) => k.t.tier >= 1 && k.t.tier <= 4);
// Le forme aperte restano appoggiate a terra: non fanno da superfici piene per altri pezzi.
const OPEN_TRASH = new Set(['sedia', 'bici', 'carrello', 'monopattino', 'ventilatore', 'vespina', 'cono']);
const MICRO = TRASH.map((t, i) => ({ t, i })).filter((k) => k.t.tier === 0);
const BIG = TRASH.map((t, i) => ({ t, i })).filter((k) => k.t.tier >= 5);
function pickKind(list: { t: (typeof TRASH)[number]; i: number }[], zone: number, r: number) {
  let tot = 0;
  const mul = world.kindMul; // pesi per tema (worlds.ts), 1 nel mondo di sempre
  for (const k of list) tot += k.t.w[zone] * (mul ? mul[k.i] : 1);
  if (tot <= 0) return -1;
  let x = r * tot;
  for (const k of list) {
    x -= k.t.w[zone] * (mul ? mul[k.i] : 1);
    if (x <= 0) return k.i;
  }
  return list[list.length - 1].i;
}

export type Item = { id: number; kind: number; x: number; z: number; yaw: number; tilt: number; cell: number; zone: number };

/** Il mondo generato: zone e conteggi per cella, colossi, totali. Calcolato una volta (~0,1 s). */
export class Field {
  readonly cellZone = new Int8Array(N * N);
  readonly cellCount = new Uint8Array(N * N); // slot usati (0..8)
  readonly microCount = new Uint8Array(MB * MB); // minuzie per cella del riquadro (0..MSLOTS)
  readonly big = new Int16Array(NL * NL).fill(-1); // tipo del colosso per punto del reticolo
  readonly bigPos = new Float32Array(NL * NL * 2);
  readonly cellN0 = new Uint16Array(N * N); // rifiuti iniziali per cella (colossi compresi)
  readonly cellN = new Uint16Array(N * N); // rifiuti rimasti per cella
  readonly zoneKg0 = new Float64Array(ZONES.length);
  readonly zoneKg = new Float64Array(ZONES.length); // kg raccolti per zona
  readonly zoneN0 = new Uint32Array(ZONES.length);
  readonly zoneTierKg0: Float64Array[] = ZONES.map(() => new Float64Array(7));
  readonly zoneTierKg: Float64Array[] = ZONES.map(() => new Float64Array(7)); // kg raccolti per zona e forza
  readonly removed = new Uint8Array(Math.ceil(ITEMS / 8));
  total0 = 0;
  readonly piles = new Map<number, number[]>();
  readonly pileMembership = new Map<number, number>();
  private readonly pileCells = new Set<number>();
  readonly pilePositions = new Map<number, { x: number; z: number }>();

  constructor() {
    for (let c = 0; c < N * N; c++) {
      const x = cellX(c) + CELL / 2, z = cellZ(c) + CELL / 2;
      const zone = zoneAt(x, z);
      this.cellZone[c] = zone;
      if (zone < 0) continue;
      const d = Math.hypot(x, z);
      if (d < 8) continue; // il rifugio
      if (world.mask?.[c]) continue; // sotto lo scenario (worlds.ts)
      let n = Math.round(SLOTS * ZONES[zone].density * pileAt(x, z) * (0.75 + hash(c, 77) * 0.5) * (world.real ? world.real.mul[c] : 1));
      if (d > 15 && inSite(x, z)) n = Math.max(n, SLOTS - (hash(c, 78) < 0.25 ? 1 : 0)); // nei cumuli le celle sono piene
      this.cellCount[c] = Math.min(SLOTS, Math.max(d < 11 ? 0 : 2, n));
    }
    // isole ecologiche: piazzola sgombra attorno
    for (const st of STATIONS) {
      const r = STATION_R + 3;
      for (let i = Math.floor((st.x - r + HALF) / CELL); i <= Math.floor((st.x + r + HALF) / CELL); i++)
        for (let j = Math.floor((st.z - r + HALF) / CELL); j <= Math.floor((st.z + r + HALF) / CELL); j++) if (i >= 0 && j >= 0 && i < N && j < N) this.cellCount[j * N + i] = 0;
    }
    // colossi sul reticolo: svuotano le celle che coprono
    for (let l = 0; l < NL * NL; l++) {
      const li = l % NL, lj = Math.floor(l / NL);
      const x = (li * LAT + 2) * CELL - HALF + (hash(l, 5) - 0.5) * 8, z = (lj * LAT + 2) * CELL - HALF + (hash(l, 6) - 0.5) * 8;
      const cz = cellOf(x, z);
      const zone = cz < 0 ? -1 : this.cellZone[cz];
      if (zone < 3 || hash(l, 4) > 0.22 + zone * 0.06) continue;
      if (STATIONS.some((st) => Math.hypot(st.x - x, st.z - z) < STATION_R + 9)) continue;
      if (world.mask && [-1, 0, 1].some((u) => [-1, 0, 1].some((v) => world.mask![cellOf(x + u * 4, z + v * 4)]))) continue; // scenario
      const k = pickKind(BIG, zone, hash(l, 8));
      if (k < 0) continue;
      this.big[l] = k;
      this.bigPos[l * 2] = x;
      this.bigPos[l * 2 + 1] = z;
      const r = TRASH[k].size + 1;
      for (let i = Math.floor((x - r + HALF) / CELL); i <= Math.floor((x + r + HALF) / CELL); i++)
        for (let j = Math.floor((z - r + HALF) / CELL); j <= Math.floor((z + r + HALF) / CELL); j++) if (i >= 0 && j >= 0 && i < N && j < N) this.cellCount[j * N + i] = 0;
    }
    // minuzie: dense nel cortile, rade nella discarica, mai sulle piazzole delle isole
    for (let m = 0; m < MB * MB; m++) {
      const c = (MB0 + Math.floor(m / MB)) * N + MB0 + (m % MB);
      const zone = this.cellZone[c];
      if (zone < 0 || zone > 1) continue;
      if (world.mask?.[c]) continue; // sotto lo scenario (worlds.ts)
      const x = cellX(c) + CELL / 2, z = cellZ(c) + CELL / 2;
      if (STATIONS.some((st) => Math.hypot(st.x - x, st.z - z) < STATION_R + 2)) continue;
      const n = Math.round(MSLOTS * microDensity(Math.hypot(x, z)) * (0.45 + hash(c, 78) * 0.5));
      this.microCount[m] = Math.min(MSLOTS, n);
    }
    const it = {} as Item;
    for (let m = 0; m < MB * MB; m++) for (let s = 0; s < this.microCount[m]; s++) this.account(this.item(MICRO_BASE + m * MSLOTS + s, it), 1);
    for (let c = 0; c < N * N; c++) {
      for (let s = 0; s < this.cellCount[c]; s++) {
        this.item(c * SLOTS + s, it);
        this.account(it, 1);
      }
    }
    for (let l = 0; l < NL * NL; l++) if (this.big[l] >= 0) this.account(this.item(BIG_BASE + l, it), 1);
    this.cellN.set(this.cellN0);
    this.buildPiles();
  }

  /** Riunisce gli oggetti già presenti in cumuli larghi, con i loro ID originali. */
  private buildPiles() {
    const it = {} as Item;
    for (const site of pileSites()) {
      {
        const { zone, x, z, r: radius } = site;
        for (let dz = -radius; dz <= radius; dz += CELL * 2) {
          for (let dx = -radius; dx <= radius; dx += CELL * 2) {
            if (Math.hypot(dx, dz) > radius + CELL) continue;
            const candidate = cellOf(x + dx, z + dz);
            if (candidate < 0) continue;
            const c = candidate - candidate % 2 - (Math.floor(candidate / N) % 2) * N;
            if (this.piles.has(c)) continue;
            const cx = cellX(c) + CELL, cz = cellZ(c) + CELL;
            if (zoneAt(cx, cz) !== zone || Math.hypot(cx, cz) < 15 ||
                STATIONS.some((st) => Math.hypot(st.x - cx, st.z - cz) < STATION_R + 6)) continue;
            const ids: number[] = [];
            for (const cell of [c, c + 1, c + N, c + N + 1]) {
              if (this.cellZone[cell] !== zone) continue;
              for (let slot = 0; slot < this.cellCount[cell]; slot++) {
                const id = cell * SLOTS + slot;
                if (!OPEN_TRASH.has(TRASH[this.item(id, it).kind].id)) ids.push(id);
              }
            }
            if (ids.length < 14) continue;
            const sizes = new Map(ids.map((id) => [id, TRASH[this.item(id, it).kind].size]));
            ids.sort((a, b) => sizes.get(b)! - sizes.get(a)!);
            ids.length = Math.min(ids.length, 32);
            this.piles.set(c, ids);
            for (const id of ids) {
              this.pileMembership.set(id, c);
              this.pileCells.add(Math.floor(id / SLOTS));
            }
          }
        }
      }
    }
  }

  private account(it: Item, _: number) {
    const t = TRASH[it.kind];
    this.cellN0[it.cell]++;
    this.zoneKg0[it.zone] += t.kg;
    this.zoneN0[it.zone]++;
    this.zoneTierKg0[it.zone][t.tier] += t.kg;
    this.total0 += t.kg;
  }

  /** Esiste questo id? (slot dentro il conteggio della cella o colosso presente) */
  exists(id: number) {
    if (id >= MICRO_BASE) return (id - MICRO_BASE) % MSLOTS < this.microCount[Math.floor((id - MICRO_BASE) / MSLOTS)];
    if (id >= BIG_BASE) return this.big[id - BIG_BASE] >= 0;
    return id % SLOTS < this.cellCount[Math.floor(id / SLOTS)];
  }

  /** Dati di un rifiuto, ricalcolati dall'hash. */
  item(id: number, out: Item = {} as Item): Item {
    out.id = id;
    if (id >= MICRO_BASE) {
      // minuzia: cella dal riquadro, tipo dai pesi di zona delle minuzie
      const m = Math.floor((id - MICRO_BASE) / MSLOTS);
      const c = (MB0 + Math.floor(m / MB)) * N + MB0 + (m % MB);
      out.cell = c;
      out.zone = this.cellZone[c];
      out.x = cellX(c) + hash(id, 1) * CELL;
      out.z = cellZ(c) + hash(id, 2) * CELL;
      out.yaw = hash(id, 3) * Math.PI * 2;
      out.tilt = (hash(id, 12) - 0.5) * 0.3;
      out.kind = pickKind(MICRO, Math.max(0, out.zone), hash(id, 13));
      return out;
    }
    if (id >= BIG_BASE) {
      const l = id - BIG_BASE;
      out.kind = this.big[l];
      out.x = this.bigPos[l * 2];
      out.z = this.bigPos[l * 2 + 1];
      out.cell = cellOf(out.x, out.z);
      out.zone = this.cellZone[out.cell];
      out.yaw = hash(l, 9) * Math.PI * 2;
      out.tilt = (hash(l, 10) - 0.5) * 0.15;
      return out;
    }
    const c = Math.floor(id / SLOTS);
    const zone = this.cellZone[c];
    out.cell = c;
    out.zone = zone;
    out.x = cellX(c) + hash(id, 1) * CELL;
    out.z = cellZ(c) + hash(id, 2) * CELL;
    out.yaw = hash(id, 3) * Math.PI * 2;
    out.tilt = (hash(id, 12) - 0.5) * 0.5;
    const moved = this.pilePositions.get(id);
    if (moved) {
      out.x = moved.x;
      out.z = moved.z;
    }
    // nei cumuli più roba piccola, nelle radure qualche ingombrante isolato
    out.kind = pickKind(SMALL, zone, hash(id, 13));
    return out;
  }

  isRemoved(id: number) {
    return (this.removed[id >> 3] & (1 << (id & 7))) !== 0;
  }
  /** Segna raccolto. Ritorna false se lo era già. */
  remove(id: number, it?: Item): boolean {
    if (this.isRemoved(id)) return false;
    this.removed[id >> 3] |= 1 << (id & 7);
    const i = it || this.item(id);
    this.cellN[i.cell]--;
    this.zoneKg[i.zone] += TRASH[i.kind].kg;
    this.zoneTierKg[i.zone][TRASH[i.kind].tier] += TRASH[i.kind].kg;
    this.dirty.add(i.cell);
    return true;
  }
  /** Tutti gli id di una cella (slot normali + minuzie), raccolti compresi; i colossi no. */
  cellIds(c: number, fn: (id: number) => void) {
    for (let s = 0; s < this.cellCount[c]; s++) fn(c * SLOTS + s);
    const m = microCell(c);
    if (m >= 0) for (let s = 0; s < this.microCount[m]; s++) fn(MICRO_BASE + m * MSLOTS + s);
  }
  /** Celle cambiate dall'ultimo giro (per aggiornare terreno e natura). */
  readonly dirty = new Set<number>();

  /** Frazione pulita di una zona (a peso). */
  zonePct(z: number) {
    return this.zoneKg0[z] > 0 ? Math.min(1, this.zoneKg[z] / this.zoneKg0[z]) : 1;
  }
  cleanedKg() {
    let s = 0;
    for (const k of this.zoneKg) s += k;
    return s;
  }
  /** Cella pulita (0 rimasti = 1). */
  cellClean(c: number) {
    const n0 = this.cellN0[c];
    return n0 ? 1 - this.cellN[c] / n0 : 1;
  }

  /** Visita i rifiuti presenti nelle celle attorno a (x,z) entro r. */
  near(x: number, z: number, r: number, fn: (it: Item) => void) {
    const i0 = Math.max(0, Math.floor((x - r + HALF) / CELL)), i1 = Math.min(N - 1, Math.floor((x + r + HALF) / CELL));
    const j0 = Math.max(0, Math.floor((z - r + HALF) / CELL)), j1 = Math.min(N - 1, Math.floor((z + r + HALF) / CELL));
    const it = {} as Item;
    // Un pezzo che rotola può restare associato alla cella originaria nel salvataggio.
    const extra = this.pilePositions.size ? Math.ceil((PILE_TRAVEL + CELL + 0.5) / CELL) : 0;
    for (let j = Math.max(0, j0 - extra); j <= Math.min(N - 1, j1 + extra); j++)
      for (let i = Math.max(0, i0 - extra); i <= Math.min(N - 1, i1 + extra); i++) {
        const c = j * N + i, n = this.cellCount[c];
        const halo = i < i0 || i > i1 || j < j0 || j > j1;
        if (halo && !this.pileCells.has(c)) continue;
        for (let s = 0; s < n; s++) {
          const id = c * SLOTS + s;
          if (this.isRemoved(id)) continue;
          const moved = this.pilePositions.get(id);
          if (moved ? Math.max(Math.abs(moved.x - x), Math.abs(moved.z - z)) > r + 1 : halo) continue;
          fn(this.item(id, it));
        }
        if (halo) continue;
        const m = microCell(c), mn = m < 0 ? 0 : this.microCount[m];
        for (let s = 0; s < mn; s++) {
          const id = MICRO_BASE + m * MSLOTS + s;
          if (this.isRemoved(id)) continue;
          fn(this.item(id, it));
        }
      }
    // colossi: reticolo attorno (raggio + ingombro massimo)
    const R = r + 8;
    const l0 = Math.max(0, Math.floor((x - R + HALF) / (CELL * LAT))), l1 = Math.min(NL - 1, Math.floor((x + R + HALF) / (CELL * LAT)));
    const m0 = Math.max(0, Math.floor((z - R + HALF) / (CELL * LAT))), m1 = Math.min(NL - 1, Math.floor((z + R + HALF) / (CELL * LAT)));
    for (let m = m0; m <= m1; m++)
      for (let l = l0; l <= l1; l++) {
        const li = m * NL + l;
        if (this.big[li] < 0 || this.isRemoved(BIG_BASE + li)) continue;
        fn(this.item(BIG_BASE + li, it));
      }
  }

  // ---------- pulizia "astratta" (robot lontani, gioco chiuso) ----------
  private orders: (Uint32Array | null)[] = ZONES.map(() => null);
  private cursor = new Uint32Array(ZONES.length);
  /** Ordine in cui i robot puliscono una zona: macchie che si allargano (rumore a bassa frequenza). */
  order(z: number): Uint32Array {
    let o = this.orders[z];
    if (o) return o;
    const ids: number[] = [], keys: number[] = [];
    const it = {} as Item;
    const push = (id: number) => {
      this.item(id, it);
      ids.push(id);
      keys.push(fbm(it.x * 0.012, it.z * 0.012, 21 + z, 3) + hash(id, 31) * 0.06 + (Math.hypot(it.x, it.z) / ZONES[z].r) * 0.25);
    };
    for (let c = 0; c < N * N; c++) {
      if (this.cellZone[c] !== z) continue;
      this.cellIds(c, push);
    }
    for (let l = 0; l < NL * NL; l++) if (this.big[l] >= 0 && this.cellZone[cellOf(this.bigPos[l * 2], this.bigPos[l * 2 + 1])] === z) push(BIG_BASE + l);
    const idx = ids.map((_, i) => i).sort((a, b) => keys[a] - keys[b]);
    o = new Uint32Array(idx.map((i) => ids[i]));
    this.orders[z] = o;
    return o;
  }
  /**
   * Toglie fino a `kg` dalla zona, nell'ordine dei robot, saltando ciò che supera `tier`.
   * Ritorna i kg davvero tolti e chiama onItem per ogni rifiuto (effetti visivi).
   */
  sweep(z: number, kg: number, tier: Tier, onItem?: (it: Item) => void): number {
    const o = this.order(z);
    let got = 0;
    const it = {} as Item;
    let k = this.cursor[z];
    let firstSkipped = -1;
    while (k < o.length && got < kg) {
      const id = o[k];
      if (!this.isRemoved(id)) {
        this.item(id, it);
        const t = TRASH[it.kind];
        if (t.tier > tier) {
          if (firstSkipped < 0) firstSkipped = k;
        } else {
          this.remove(id, it);
          got += t.kg;
          onItem?.(it);
        }
      }
      k++;
    }
    // il cursore avanza solo oltre ciò che è davvero finito: gli oggetti troppo pesanti restano per dopo
    this.cursor[z] = firstSkipped >= 0 ? firstSkipped : k;
    return got;
  }
  /** kg ancora aspirabili in una zona con questa forza. */
  zoneLeft(z: number, tier: Tier) {
    let s = 0;
    for (let t = 0; t <= tier; t++) s += this.zoneTierKg0[z][t] - this.zoneTierKg[z][t];
    return Math.max(0, s);
  }

  // ---------- salvataggio del bitset (run-length, poi base64) ----------
  encode(): string {
    const b = this.removed, out: number[] = [];
    let i = 0;
    while (i < b.length) {
      const v = b[i];
      let n = 1;
      while (i + n < b.length && b[i + n] === v && n < 0xffff) n++;
      if (n >= 3 || v === 0 || v === 255) {
        out.push(v === 0 ? 0 : v === 255 ? 1 : 2, n & 0xff, n >> 8);
        if (v !== 0 && v !== 255) out.push(v);
        i += n;
      } else {
        // letterale
        let m = 0;
        while (i + m < b.length && m < 255) {
          const w = b[i + m];
          if (w === 0 || w === 255 || (i + m + 2 < b.length && b[i + m + 1] === w && b[i + m + 2] === w)) break;
          m++;
        }
        m = Math.max(1, m);
        out.push(3, m);
        for (let k = 0; k < m; k++) out.push(b[i + k]);
        i += m;
      }
    }
    let s = '';
    const u8 = new Uint8Array(out);
    for (let k = 0; k < u8.length; k += 0x8000) s += String.fromCharCode(...u8.subarray(k, k + 0x8000));
    return btoa(s);
  }
  decode(str: string) {
    const raw = atob(str), b = this.removed;
    b.fill(0);
    let i = 0, p = 0;
    const at = (k: number) => raw.charCodeAt(k);
    while (p < raw.length && i < b.length) {
      const op = at(p);
      if (op <= 2) {
        const n = at(p + 1) | (at(p + 2) << 8);
        const v = op === 0 ? 0 : op === 1 ? 255 : at(p + 3);
        b.fill(v, i, Math.min(b.length, i + n));
        i += n;
        p += op === 2 ? 4 : 3;
      } else {
        const m = at(p + 1);
        for (let k = 0; k < m; k++) b[i + k] = at(p + 2 + k);
        i += m;
        p += 2 + m;
      }
    }
    this.recount();
  }
  /** Ricalcola rimasti per cella e kg per zona dal bitset (dopo un caricamento). */
  recount() {
    this.cellN.set(this.cellN0);
    this.zoneKg.fill(0);
    for (const a of this.zoneTierKg) a.fill(0);
    const it = {} as Item;
    const take = (id: number) => {
      if (!this.isRemoved(id)) return;
      this.item(id, it);
      this.cellN[it.cell]--;
      this.zoneKg[it.zone] += TRASH[it.kind].kg;
      this.zoneTierKg[it.zone][TRASH[it.kind].tier] += TRASH[it.kind].kg;
    };
    for (let c = 0; c < N * N; c++) this.cellIds(c, take);
    for (let l = 0; l < NL * NL; l++) if (this.big[l] >= 0) take(BIG_BASE + l);
    // bit spuri (slot oltre il conteggio) non contano: li azzero
    this.cursor.fill(0);
  }
}
