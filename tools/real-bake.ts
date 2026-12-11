// Prova del baker dei luoghi veri: bun tools/real-bake.ts 45.5481 11.5466 [nome]
// Scrive tools/out/luogo-<id>.json.gz e un'immagine delle classi (tools/out/luogo-<id>.png).
// italy.pmtiles: PMTILES=… oppure ../italy.pmtiles (copiato dal mini PC: ~/atlante/tiles/italy.pmtiles).
import { mkdirSync } from 'node:fs';
import { bakePlace, fetchTerrarium } from '../src/real/bake';
import { fileSource } from '../src/real/pmtiles';
import { C, P_HN, P_N, fromB64, rleDecode } from '../src/real/place';

const [lat, lon] = [Number(process.argv[2] ?? 45.5481), Number(process.argv[3] ?? 11.5466)];
const t0 = performance.now();
const p = await bakePlace({ read: fileSource(process.env.PMTILES || new URL('../../italy.pmtiles', import.meta.url).pathname), dem: fetchTerrarium }, lat, lon, process.argv[4] || '');
const ms = performance.now() - t0;
mkdirSync('tools/out', { recursive: true });
const json = JSON.stringify(p);
const gz = Bun.gzipSync(new TextEncoder().encode(json));
const base = `tools/out/luogo-${p.id.replace(',', '_')}`;
await Bun.write(base + '.json.gz', gz);
console.log(`${p.name} · ${ms.toFixed(0)} ms · json ${(json.length / 1024).toFixed(0)} KB, gz ${(gz.length / 1024).toFixed(0)} KB · edifici ${p.bld.length} · alt ${p.alt} m · vk ${p.vk} · mare ${p.sea}`);
console.log('zone:', p.zones.map((z) => z.name).join(' | '));
console.log('luoghi:', p.spots.map((s) => `${s.zone}:${s.name}`).join(' | '));

// immagine: una cella = un pixel, ombreggiata con le altezze
const cls = rleDecode(fromB64(p.cls), P_N * P_N);
const COL: Record<number, [number, number, number]> = {
  [C.ground]: [170, 160, 120], [C.road]: [70, 70, 75], [C.path]: [200, 190, 160], [C.square]: [225, 215, 190], [C.water]: [60, 120, 200], [C.sea]: [30, 80, 160],
  [C.building]: [190, 90, 70], [C.park]: [110, 180, 80], [C.wood]: [50, 120, 50], [C.farm]: [200, 190, 90], [C.sand]: [235, 220, 160], [C.rail]: [120, 80, 120],
  [C.paved]: [150, 150, 150], [C.town]: [205, 195, 175],
};
const px = new Uint8Array(P_N * (P_N * 3 + 1));
const hAt = (i: number, j: number) => p.h[Math.min(P_HN - 1, Math.floor(j / 4)) * P_HN + Math.min(P_HN - 1, Math.floor(i / 4))];
for (let j = 0; j < P_N; j++) {
  px[j * (P_N * 3 + 1)] = 0;
  for (let i = 0; i < P_N; i++) {
    const c = COL[cls[j * P_N + i]] || [255, 0, 255];
    const sh = 1 + Math.max(-0.4, Math.min(0.4, (hAt(i, j) - hAt(i + 4, j + 4)) / 60));
    for (let k = 0; k < 3; k++) px[j * (P_N * 3 + 1) + 1 + i * 3 + k] = Math.min(255, c[k] * sh);
  }
}
const crcT = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (t: string, d: Uint8Array) => {
  const b = new Uint8Array(12 + d.length), v = new DataView(b.buffer);
  v.setUint32(0, d.length);
  b.set(new TextEncoder().encode(t), 4);
  b.set(d, 8);
  v.setUint32(8 + d.length, crc(b.subarray(4, 8 + d.length)));
  return b;
};
const ihdr = new Uint8Array(13), iv = new DataView(ihdr.buffer);
iv.setUint32(0, P_N);
iv.setUint32(4, P_N);
ihdr.set([8, 2, 0, 0, 0], 8);
const z = Bun.deflateSync(px);
const zl = new Uint8Array(z.length + 6);
zl.set([0x78, 0x01]);
zl.set(z, 2);
let a = 1, b2 = 0;
for (const x of px) (a = (a + x) % 65521), (b2 = (b2 + a) % 65521);
new DataView(zl.buffer).setUint32(zl.length - 4, ((b2 << 16) | a) >>> 0);
await Bun.write(base + '.png', Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zl), chunk('IEND', new Uint8Array())]));
console.log('scritto', base + '.png');
