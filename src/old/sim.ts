// Simula un giocatore: prima mezz'ora attiva, poi 5 minuti ogni 3 ore. Stampa quando rinasce ogni regione.
import { GENS, STAGES, UPS, BOAT_COST } from '../src/data';
import * as G from '../src/game';
import { fmtKg, fmtTime } from '../src/format';

const s = G.fresh();
let t = 0;
const TAPS = 3;
const log = (m: string) => console.log(`${fmtTime(t).padStart(10)}  ${m}`);

function value(tapsPerSec: number) {
  return G.rate(s) + tapsPerSec * G.tapValue(s);
}
function bestOption(tapsPerSec: number) {
  const base = value(tapsPerSec);
  let best: { cost: number; ratio: number; buy: () => void; name: string } | null = null;
  for (const g of GENS) {
    if (!G.genVisible(s, GENS.indexOf(g))) continue;
    const c = G.cost(s, g, 1);
    s.gens[g.id] = G.owned(s, g.id) + 1;
    const d = value(tapsPerSec) - base;
    s.gens[g.id]--;
    const ratio = c / Math.max(d, 1e-9);
    if (!best || ratio < best.ratio) best = { cost: c, ratio, name: g.name, buy: () => G.buyGen(s, g, 1) };
  }
  for (const u of UPS) {
    if (!G.upAvailable(s, u)) continue;
    s.ups.push(u.id);
    const d = value(tapsPerSec) - base;
    s.ups.pop();
    const ratio = u.cost / Math.max(d, 1e-9);
    if (!best || ratio < best.ratio) best = { cost: u.cost, ratio, name: u.name, buy: () => G.buyUp(s, u) };
  }
  return best;
}
function spend(taps: number) {
  for (let i = 0; i < 500; i++) {
    const b = bestOption(taps);
    if (!b || b.cost > s.kg) return;
    b.buy();
  }
}
const stageBefore = () => s.stage;
function tick(dt: number, taps: number, offline: boolean) {
  const before = stageBefore();
  const r = G.rate(s) * (offline ? G.offlineRate(s) : 1) + (offline ? 0 : taps * G.tapValue(s) + G.rate(s) * 60 / 150);
  G.gain(s, r * dt);
  t += dt;
  for (let k = before; k < s.stage; k++) log(`rinata: ${STAGES[k].name}  (rate ${fmtKg(G.rate(s))}/s)`);
}

// 30 minuti attivi
while (t < 1800) { tick(1, TAPS, false); spend(TAPS); }
log(`fine sessione 1: ${fmtKg(G.rate(s))}/s`);
while (s.stage < STAGES.length && t < 30 * 86400) {
  for (let i = 0; i < 3 * 3600 / 60; i++) tick(60, 0, true);
  const end = t + 300;
  spend(0);
  while (t < end) { tick(1, 2, false); spend(2); }
}
log(`tutte rinate. barca ${fmtKg(BOAT_COST)}, in tasca ${fmtKg(s.kg)}`);
log(Object.entries(s.gens).map(([k, v]) => `${k}:${v}`).join(' '));
