// Gamification di Trash-Me: livelli e titoli, combo, missioni a rotazione, rifiuti d'oro, trofei, album.
// Solo logica e dati (nessun three): main.ts disegna e anima.
import { BOTS, TOOLS, TRASH, ZONES } from './data';

export type Mission = { id: string; kind: 'kind' | 'kg' | 'unload' | 'combo' | 'zone' | 'gold' | 'bot' | 'big'; target: number; ref?: string; zone?: number; got: number; reward: number; text: string };
export type Fun = {
  xp: number;
  level: number;
  counts: Record<string, number>; // pezzi aspirati per tipo
  missions: Mission[];
  missionsDone: number;
  trophies: string[];
  unloads: number;
  bestCombo: number;
  golden: number;
  milestones: Record<number, number>; // zona -> ultimo 10% festeggiato
  seq: number;
};
export const freshFun = (): Fun => ({ xp: 0, level: 1, counts: {}, missions: [], missionsDone: 0, trophies: [], unloads: 0, bestCombo: 0, golden: 0, milestones: {}, seq: 0 });

// ---------- livelli ----------
export const TITLES = [
  'Raccattalattine', 'Apprendista spazzino', 'Spazzino della domenica', 'Spazzino provetto', 'Netturbino di quartiere',
  'Terrore dei sacchetti', 'Cacciatore di Moca Mola', 'Mago del riciclo', 'Re del cortile', 'Domatore di divani',
  'Divoratore di frigo', 'Re della discarica', 'Aspiratore seriale', 'Rottamatore di Pando', 'Leggenda della ramazza',
  'Signore dei container', 'Uragano ecologico', 'Buco nero con le ruote', 'Salvatore del pianeta', 'Bidino Supremo',
];
/** xp per arrivare al livello n (cresce del 55% a livello: i kg crescono di ordini di grandezza). */
export const xpFor = (n: number) => (n <= 1 ? 0 : 4 * (Math.pow(1.55, n - 1) - 1) / 0.55);
export const title = (lv: number) => TITLES[Math.min(TITLES.length - 1, Math.floor((lv - 1) / 2))];
/** Aggiunge xp; ritorna i livelli guadagnati. */
export function addXp(f: Fun, xp: number): number {
  f.xp += xp;
  let n = 0;
  while (f.xp >= xpFor(f.level + 1)) {
    f.level++;
    n++;
  }
  return n;
}
export const levelProgress = (f: Fun) => (f.xp - xpFor(f.level)) / (xpFor(f.level + 1) - xpFor(f.level));

// ---------- combo ----------
export const COMBO_TIERS: [number, string][] = [
  [10, 'Bene!'], [25, 'Grande!'], [50, 'Pazzesco!'], [80, 'SUPER ASPIRA!'], [150, 'SPAZZATUTTO!'], [300, 'APOCALISSE PULITA!'],
];
export const comboWord = (c: number) => {
  let w = '';
  for (const [n, t] of COMBO_TIERS) if (c >= n) w = t;
  return w;
};
/** Bonus crediti di una combo: fino a +60% del valore dei pezzi. */
export const comboBonus = (c: number) => Math.min(0.6, c / 150);
export const FRENZY_AT = 80;

