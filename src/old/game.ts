// Stato e regole: raccolta, acquisti, regioni, salvataggio, progressi a gioco chiuso.
import { BOAT_COST, GENS, GROWTH, STAGES, STAGE_BONUS, UPS, type Gen, type Up } from './data';

export type State = {
  v: 1;
  kg: number; // spendibili
  total: number; // raccolti in tutto
  stage: number; // regione in corso (STAGES.length = tutte rinate)
  stageKg: number; // raccolti nella regione in corso
  gens: Record<string, number>;
  ups: string[];
  boat: boolean;
  taps: number;
  treasures: number;
  started: number;
  last: number;
};

const KEY = 'rinascita-save-v1';

export function fresh(): State {
  const now = Date.now();
  return { v: 1, kg: 0, total: 0, stage: 0, stageKg: 0, gens: {}, ups: [], boat: false, taps: 0, treasures: 0, started: now, last: now };
}

export function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (s && s.v === 1) return Object.assign(fresh(), s);
    }
  } catch {}
  return fresh();
}

export function save(s: State) {
  s.last = Date.now();
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

export function wipe() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

export const has = (s: State, id: string) => s.ups.includes(id);
export const owned = (s: State, id: string) => s.gens[id] || 0;
export const stagesDone = (s: State) => Math.min(s.stage, STAGES.length);

export function genMult(s: State, id: string) {
  let m = 1;
  for (const u of UPS) if (u.kind.t === 'gen' && u.kind.gen === id && has(s, u.id)) m *= u.kind.mult;
  return m;
}

export function globalMult(s: State) {
  let m = 1;
  for (const u of UPS) if (u.kind.t === 'global' && has(s, u.id)) m += u.kind.pct;
  return m * (1 + STAGE_BONUS * stagesDone(s));
}

export function genRate(s: State, g: Gen) {
  return g.rate * owned(s, g.id) * genMult(s, g.id) * globalMult(s);
}

export function rate(s: State) {
  let r = 0;
  for (const g of GENS) r += genRate(s, g);
  return r;
}

export function tapValue(s: State) {
  let mult = 1, pct = 0;
  for (const u of UPS) {
    if (!has(s, u.id)) continue;
    if (u.kind.t === 'tap') mult *= u.kind.mult;
    if (u.kind.t === 'tapPct') pct += u.kind.pct;
  }
  return mult * (1 + 0.5 * stagesDone(s)) + pct * rate(s);
}

export function cost(s: State, g: Gen, n = 1) {
  const c0 = g.base * Math.pow(GROWTH, owned(s, g.id));
  return (c0 * (Math.pow(GROWTH, n) - 1)) / (GROWTH - 1);
}

export function maxBuy(s: State, g: Gen) {
  const c0 = g.base * Math.pow(GROWTH, owned(s, g.id));
  return Math.max(0, Math.floor(Math.log((s.kg * (GROWTH - 1)) / c0 + 1) / Math.log(GROWTH)));
}

export function buyGen(s: State, g: Gen, n: number) {
  if (n <= 0) return false;
  const c = cost(s, g, n);
  if (c > s.kg) return false;
  s.kg -= c;
  s.gens[g.id] = owned(s, g.id) + n;
  return true;
}

export function upAvailable(s: State, u: Up) {
  if (has(s, u.id)) return false;
  if (u.req.gen && owned(s, u.req.gen) < (u.req.count || 1)) return false;
  if (u.req.total && s.total < u.req.total) return false;
  return true;
}

export function buyUp(s: State, u: Up) {
  if (!upAvailable(s, u) || s.kg < u.cost) return false;
  s.kg -= u.cost;
  s.ups.push(u.id);
  return true;
}

/** Un generatore si vede quando ne hai uno o quando ti sei avvicinato al suo prezzo. */
export function genVisible(s: State, i: number) {
  const g = GENS[i];
  return owned(s, g.id) > 0 || s.total >= g.base * 0.4 || i === 0;
}

/** Aggiunge kg raccolti. Ritorna gli indici delle regioni rinate in questo passo. */
export function gain(s: State, kg: number): number[] {
  const done: number[] = [];
  s.kg += kg;
  s.total += kg;
  let left = kg;
  while (left > 0 && s.stage < STAGES.length) {
    const need = STAGES[s.stage].kg - s.stageKg;
    if (left < need) {
      s.stageKg += left;
      left = 0;
    } else {
      left -= need;
      done.push(s.stage);
      s.stage++;
      s.stageKg = 0;
    }
  }
  return done;
}

/** Avanzamento della regione in corso, 0..1. */
export function stageProgress(s: State) {
  if (s.stage >= STAGES.length) return 1;
  return Math.min(1, s.stageKg / STAGES[s.stage].kg);
}

export const offlineRate = (s: State) => (has(s, 'notte') ? 1 : 0.6);
export const OFFLINE_CAP = 7 * 86400;

/** Raccolta mentre il gioco era chiuso: produzione a tratti, così le regioni rinate nel frattempo aumentano il ritmo. */
export function catchUp(s: State, seconds: number) {
  seconds = Math.min(seconds, OFFLINE_CAP);
  let got = 0;
  const regions: number[] = [];
  let t = seconds;
  while (t > 0) {
    const r = rate(s) * offlineRate(s);
    if (r <= 0) break;
    const step = Math.min(t, 600);
    got += r * step;
    regions.push(...gain(s, r * step));
    t -= step;
  }
  return { seconds, got, regions };
}

export function canBoat(s: State) {
  return s.stage >= STAGES.length && !s.boat;
}

export function buyBoat(s: State) {
  if (!canBoat(s) || s.kg < BOAT_COST) return false;
  s.kg -= BOAT_COST;
  s.boat = true;
  return true;
}

export function treasureValue(s: State) {
  return Math.max(rate(s) * 60, tapValue(s) * 40) * (has(s, 'tesoro2') ? 2 : 1);
}

export const treasureEvery = (s: State) => (has(s, 'tesoro1') ? 75 : 150);
