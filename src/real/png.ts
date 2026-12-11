// Decoder PNG minimo (8 bit, RGB o RGBA, non interlacciato): serve per i tile di elevazione Terrarium.
// Solo Bun (inflate di zlib); il browser non lo usa.

export function decodePng(b: Uint8Array): { w: number; h: number; ch: number; px: Uint8Array } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8, w = 0, h = 0, ch = 3;
  const idat: Uint8Array[] = [];
  while (p < b.length) {
    const len = v.getUint32(p), type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    const d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = v.getUint32(p + 8);
      h = v.getUint32(p + 12);
      if (d[8] !== 8 || d[12] !== 0) throw new Error('png non gestito');
      ch = d[9] === 6 ? 4 : d[9] === 2 ? 3 : d[9] === 0 ? 1 : 0;
      if (!ch) throw new Error('png: tipo colore ' + d[9]);
    } else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const all = new Uint8Array(idat.reduce((a, x) => a + x.length, 0));
  let o = 0;
  for (const x of idat) all.set(x, (o += x.length) - x.length);
  const raw = (globalThis as unknown as { Bun: { inflateSync(b: Uint8Array): Uint8Array } }).Bun.inflateSync(all.subarray(2, all.length - 4));
  const stride = w * ch, px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[dst + x - ch] : 0, up = y ? px[dst - stride + x] : 0, ul = y && x >= ch ? px[dst - stride + x - ch] : 0;
      let r = raw[src + x];
      if (f === 1) r += a;
      else if (f === 2) r += up;
      else if (f === 3) r += (a + up) >> 1;
      else if (f === 4) {
        const pp = a + up - ul, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - ul);
        r += pa <= pb && pa <= pc ? a : pb <= pc ? up : ul;
      }
      px[dst + x] = r & 255;
    }
  }
  return { w, h, ch, px };
}
