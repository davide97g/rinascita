// Endpoint dei luoghi veri, montato dal server coop (videogiochi/coop/trash-me.ts): GET /coop/luogo?lat=&lon=&name=
// → PlaceData in JSON compresso. Un bake alla volta (memoria del container), risultati in cache su disco per id.
// Si costruisce con `bun run luoghi` in un file solo (videogiochi/coop/luoghi.js) che il server importa se c'è.
import { mkdirSync } from 'node:fs';
import { bakePlace, fetchTerrarium } from './bake';
import { fileSource } from './pmtiles';
import { PLACE_V, placeId } from './place';

const ITALY = { lat: [35, 47.2], lon: [6.5, 19.2] };

export function createLuoghi(o: { pmtiles: string; cache: string }) {
  mkdirSync(o.cache, { recursive: true });
  const read = fileSource(o.pmtiles);
  // tile di elevazione: in cache su disco anche loro (un luogo ne usa 4-9, i vicini li condividono)
  const demDir = o.cache + '/dem';
  mkdirSync(demDir, { recursive: true });
  const dem = async (z: number, x: number, y: number) => {
    const f = Bun.file(`${demDir}/${z}-${x}-${y}.png`);
    if (await f.exists()) return new Uint8Array(await f.arrayBuffer());
    const b = await fetchTerrarium(z, x, y);
    if (b) await Bun.write(f, b);
    return b;
  };
  let queue: Promise<unknown> = Promise.resolve();
  const inflight = new Map<string, Promise<Uint8Array>>();
  const headers = { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=86400' };

  return async function handle(url: URL): Promise<Response> {
    const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
    if (!(lat >= ITALY.lat[0] && lat <= ITALY.lat[1] && lon >= ITALY.lon[0] && lon <= ITALY.lon[1])) {
      return Response.json({ error: 'fuori dall’Italia' }, { status: 400, headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    const name = (url.searchParams.get('name') || '').replace(/[\p{C}<>]/gu, '').slice(0, 48);
    const id = placeId(lat, lon);
    const file = Bun.file(`${o.cache}/v${PLACE_V}-${id.replace(',', '_')}.json.gz`);
    if (await file.exists()) return new Response(file, { headers });
    let p = inflight.get(id);
    if (!p) {
      p = (queue = queue.catch(() => {}).then(async () => {
        const t0 = performance.now();
        const data = await bakePlace({ read, dem }, Number(lat.toFixed(4)), Number(lon.toFixed(4)), name);
        const gz = Bun.gzipSync(new TextEncoder().encode(JSON.stringify(data)));
        await Bun.write(file, gz);
        console.log(`luogo ${id} ${data.name}: ${Math.round(performance.now() - t0)} ms, ${Math.round(gz.length / 1024)} KB`);
        return gz;
      })) as Promise<Uint8Array>;
      inflight.set(id, p);
      p.finally(() => inflight.delete(id));
    }
    try {
      return new Response(await p, { headers });
    } catch (e) {
      console.error('luogo', id, e);
      return Response.json({ error: 'luogo non disponibile' }, { status: 502, headers: { 'Access-Control-Allow-Origin': '*' } });
    }
  };
}
