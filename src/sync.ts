// Salvataggio sul server dei videogiochi (stesso id segreto "vg-player" della classifica, nessun login).
// Il server tiene lo stato e i kg/s che fanno i robot a gioco chiuso; al ritorno dice quanto tempo è passato
// col suo orologio. Senza rete (itch offline, server giù) si usa solo localStorage e l'orologio locale.
export const GAME = 'trash-me';
const LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
// ?api=8799 (solo in locale, per i test): server dei punteggi su un'altra porta. Mai un host qualsiasi: l'id è segreto.
const apiPort = LOCAL ? Number(new URLSearchParams(location.search).get('api')) : 0;
export const API =
  location.hostname === 'videogiochi.davideghiotto.it'
    ? '/api'
    : LOCAL
      ? `http://localhost:${apiPort > 0 && apiPort < 65536 ? apiPort : 8790}/api` // bun ../../videogiochi/scores/server.ts
      : 'https://videogiochi.davideghiotto.it/api';
const KEY = 'vg-player';

function uuid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
let pid: string | null = null;
export function playerId(): string {
  if (pid) return pid;
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (p && typeof p.id === 'string') return (pid = p.id as string);
    pid = uuid();
    localStorage.setItem(KEY, JSON.stringify({ id: pid, nick: null }));
  } catch {
    pid ||= uuid();
  }
  return pid!;
}

export type Remote = { data: string | null; away: number; offlineKg: number; at: number } | null;

/** Legge il salvataggio dal server (null se irraggiungibile entro 4 s). */
export async function pull(): Promise<Remote> {
  if (new URLSearchParams(location.search).has('offline')) return null;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch(`${API}/save/${GAME}?player=${playerId()}`, { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    if (!r.ok) return null;
    const b = await r.json();
    return { data: b.data ?? null, away: b.away || 0, offlineKg: b.offlineKg || 0, at: b.at || 0 };
  } catch {
    return null;
  }
}

let inflight = false;
/** Manda lo stato. `auto` = kg/s dei robot a gioco chiuso. keepalive per pagehide. */
export async function push(data: string, auto: number, keepalive = false): Promise<boolean> {
  if (new URLSearchParams(location.search).has('offline')) return false;
  if (inflight && !keepalive) return false;
  inflight = true;
  try {
    const body = JSON.stringify({ player: playerId(), data, auto });
    const r = await fetch(`${API}/save/${GAME}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: keepalive && body.length < 60000,
    });
    return r.ok;
  } catch {
    return false;
  } finally {
    inflight = false;
  }
}
