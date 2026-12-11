// Indice dei posti d'Italia per la mappa di scelta: città, paesi e frazioni dal layer `place` di italy.pmtiles.
// bun tools/real-places.ts [zoom] → art/italia/luoghi.json ([nome, lat, lon, tipo] con tipo 0 città, 1 paese, 2 frazione)
import { mkdirSync } from 'node:fs';
import { decodeTile } from '../src/real/mvt';
import { fileSource, openPmtiles } from '../src/real/pmtiles';

const Z = Number(process.argv[2] || 12);
const pm = openPmtiles(fileSource(process.env.PMTILES || new URL('../../italy.pmtiles', import.meta.url).pathname));
const n = 2 ** Z;
const tx = (lon: number) => Math.floor(((lon + 180) / 360) * n);
const ty = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
const KIND: Record<string, number> = { city: 0, town: 1, village: 2 };
const seen = new Map<string, [string, number, number, number]>();
let tiles = 0;
const t0 = performance.now();
for (let y = ty(47.2); y <= ty(35.4); y++)
  for (let x = tx(6.6); x <= tx(18.6); x++) {
    const b = await pm.tile(Z, x, y);
    if (!b) continue;
    tiles++;
    for (const L of decodeTile(b, new Set(['place']))) {
      for (const f of L.features) {
        const k = KIND[String(f.props.class)];
        if (k === undefined || f.props.iso_a2 && f.props.iso_a2 !== 'IT') continue;
        const name = String(f.props['name:it'] || f.props.name || '');
        if (!name || !f.rings[0]) continue;
        const px = (x + f.rings[0][0] / L.extent) / n, py = (y + f.rings[0][1] / L.extent) / n;
        if (px < x / n || px >= (x + 1) / n || py < y / n || py >= (y + 1) / n) continue; // nel buffer del tile vicino
        const lon = px * 360 - 180, lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * py))) * 180) / Math.PI;
        const key = name + '|' + lat.toFixed(2) + '|' + lon.toFixed(2);
        if (!seen.has(key)) seen.set(key, [name, Number(lat.toFixed(4)), Number(lon.toFixed(4)), k]);
      }
    }
  }
const list = [...seen.values()].sort((a, b) => a[3] - b[3] || a[0].localeCompare(b[0], 'it'));
mkdirSync('art/italia', { recursive: true });
await Bun.write('art/italia/luoghi.json', JSON.stringify(list));
const by = [0, 1, 2].map((k) => list.filter((p) => p[3] === k).length);
console.log(`z${Z}: ${tiles} tile, ${list.length} posti (città ${by[0]}, paesi ${by[1]}, frazioni ${by[2]}) in ${Math.round(performance.now() - t0)} ms`);
