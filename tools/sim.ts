// Simula un giocatore attivo per bilanciare src/data.ts: quando compra gli attrezzi, quando apre le zone,
// quanto ci mette a pulire il mondo. Il risucchio è approssimato: rifiuti al secondo = flusso / tempo di volo,
// presi dalla zona più avanzata aperta, nell'ordine dei robot (macchie). `bun run sim [ore]`
import { BOTS, PERKS, TOOLS, TRACKS, TRASH, ZONES } from '../src/data';
import { Field, type Item } from '../src/field';
import * as G from '../src/game';
import { fmtKg, fmtTime } from '../src/format';

const HOURS = Number((globalThis as any).process?.argv?.[2] || 12);
const f = new Field();
const s = G.fresh();
// nei primi 15 minuti l'ora è al secondo (mm:ss): è lì che si bilancia l'apertura
const clock = (t: number) => (t < 900 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : fmtTime(t));
const log = (t: number, msg: string) => console.log(`${clock(t).padStart(10)}  ${msg}`);
let zoneDone = 0;
let trip = 0;
// kg medi per pezzo aspirabile, per zona e forza (pesi di comparsa). Le minuzie (forza 0) contano solo per la Bocchetta,
// e la loro media viene dai pezzi veri del campo: con gli attrezzi veri volano dentro senza occupare il flusso (main.ts)
const MICRO_KG = ZONES.map((_, z) => {
  let kg = 0, n = 0;
  const it = {} as Item;
  for (const id of f.order(z)) {
    const t = TRASH[f.item(id, it).kind];
    if (t.tier === 0) (kg += t.kg), n++;
  }
  return n ? kg / n : 0;
});
const avgKg = (z: number, tier: number) => {
  if (tier === 0) return MICRO_KG[z];
  let kg = 0, n = 0;
  for (const t of TRASH) if (t.tier >= 1 && t.tier <= tier) {
    kg += t.kg * t.w[z];
    n += t.w[z];
  }
  return n ? kg / n : 0;
};
for (let t = 0; t < HOURS * 3600; t++) {
  const g = G.gear(s);
  const open = G.zonesOpen(f);
  // il giocatore lavora nella zona aperta più avanti che ha ancora roba per lui
  let z = open - 1;
  while (z > 0 && f.zoneLeft(z, g.tier) < 1) z--;
  const items = (g.flow / (g.tier === 0 ? 0.55 : 0.9)) * 0.55; // 45% del tempo a camminare; le minuzie volano più in fretta
  const kg = Math.min(items * avgKg(z, g.tier), g.pull * 1.5 + items * 0.05);
  // il cestino: quando è pieno, viaggio di andata e ritorno all'isola più vicina (~1/4 del giro dell'anello fra due isole)
  if (trip > 0) {
    trip--;
    G.work(s, f, 1);
    continue;
  }
  const got = f.sweep(z, Math.min(kg, g.bin - s.bin), g.tier);
  G.stash(s, got);
  if (s.bin >= g.bin * 0.98) {
    trip = Math.ceil((2 * Math.min(55, 12 + z * 25)) / g.speed) + 2; // vicino al rifugio le isole sono a due passi
    G.unload(s, s.bin);
  }
  G.work(s, f, 1);
  // acquisti
  const next = TOOLS.find((x) => !s.tools.includes(x.id));
  if (next && s.kg >= next.cost) {
    G.buyTool(s, next);
    log(t, `attrezzo ${next.name} (${fmtKg(next.cost)})`);
  }
  for (const tr of TRACKS)
    if (G.trackCost(s, tr) < s.kg * 0.25 && G.buyTrack(s, tr) && t < 900) log(t, `potenziamento ${tr.name} liv. ${G.trackLv(s, tr.id)} (${G.tool(s).name})`);
  for (const p of PERKS) if (!G.hasPerk(s, p.id) && open > p.needZone && s.kg > p.cost * 1.5) {
    G.buyPerk(s, p.id);
    log(t, `bonus ${p.name}`);
  }
  for (const b of [...BOTS].reverse()) {
    const c = G.botCost(s, b);
    if (c < s.kg * 0.3 && (!next || s.kg - c > next.cost * 0.2)) G.buyBot(s, b, open - 1);
  }
  while (zoneDone < open - 1) {
    zoneDone++;
    log(t, `APRE ${ZONES[zoneDone].name}  · mondo pulito ${((f.cleanedKg() / f.total0) * 100).toFixed(1)}%`);
  }
  if (t % 1800 === 0 && t) log(t, `crediti ${fmtKg(s.kg)} · robot ${fmtKg(G.autoRate(s, f))}/s · zone ${ZONES.map((_, i) => Math.round(f.zonePct(i) * 100)).join('/')}%`);
  if (f.cleanedKg() >= f.total0 * 0.999) {
    log(t, 'MONDO PULITO');
    break;
  }
}
console.log('robot:', BOTS.map((b) => `${b.id}×${G.botCount(s, b.id)}`).join(' '));