// ---------- missioni ----------
type Ctx = { tier: number; zonesOpen: number; zonePct: (z: number) => number; bin: number; rnd: () => number };
const fmtN = (n: number) => n.toLocaleString('it-IT');
export function newMission(f: Fun, c: Ctx): Mission {
  const r = c.rnd;
  // con la Bocchetta (cestino da pochi grammi) i premi restano piccoli, se no saltano l'apertura
  const reward = c.bin < 3 ? Math.round(c.bin * (0.15 + r() * 0.15) * 100) / 100 : Math.max(4, Math.round(c.bin * (0.6 + r() * 0.6)));
  const id = 'm' + ++f.seq;
  const pool: (() => Mission | null)[] = [
    () => {
      const z = c.zonesOpen - 1;
      const ks = TRASH.filter((t) => t.tier <= c.tier && t.w[z] > 0);
      if (!ks.length) return null;
      const k = ks[Math.floor(r() * ks.length)];
      const n = Math.max(3, Math.round([60, 40, 25, 12, 5, 3, 2][k.tier] * (0.7 + r() * 0.8)));
      return { id, kind: 'kind', ref: k.id, target: n, got: 0, reward, text: `Aspira ${fmtN(n)} × ${k.name}` };
    },
    () => {
      if (c.bin < 1) return null; // con le minuzie una missione a kg non ha senso
      const kg = Math.max(2, Math.round(c.bin * (1.5 + r() * 2)));
      return { id, kind: 'kg', target: kg, got: 0, reward, text: `Raccogli ${fmtN(kg)} kg` };
    },
    () => {
      const n = 2 + Math.floor(r() * 3);
      return { id, kind: 'unload', target: n, got: 0, reward, text: `Scarica il cestino ${n} volte` };
    },
    () => {
      const n = [15, 25, 40, 60, 90][Math.min(4, Math.floor(c.tier / 1.4 + r()))];
      return { id, kind: 'combo', target: n, got: 0, reward: reward * 1.3, text: `Fai una combo da ${n}` };
    },
    () => {
      const z = c.zonesOpen - 1, p = c.zonePct(z);
      const t = Math.min(1, Math.ceil((p + 0.04 + r() * 0.06) * 20) / 20);
      if (p >= 0.97) return null;
      return { id, kind: 'zone', zone: z, target: Math.round(t * 100), got: Math.floor(p * 100), reward: reward * 1.6, text: `Porta ${ZONES[z].name.toLowerCase()} al ${Math.round(t * 100)}%` };
    },
    () => ({ id, kind: 'gold', target: 1, got: 0, reward: reward * 1.5, text: 'Trova un rifiuto d’oro' }),
    () => {
      const bigs = TRASH.filter((t) => t.tier >= 3 && t.tier <= c.tier);
      if (!bigs.length) return null;
      const n = 1 + Math.floor(r() * 3);
      return { id, kind: 'big', target: n, got: 0, reward: reward * 1.2, text: `Aspira ${n} ingombranti (forza 3+)` };
    },
    () => (c.zonesOpen > 1 ? { id, kind: 'bot', target: 1, got: 0, reward, text: 'Compra un robot' } : null),
  ];
  for (let i = 0; i < 20; i++) {
    const m = pool[Math.floor(r() * pool.length)]();
    if (m && !f.missions.some((x) => x.kind === m.kind && x.ref === m.ref)) return m;
  }
  return { id, kind: 'kg', target: Math.round(c.bin * 2), got: 0, reward, text: `Raccogli ${fmtN(Math.round(c.bin * 2))} kg` };
}

