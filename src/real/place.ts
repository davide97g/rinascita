// Un luogo vero d'Italia pronto per il gioco: il "pacchetto" che il server prepara da OpenStreetMap (italy.pmtiles,
// schema OpenMapTiles) e dall'elevazione (Terrarium), e che il gioco legge al posto del mondo a tema.
// Coordinate locali in metri: x verso est, z verso sud, (0, 0) = il centro del luogo. Stesso quadrato del campo
// (WORLD = 1536 m, celle da 4 m): una classe di suolo per cella.

export const PLACE_V = 1;
export const P_WORLD = 1536, P_CELL = 4, P_N = P_WORLD / P_CELL; // 384
export const P_HSTEP = 16, P_HN = P_WORLD / P_HSTEP + 1; // griglia delle altezze: 97 × 97 nodi

/** Classi di suolo, una per cella (l'ordine di disegno nel baker decide chi copre chi). */
export const C = {
  ground: 0, // terra, prato incolto
  road: 1, // strada carrabile
  path: 2, // vialetto, ciclabile, sentiero
  square: 3, // piazza, area pedonale
  water: 4, // fiume, lago, canale
  sea: 5,
  building: 6,
  park: 7, // giardino, parco, prato curato
  wood: 8, // bosco
  farm: 9, // campi, frutteti, vigne
  sand: 10, // spiaggia
  rail: 11, // binari
  paved: 12, // piazzale, parcheggio, zona industriale
  town: 13, // cortili delle case
} as const;
export type Cls = (typeof C)[keyof typeof C];

export type PlaceZone = { name: string; blurb: string };
export type PlaceSpot = { name: string; x: number; z: number; zone: number; kind: string };
export type PlaceData = {
  v: number;
  id: string; // "45.5481,11.5466"
  name: string;
  lat: number;
  lon: number;
  alt: number; // metri sul mare al centro
  vk: number; // schiacciamento verticale (1 = vero)
  sea: boolean;
  /** Altezze di gioco in decimetri, P_HN × P_HN (riga = z). */
  h: number[];
  /** Classi delle celle, P_N × P_N, in base64 (RLE: coppie conta-1, classe). */
  cls: string;
  /** Edifici: [altezza in dm, n anelli, per anello: n punti, poi x,z in dm…]. Anelli in senso orario = esterni. */
  bld: number[][];
  zones: PlaceZone[];
  spots: PlaceSpot[];
};

export function rleEncode(a: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < a.length; ) {
    let n = 1;
    while (i + n < a.length && a[i + n] === a[i] && n < 256) n++;
    out.push(n - 1, a[i]);
    i += n;
  }
  return Uint8Array.from(out);
}
export function rleDecode(b: Uint8Array, len: number): Uint8Array {
  const a = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i + 1 < b.length && o < len; i += 2) {
    a.fill(b[i + 1], o, Math.min(len, o + b[i] + 1));
    o += b[i] + 1;
  }
  return a;
}
export const toB64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
export const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Id stabile di un luogo dalle coordinate (4 decimali ≈ 10 m). */
export const placeId = (lat: number, lon: number) => `${lat.toFixed(4)},${lon.toFixed(4)}`;
