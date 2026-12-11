// Il gioco chiede al server il pacchetto di un posto vero (src/real/serve.ts, sotto /coop/luogo).
import type { RealPlace } from '../game';
import type { PlaceData } from './place';

const q = new URLSearchParams(location.search);
const LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

export function luogoUrl(p: RealPlace) {
  const port = Number(q.get('coopport')) || 8793; // in locale: lo stesso server della partita insieme
  const base = LOCAL ? `http://localhost:${port}/coop/luogo` : 'https://videogiochi.davideghiotto.it/coop/luogo';
  return `${base}?lat=${p.lat.toFixed(4)}&lon=${p.lon.toFixed(4)}&name=${encodeURIComponent(p.name)}`;
}

/** Pacchetto del posto: la prima volta il server lo prepara (1-3 s), poi è in cache. */
export async function fetchPlace(p: RealPlace): Promise<PlaceData> {
  let last: unknown;
  for (let t = 0; t < 3; t++) {
    try {
      const r = await fetch(luogoUrl(p));
      if (r.ok) return (await r.json()) as PlaceData;
      last = new Error(String(r.status));
      if (r.status === 400) break;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 800 * (t + 1)));
  }
  throw last;
}

/** ?luogo=lat,lon[,nome] (test, e la partita insieme che viaggia in Italia). */
export function luogoParam(): RealPlace | null {
  const v = q.get('luogo');
  if (!v) return null;
  const [lat, lon, ...rest] = v.split(',');
  const p = { lat: Number(lat), lon: Number(lon), name: rest.join(',').trim() || 'Posto senza nome' };
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) ? p : null;
}
export const placeParam = (p: RealPlace) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)},${p.name}`;
