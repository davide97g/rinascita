// Sfida del giorno: data (Europe/Rome), seme, classifica sul server dei videogiochi e record locali.
// La classifica è un "gioco" per giorno sul server dei punteggi: trash-me-daily-AAAA-MM-GG (POST /scores tiene il
// migliore di ogni giocatore, GET /leaderboard dà i primi e la tua posizione). Nick: quello del portale
// (localStorage "vg-player" {id, nick}), chiesto una volta sola se manca. Senza server: solo il record locale,
// e i punteggi non mandati restano in coda e partono alla prossima occasione.
import { API, playerId } from './sync';

const q = new URLSearchParams(location.search);
const OFFLINE = q.has('offline');
const LOCAL_KEY = 'trashme-daily';
const PENDING_KEY = 'trashme-daily-pending';

/** Oggi a Roma, AAAA-MM-GG. `?daily=2026-12-01` per un altro giorno (test). */
export function today(): string {
  const p = q.get('daily');
  if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
/** "mercoledì 2 dicembre" */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
}
export const gameId = (day: string) => `trash-me-daily-${day}`;
/** Seme numerico dalla data (FNV-1a). */
export function seedOf(day: string): number {
  let h = 0x811c9dc5;
  for (const c of 'trash-me/' + day) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

// ---------- record locali ----------
export type LocalDay = { best: number; combo: number; tries: number };
function readLocal(): Record<string, LocalDay> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}') || {};
  } catch {
    return {};
  }
}
export const localDay = (day: string): LocalDay => readLocal()[day] || { best: 0, combo: 0, tries: 0 };
/** Registra un tentativo; ritorna true se è il record personale del giorno. */
export function recordLocal(day: string, score: number, combo: number): boolean {
  const all = readLocal();
  const d = all[day] || { best: 0, combo: 0, tries: 0 };
  d.tries++;
  const rec = score > d.best;
  if (rec) {
    d.best = score;
    d.combo = combo;
  }
  all[day] = d;
  // tiene solo le ultime due settimane
  for (const k of Object.keys(all).sort().slice(0, -14)) delete all[k];
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
  } catch {}
  return rec;
}

// ---------- nick (lo stesso del portale) ----------
export function nick(): string | null {
  try {
    const p = JSON.parse(localStorage.getItem('vg-player') || 'null');
    return p && typeof p.nick === 'string' && p.nick ? p.nick : null;
  } catch {
    return null;
  }
}
export function setNick(v: string) {
  const n = v.replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!n) return;
  const id = playerId();
  try {
    // tiene gli altri campi del portale (avatar…), cambia solo il nome
    let old: Record<string, unknown> = {};
    try {
      old = JSON.parse(localStorage.getItem('vg-player') || '{}') || {};
    } catch {}
    localStorage.setItem('vg-player', JSON.stringify({ ...old, id, nick: n }));
  } catch {}
  if (OFFLINE) return;
  void fetch(`${API}/players/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nick: n }) }).catch(() => {});
}

// ---------- server ----------
export type Row = { rank: number; tag: string; name: string | null; score: number; combo: number };
export type Board = { total: number; rows: Row[]; me: { rank: number | null; score: number } | null };

async function call(url: string, init?: RequestInit): Promise<any> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

/** Classifica del giorno (null se il server non risponde). */
export async function fetchBoard(day: string, limit = 5): Promise<Board | null> {
  if (OFFLINE) return null;
  try {
    const b = await call(`${API}/leaderboard/${gameId(day)}?limit=${limit}&player=${playerId()}`);
    return { total: b.total || 0, rows: b.rows || [], me: b.me ? { rank: b.me.rank, score: b.me.score } : null };
  } catch {
    return null;
  }
}

type Pending = { day: string; score: number; combo: number; pieces: number };
function pending(): Pending[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) || '[]') || [];
  } catch {
    return [];
  }
}
function setPending(p: Pending[]) {
  try {
    if (p.length) localStorage.setItem(PENDING_KEY, JSON.stringify(p.slice(-14)));
    else localStorage.removeItem(PENDING_KEY);
  } catch {}
}
async function post(p: Pending): Promise<{ rank: number | null; best: number } | null> {
  const n = nick();
  const b = await call(`${API}/scores`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ player: playerId(), game: gameId(p.day), score: p.score, combo: p.combo, floor: p.pieces, ...(n ? { nick: n } : {}) }),
  });
  return { rank: b.rank ?? null, best: b.best ?? p.score };
}
/** Manda un punteggio (il server tiene il migliore). Se non va, resta in coda. */
export async function submit(day: string, score: number, combo: number, pieces: number) {
  const p: Pending = { day, score: Math.max(0, Math.round(score)), combo, pieces };
  if (OFFLINE) return null;
  try {
    return await post(p);
  } catch {
    // in coda solo il migliore per giorno
    const all = pending().filter((x) => x.day !== day || x.score > p.score);
    if (!all.some((x) => x.day === day)) all.push(p);
    setPending(all);
    return null;
  }
}
/** Rimanda i punteggi rimasti in coda (all'apertura della sfida). */
export async function flushPending() {
  if (OFFLINE) return;
  const all = pending();
  if (!all.length) return;
  const left: Pending[] = [];
  for (const p of all) {
    try {
      await post(p);
    } catch {
      left.push(p);
    }
  }
  setPending(left);
}
