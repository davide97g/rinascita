// Altri mondi (il prestigio) e zone con un carattere: per ogni tema i nomi delle sei zone, i colori del terreno,
// la forma (cumuli, fiume, campi, dune, lago…), lo scenario (lampioni, casolari, palazzi, pini, cactus…) e i pesi
// dei rifiuti. Niente three qui: lo usano anche field, sim e game. Il 3D dello scenario è in src/scenery.ts.
// Mondo n: tema THEMES[n % 4], seme (salt) diverso per ogni n (0 = il mondo di sempre, salvataggi vecchi validi).
import { STATIONS, TRASH, ZONES } from './data';
import { CELL, HALF, N, cellOf, fbm, hash, heightAt, world, zoneDist } from './field';

export type ThemeId = 'campagna' | 'citta' | 'neve' | 'deserto';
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
const saltOf = (n: number) => (n === 0 ? 0 : (Math.imul(n, 0x9e3779b1) ^ 0x5bd1e995) | 0);

/** Stato del salvataggio che riparte in un mondo nuovo: si resetta l'economia, si tiene il resto (personaggi, album, trofei, livelli…). */
export const TRAVEL_RESET = ['kg', 'bin', 'binBonus', 'tool', 'tools', 'tracks', 'bots', 'perks', 'zoneSel', 'pos', 'field', 'surprise', 'pressed', 'explore'] as const; // surprise: i boss tornano nel mondo nuovo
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

/** Spinge fuori dallo scenario un cerchio di raggio r in (x,z): ritorna la posizione corretta. */
export function collide(x: number, z: number, r = 0.6): [number, number] {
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