// ---------- trofei ----------
export type Trophy = { id: string; name: string; desc: string };
export const TROPHIES: Trophy[] = [
  { id: 'primo', name: 'Il primo passo', desc: 'Aspira il tuo primo rifiuto.' },
  { id: 'lattine100', name: 'Moca Mola Addicted', desc: 'Aspira 100 lattine Moca Mola.' },
  { id: 'sacchi100', name: 'Sacco su sacco', desc: 'Aspira 100 sacchi neri.' },
  { id: 'frigo', name: 'Fresco fresco', desc: 'Aspira un Frigo Smog.' },
  { id: 'distributore', name: 'Distributore automatico… di soddisfazione', desc: 'Aspira un distributore Moca Mola.' },
  { id: 'auto', name: 'Rottamazione', desc: 'Aspira una Fiot Pando.' },
  { id: 'container', name: 'Logistica estrema', desc: 'Aspira un Container Marsk.' },
  { id: 'insegna', name: 'Non lo voglio più', desc: 'Aspira l’insegna McDonaldo.' },
  { id: 'combo25', name: 'Ritmo', desc: 'Combo da 25.' },
  { id: 'combo80', name: 'Super aspira', desc: 'Combo da 80: scatena la frenesia.' },
  { id: 'combo300', name: 'Apocalisse pulita', desc: 'Combo da 300.' },
  { id: 'scarico10', name: 'Pendolare del riciclo', desc: 'Scarica 10 volte.' },
  { id: 'scarico100', name: 'Abbonato all’isola ecologica', desc: 'Scarica 100 volte.' },
  { id: 'oro1', name: 'Tutto ciò che luccica', desc: 'Trova un rifiuto d’oro.' },
  { id: 'oro10', name: 'Cercatore d’oro', desc: 'Trova 10 rifiuti d’oro.' },
  { id: 'robot1', name: 'Il primo aiutante', desc: 'Compra un robot.' },
  { id: 'robot25', name: 'Esercito di Rumba', desc: 'Possiedi 25 robot.' },
  { id: 'zona1', name: 'Fuori dal cortile', desc: 'Apri la discarica.' },
  { id: 'zona3', name: 'Laggiù nella valle', desc: 'Apri la valle.' },
  { id: 'zona5', name: 'Vista mare', desc: 'Apri la costa.' },
  { id: 'liv10', name: 'Spazzino di carriera', desc: 'Raggiungi il livello 10.' },
  { id: 'liv20', name: 'Bidino Supremo', desc: 'Raggiungi il livello 20.' },
  { id: 'mondo10', name: 'Un decimo di mondo', desc: 'Pulisci il 10% del mondo.' },
  { id: 'mondo50', name: 'Mezzo mondo', desc: 'Pulisci il 50% del mondo.' },
  { id: 'mondo100', name: 'Pianeta lucido', desc: 'Pulisci tutto il mondo.' },
  { id: 'album', name: 'Collezionista', desc: 'Trova tutti i tipi di rifiuto.' },
  { id: 'buconero', name: 'Dove finisce la roba?', desc: 'Compra il Buco Nero Tascabile.' },
  // eventi a sorpresa e boss (src/events.ts, src/boss.ts)
  { id: 'evento1', name: 'Che sorpresa!', desc: 'Vivi il tuo primo evento a sorpresa.' },
  { id: 'evento10', name: 'Imprevisti a domicilio', desc: 'Vivi 10 eventi a sorpresa.' },
  { id: 'boss1', name: 'Ammazzagiganti', desc: 'Sconfiggi un boss di rifiuti.' },
  { id: 'boss6', name: 'Re dei boss', desc: 'Sconfiggi tutti e sei i boss.' },
];
export type TrophyCtx = { comboNow: number; bots: number; zonesOpen: number; worldPct: number; tools: string[]; events?: number; bosses?: number };
/** Controlla i trofei: ritorna quelli appena vinti. */
export function checkTrophies(f: Fun, c: TrophyCtx): Trophy[] {
  const n = (k: string) => f.counts[k] || 0;
  const ok: Record<string, boolean> = {
    primo: Object.keys(f.counts).length > 0,
    lattine100: n('lattina') >= 100,
    sacchi100: n('sacco') >= 100,
    frigo: n('frigo') > 0,
    distributore: n('distributore') > 0,
    auto: n('auto') > 0,
    container: n('container') > 0,
    insegna: n('insegna') > 0,
    combo25: f.bestCombo >= 25,
    combo80: f.bestCombo >= 80,
    combo300: f.bestCombo >= 300,
    scarico10: f.unloads >= 10,
    scarico100: f.unloads >= 100,
    oro1: f.golden >= 1,
    oro10: f.golden >= 10,
    robot1: c.bots >= 1,
    robot25: c.bots >= 25,
    zona1: c.zonesOpen >= 2,
    zona3: c.zonesOpen >= 4,
    zona5: c.zonesOpen >= 6,
    liv10: f.level >= 10,
    liv20: f.level >= 20,
    mondo10: c.worldPct >= 0.1,
    mondo50: c.worldPct >= 0.5,
    mondo100: c.worldPct >= 0.999,
    album: TRASH.every((t) => n(t.id) > 0),
    buconero: c.tools.includes('buconero'),
    evento1: (c.events ?? 0) >= 1,
    evento10: (c.events ?? 0) >= 10,
    boss1: (c.bosses ?? 0) >= 1,
    boss6: (c.bosses ?? 0) >= 6,
  };
  const won: Trophy[] = [];
  for (const t of TROPHIES) if (ok[t.id] && !f.trophies.includes(t.id)) {
    f.trophies.push(t.id);
    won.push(t);
  }
  return won;
}

/** Stelle dell'album per un tipo: 10, 100, 1000 pezzi (i colossi: 1, 10, 50). */
export function stars(kind: string, count: number) {
  const steps = STAR_STEPS(kind);
  return steps.filter((s) => count >= s).length;
}
export const STAR_STEPS = (kind: string) => {
  const t = TRASH.find((x) => x.id === kind)!;
  return t.tier >= 5 ? [1, 10, 50] : t.tier >= 4 ? [3, 30, 200] : t.tier === 0 ? [10, 100, 500] : [10, 100, 1000];
};

export { BOTS, TOOLS };
