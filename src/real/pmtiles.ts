// Lettore minimo di PMTiles v3 (un file di tile vettoriali, letto a pezzi): intestazione, directory compresse con
// varint, ricerca del tile z/x/y. Niente dipendenze: lo usano il baker dei luoghi (server e tools) e i test.
// Formato: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md

export type ReadAt = (offset: number, length: number) => Promise<Uint8Array>;
type Entry = { tileId: number; offset: number; length: number; runLength: number };
export type Header = {
  rootOff: number; rootLen: number; leafOff: number; leafLen: number; dataOff: number;
  internalComp: number; tileComp: number; minZoom: number; maxZoom: number;
};

const u64 = (v: DataView, o: number) => Number(v.getBigUint64(o, true));

async function gunzip(b: Uint8Array, comp: number): Promise<Uint8Array> {
  if (comp === 1 || comp === 0) return b; // 1 = nessuna compressione
  if (comp !== 2) throw new Error('compressione pmtiles non gestita: ' + comp);
  const g = (globalThis as { Bun?: { gunzipSync(b: Uint8Array): Uint8Array } }).Bun;
  if (g) return g.gunzipSync(b);
  const s = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

function readVarint(b: Uint8Array, p: { i: number }) {
  let v = 0, s = 1;
  for (;;) {
    const c = b[p.i++];
    v += (c & 0x7f) * s;
    if (c < 0x80) return v;
    s *= 128;
  }
}
function parseDir(b: Uint8Array): Entry[] {
  const p = { i: 0 };
  const n = readVarint(b, p);
  const out: Entry[] = new Array(n);
  let last = 0;
  for (let k = 0; k < n; k++) {
    last += readVarint(b, p);
    out[k] = { tileId: last, offset: 0, length: 0, runLength: 0 };
  }
  for (let k = 0; k < n; k++) out[k].runLength = readVarint(b, p);
  for (let k = 0; k < n; k++) out[k].length = readVarint(b, p);
  for (let k = 0; k < n; k++) {
    const v = readVarint(b, p);
    out[k].offset = v === 0 && k > 0 ? out[k - 1].offset + out[k - 1].length : v - 1;
  }
  return out;
}

/** Id di Hilbert del tile (z, x, y), come da specifica. */
export function tileId(z: number, x: number, y: number) {
  let acc = 0;
  for (let t = 0; t < z; t++) acc += 4 ** t;
  const n = 2 ** z;
  let d = 0;
  for (let s = n / 2; s > 0; s = Math.floor(s / 2)) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      [x, y] = [y, x];
    }
  }
  return acc + d;
}

function find(dir: Entry[], id: number): Entry | null {
  let lo = 0, hi = dir.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1, c = id - dir[m].tileId;
    if (c > 0) lo = m + 1;
    else if (c < 0) hi = m - 1;
    else return dir[m];
  }
  if (hi >= 0) {
    const e = dir[hi];
    if (e.runLength === 0) return e; // puntatore a una directory foglia
    if (id - e.tileId < e.runLength) return e;
  }
  return null;
}

export function openPmtiles(read: ReadAt) {
  let header: Header | null = null;
  let root: Entry[] | null = null;
  const leaves = new Map<number, Promise<Entry[]>>();
  async function init() {
    if (header) return;
    const b = await read(0, 16384);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (String.fromCharCode(...b.subarray(0, 7)) !== 'PMTiles' || b[7] !== 3) throw new Error('non è un PMTiles v3');
    header = {
      rootOff: u64(v, 8), rootLen: u64(v, 16), leafOff: u64(v, 40), leafLen: u64(v, 48), dataOff: u64(v, 56),
      internalComp: b[97], tileComp: b[98], minZoom: b[100], maxZoom: b[101],
    };
    root = parseDir(await gunzip(b.subarray(header.rootOff, header.rootOff + header.rootLen), header.internalComp));
  }
  /** Tile (già decompresso) o null se non c'è. */
  async function tile(z: number, x: number, y: number): Promise<Uint8Array | null> {
    await init();
    const h = header!, id = tileId(z, x, y);
    let dir = root!;
    for (let depth = 0; depth < 4; depth++) {
      const e = find(dir, id);
      if (!e) return null;
      if (e.runLength > 0) return gunzip(await read(h.dataOff + e.offset, e.length), h.tileComp);
      const off = h.leafOff + e.offset;
      let p = leaves.get(off);
      if (!p) {
        p = read(off, e.length).then((b) => gunzip(b, h.internalComp)).then(parseDir);
        leaves.set(off, p);
      }
      dir = await p;
    }
    return null;
  }
  return { tile, get header() { return header; }, init };
}

/** Sorgente da file locale (Bun). */
export function fileSource(path: string): ReadAt {
  const f = (globalThis as unknown as { Bun: { file(p: string): Blob } }).Bun.file(path);
  return async (o, n) => new Uint8Array(await f.slice(o, o + n).arrayBuffer());
}
