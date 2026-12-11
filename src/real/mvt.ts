// Decoder minimo di Mapbox Vector Tile (protobuf): layer, feature con proprietà e geometrie in coordinate del tile
// (0..extent). Solo quello che serve al baker dei luoghi. Spec: https://github.com/mapbox/vector-tile-spec

export type Geom = 1 | 2 | 3; // punto, linea, poligono
export type Feature = { type: Geom; props: Record<string, string | number | boolean>; rings: number[][] }; // anelli: [x0,y0,x1,y1…]
export type Layer = { name: string; extent: number; features: Feature[] };

class Pbf {
  i = 0;
  constructor(readonly b: Uint8Array, readonly end = b.length) {}
  varint(): number {
    let v = 0, s = 1;
    for (;;) {
      const c = this.b[this.i++];
      v += (c & 0x7f) * s;
      if (c < 0x80) return v;
      s *= 128;
    }
  }
  svarint() {
    const v = this.varint();
    return v % 2 === 1 ? -(v + 1) / 2 : v / 2;
  }
  bytes() {
    const n = this.varint(), s = this.b.subarray(this.i, this.i + n);
    this.i += n;
    return s;
  }
  skip(wire: number) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.i += 8;
    else if (wire === 2) this.i += this.varint();
    else if (wire === 5) this.i += 4;
    else throw new Error('wire type ' + wire);
  }
}
const td = new TextDecoder();

function value(b: Uint8Array): string | number | boolean {
  const p = new Pbf(b);
  let v: string | number | boolean = '';
  while (p.i < b.length) {
    const k = p.varint(), f = k >> 3, w = k & 7;
    if (f === 1) v = td.decode(p.bytes());
    else if (f === 2) {
      v = new DataView(b.buffer, b.byteOffset + p.i, 4).getFloat32(0, true);
      p.i += 4;
    } else if (f === 3) {
      v = new DataView(b.buffer, b.byteOffset + p.i, 8).getFloat64(0, true);
      p.i += 8;
    } else if (f === 4 || f === 5) v = p.varint();
    else if (f === 6) v = p.svarint();
    else if (f === 7) v = p.varint() !== 0;
    else p.skip(w);
  }
  return v;
}

function geometry(cmds: number[], type: Geom): number[][] {
  const rings: number[][] = [];
  let x = 0, y = 0, cur: number[] | null = null;
  for (let i = 0; i < cmds.length; ) {
    const c = cmds[i++], id = c & 7, n = c >> 3;
    if (id === 1 || id === 2) {
      for (let k = 0; k < n; k++) {
        const dx = cmds[i++], dy = cmds[i++];
        x += dx % 2 === 1 ? -(dx + 1) / 2 : dx / 2;
        y += dy % 2 === 1 ? -(dy + 1) / 2 : dy / 2;
        if (id === 1 && (type !== 1 || !cur)) {
          cur = [];
          rings.push(cur);
        }
        cur!.push(x, y);
      }
    } else if (id === 7 && cur) cur.push(cur[0], cur[1]); // chiude l'anello
  }
  return rings;
}

/** Decodifica un tile; `want` limita i layer (gli altri si saltano senza leggerli). */
export function decodeTile(b: Uint8Array, want?: Set<string>): Layer[] {
  const p = new Pbf(b);
  const out: Layer[] = [];
  while (p.i < b.length) {
    const k = p.varint();
    if (k >> 3 !== 3 || (k & 7) !== 2) {
      p.skip(k & 7);
      continue;
    }
    const lb = p.bytes();
    const lp = new Pbf(lb);
    let name = '', extent = 4096;
    const keys: string[] = [], vals: (string | number | boolean)[] = [], feats: Uint8Array[] = [];
    while (lp.i < lb.length) {
      const t = lp.varint(), f = t >> 3;
      if (f === 1) name = td.decode(lp.bytes());
      else if (f === 2) feats.push(lp.bytes());
      else if (f === 3) keys.push(td.decode(lp.bytes()));
      else if (f === 4) vals.push(value(lp.bytes()));
      else if (f === 5) extent = lp.varint();
      else lp.skip(t & 7);
      if (f === 1 && want && !want.has(name)) break;
    }
    if (want && !want.has(name)) continue;
    const features: Feature[] = [];
    for (const fb of feats) {
      const fp = new Pbf(fb);
      let type: Geom = 1;
      const props: Feature['props'] = {};
      let cmds: number[] = [];
      while (fp.i < fb.length) {
        const t = fp.varint(), f = t >> 3;
        if (f === 2) {
          const len = fp.varint(), e = fp.i + len;
          while (fp.i < e) {
            const kk = fp.varint(), vv = fp.varint();
            props[keys[kk]] = vals[vv];
          }
        } else if (f === 3) type = fp.varint() as Geom;
        else if (f === 4) {
          const len = fp.varint(), e = fp.i + len;
          cmds = [];
          while (fp.i < e) cmds.push(fp.varint());
        } else fp.skip(t & 7);
      }
      features.push({ type, props, rings: geometry(cmds, type) });
    }
    out.push({ name, extent, features });
  }
  return out;
}
