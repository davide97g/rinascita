// Stato e regole di Trash-Me: soldi (kg riciclati), attrezzi, potenziamenti, robot per zona, salvataggio.
import { abCost, abLv, type AbLevels, type AbTrack } from './abilities';
import { freshExplore, type ExploreState } from './explore';
// Il mondo (cosa è stato raccolto) vive in Field; qui c'è l'economia.
import { BOTS, BOT_GROWTH, OFFLINE_CAP, OFFLINE_RATE, PERKS, TOOLS, TRACKS, ZONES, type Bot, type Tier, type Tool, type Track } from './data';
import { Field } from './field';
import { freshFun, type Fun } from './fun';
import { prestigeMult } from './worlds';
import { freshStyle, type Style } from './cosmetics';

export type State = {
  v: 2;
  kg: number; // crediti spendibili
  bin: number; // kg nel cestino di Bidino (diventano crediti quando li scarichi)
  binBonus: number; // crediti extra delle combo, pagati allo scarico
  fun: Fun; // livelli, missioni, trofei, album
  total: number; // kg raccolti in tutto (anche dai robot)
  tool: string; // attrezzo in mano
  tools: string[]; // attrezzi comprati
  tracks: Record<Track['id'], number>;
  bots: Record<string, number[]>; // robot comprati per zona
  perks: string[];
  char: string; // personaggio in uso
  chars: string[]; // personaggi comprati
  zoneSel: number; // zona dove vanno i robot nuovi
  pos: [number, number, number]; // x, z, direzione di Bidino
  seen: string[]; // tipi di rifiuto già aspirati (collezione)
  field: string; // bitset dei raccolti (Field.encode)
  started: number;
  saved: number; // ms dell'ultimo salvataggio (orologio locale)
  play: number; // secondi giocati
  tut: number; // tutorial dell'apertura: passo corrente (src/tutorial.ts), TUT_DONE = finito o saltato
  surprise: Surprise; // eventi a sorpresa e boss (src/events.ts, src/boss.ts)
  world: number; // mondo in cui si gioca = mondi già puliti (prestigio, src/worlds.ts); i salvataggi vecchi = 0
  style: Style; // cappello, vernice, scia (src/cosmetics.ts); i salvataggi vecchi prendono il default
  ab?: AbLevels; // potenziamenti di Magnete e Onda d'urto (src/abilities.ts); si azzerano cambiando mondo
  explore?: ExploreState; // luoghi scoperti, casse aperte, mappa svelata (src/explore.ts); si azzera cambiando mondo
  place?: RealPlace; // luogo vero d'Italia in cui si gioca (src/real), dopo i mondi a tema; assente nei mondi a tema
  italia?: RealPlace[]; // luoghi veri già puliti (si accendono sulla mappa e sbloccano i vicini)
  pressed: number[]; // kg scaricati a ogni isola ecologica (pile di balle, src/tower.ts); si azzera cambiando mondo
  fieldV: number; // versione della disposizione dei rifiuti: se cambia, il mondo riparte sporco (FIELD_V)
};
/** Eventi a sorpresa e boss di zona: contatori e boss sconfitti, vita e posto dei boss apparsi. */
/** Un posto d'Italia: nome e coordinate (l'id del pacchetto è lat,lon a 4 decimali). */
export type RealPlace = { name: string; lat: number; lon: number };
export type Surprise = { events: number; kinds: Record<string, number>; bossDone: number[]; bossHp: Record<number, number>; bossAt: Record<number, [number, number]> };
export const freshSurprise = (): Surprise => ({ events: 0, kinds: {}, bossDone: [], bossHp: {}, bossAt: {} });
/** Tutorial finito (o saltato). */
export const TUT_DONE = 99;
/** Primo attrezzo (forza 0): ce l'hanno tutti, anche i salvataggi di prima che esistesse. */
export const STARTER = 'bocchetta';

const KEY = 'trashme-save-v2';

export function fresh(): State {
  const now = Date.now();
  return {
    v: 2, kg: 0, bin: 0, binBonus: 0, fun: freshFun(), total: 0, tool: STARTER, tools: [STARTER], tracks: { raggio: 0, flusso: 0, ruote: 0, cestino: 0 }, bots: {}, perks: [], char: 'bidino', chars: ['bidino'], zoneSel: 0,
    pos: [0, 7.5, 0], /* davanti al rifugio, guardando la polvere */ seen: [], field: '', started: now, saved: now, play: 0, tut: 0,
    surprise: freshSurprise(),
    world: 0,
    style: freshStyle(),
    pressed: [],
    explore: freshExplore(),
    ab: {},
    fieldV: FIELD_V,
  };
}
/**
 * Salvataggi di prima della Bocchetta (partivano con la Pinza): aggiunge la Bocchetta fra gli attrezzi e dà il
 * tutorial per fatto. Chiamarla una volta sullo stato caricato (locale o dal server).
 */
/** Versione della disposizione dei rifiuti (field.ts): 2 = cumuli su montagnole (2026-12-11). I salvataggi con un'altra
 * versione tengono crediti, attrezzi, livelli e album, ma il mondo riparte sporco (gli id non indicano più gli stessi pezzi). */
export const FIELD_V = 3; // 3: piazzole delle isole spianate (cambia l'acqua e quindi le celle)
export function migrate(s: State) {
  if (s.fieldV !== FIELD_V) {
    s.fieldV = FIELD_V;
    s.field = '';
    s.pressed = [];
    s.explore = freshExplore();
    s.surprise = { ...s.surprise, bossHp: {}, bossAt: {} };
  }
  if (!s.tools.includes(STARTER)) {
    s.tools.unshift(STARTER);
    s.tut = TUT_DONE;
  }
  if (typeof s.tut !== 'number') s.tut = s.tools.length > 1 ? TUT_DONE : 0;
  return s;
}

export function loadLocal(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (s && s.v === 2) {
        const st = Object.assign(fresh(), s);
        if (s.fieldV === undefined) st.fieldV = 1; // salvataggi di prima dei cumuli nuovi
        st.fun = Object.assign(freshFun(), s.fun || {});
        st.surprise = Object.assign(freshSurprise(), s.surprise || {});
        return st;
      }
    }
  } catch {}
  return null;
}
export function saveLocal(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}
export function wipeLocal() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

// ---------- attrezzo ----------
export const tool = (s: State): Tool => TOOLS.find((t) => t.id === s.tool) || TOOLS[0];
export const hasPerk = (s: State, id: string) => s.perks.includes(id);
export const trackLv = (s: State, id: Track['id']) => s.tracks[id] || 0;
/** Statistiche effettive dell'attrezzo in mano con i potenziamenti. */
export function gear(s: State) {
  const t = tool(s);
  return {
    tier: t.tier as Tier,
    radius: t.radius * (1 + TRACKS[0].per * trackLv(s, 'raggio')) * (hasPerk(s, 'calamita') ? 1.3 : 1),
    flow: Math.round(t.flow * (1 + TRACKS[1].per * trackLv(s, 'flusso'))),
    pull: t.pull * (1 + TRACKS[1].per * trackLv(s, 'flusso')),
    speed: t.speed * (1 + TRACKS[2].per * trackLv(s, 'ruote')),
    bin: t.bin * (1 + TRACKS[3].per * trackLv(s, 'cestino')) * charBin(s),
  };
}
export const trackCost = (s: State, tr: Track) => tr.base * Math.pow(tr.growth, trackLv(s, tr.id)) * toolScale(s);
/** I potenziamenti costano in proporzione all'attrezzo: con la turbina un livello vale molto di più. */
const toolScale = (s: State) => Math.max(1, tool(s).cost / 30);
export function buyTrack(s: State, tr: Track) {
  const c = trackCost(s, tr);
  if (trackLv(s, tr.id) >= tr.max || s.kg < c) return false;
  s.kg -= c;
  s.tracks[tr.id] = trackLv(s, tr.id) + 1;
  return true;
}
export const abCostFor = (s: State, tr: AbTrack) => abCost(tr, abLv(s.ab, tr.id), toolScale(s));
/** Un livello in più a un potenziamento del Magnete o dell'Onda d'urto. */
export function buyAb(s: State, tr: AbTrack) {
  const lv = abLv(s.ab, tr.id), c = abCostFor(s, tr);
  if (lv >= tr.max || s.kg < c) return false;
  s.kg -= c;
  s.ab = { ...s.ab, [tr.id]: lv + 1 };
  return true;
}
export function buyTool(s: State, t: Tool) {
  if (s.tools.includes(t.id)) {
    s.tool = t.id;
    return true;
  }
  if (s.kg < t.cost) return false;
  s.kg -= t.cost;
  s.tools.push(t.id);
  s.tool = t.id;
  s.tracks = { raggio: 0, flusso: 0, ruote: 0, cestino: 0 }; // attrezzo nuovo, potenziamenti da rifare (costano in scala)
  return true;
}
// ---------- personaggi ----------
export type Char = { id: string; name: string; desc: string; cost: number };
export const CHARS: Char[] = [
  { id: 'bidino', name: 'Bidino', desc: 'Il robottino-secchio. Una ruota a palla, un occhio solo, tanta buona volontà.', cost: 0 },
  { id: 'cingo', name: 'Cingo', desc: 'Compattatore cingolato: va dappertutto, schiaccia tutto, non si lamenta mai. Bonus: +10% di cestino (compatta) e passa sopra agli ingombranti invece di sbatterci.', cost: 50000 },
];
/** Cingo compatta: +10% di capienza del cestino. */
export const charBin = (s: State) => (s.char === 'cingo' ? 1.1 : 1);
/** Cingo coi cingoli passa sopra agli ingombranti che non riesce ad aspirare. */
export const rollsOver = (s: State) => s.char === 'cingo';
/** Compra (se serve) e mette in campo un personaggio. */
export function pickChar(s: State, id: string) {
  const c = CHARS.find((x) => x.id === id)!;
  if (!s.chars.includes(id)) {
    if (s.kg < c.cost) return false;
    s.kg -= c.cost;
    s.chars.push(id);
  }
  s.char = id;
  return true;
}

export function buyPerk(s: State, id: string) {
  const p = PERKS.find((x) => x.id === id)!;
  if (hasPerk(s, id) || s.kg < p.cost) return false;
  s.kg -= p.cost;
  s.perks.push(id);
  return true;
}

// ---------- soldi ----------
/** Moltiplicatore temporaneo dei crediti: l'evento «Ora di punta» (src/events.ts) lo porta a 2. */
export const boost = { credits: 1 };
export const creditMult = (s: State) => (hasPerk(s, 'riciclo2') ? 2.5 : hasPerk(s, 'riciclo') ? 1.5 : 1) * boost.credits * prestigeMult(s.world); // × bonus dei mondi puliti
/** Rifiuto arrivato nel cestino di Bidino: conta per la pulizia, i crediti arrivano allo scarico. */
export function stash(s: State, kg: number) {
  s.total += kg;
  s.bin += kg;
}
/** Scarica fino a `kg` dal cestino: ritorna i crediti guadagnati. */
export function unload(s: State, kg: number) {
  const k = Math.min(kg, s.bin);
  const bonus = s.bin > 0 ? s.binBonus * (k / s.bin) : 0;
  s.bin -= k;
  s.binBonus -= bonus;
  if (s.bin < 1e-6) s.bin = s.binBonus = 0;
  const c = (k + bonus) * creditMult(s);
  s.kg += c;
  return c;
}
/** Kg raccolti dai robot: diventano subito crediti (col moltiplicatore del riciclo). */
export function earn(s: State, kg: number) {
  s.total += kg;
  s.kg += kg * creditMult(s);
}

// ---------- robot ----------
export const botCount = (s: State, id: string) => (s.bots[id] || []).reduce((a, b) => a + b, 0);
export const botsIn = (s: State, id: string, z: number) => (s.bots[id] || [])[z] || 0;
export const botCost = (s: State, b: Bot, n = 1) => {
  const c0 = b.base * Math.pow(BOT_GROWTH, botCount(s, b.id));
  return (c0 * (Math.pow(BOT_GROWTH, n) - 1)) / (BOT_GROWTH - 1);
};
export function buyBot(s: State, b: Bot, zone: number) {
  const c = botCost(s, b);
  if (s.kg < c) return false;
  s.kg -= c;
  const arr = (s.bots[b.id] ||= []);
  while (arr.length <= zone) arr.push(0);
  arr[zone]++;
  return true;
}
export const botMult = (s: State) => (hasPerk(s, 'officina') ? 1.5 : 1) * (hasPerk(s, 'officina2') ? 3 : 1) * prestigeMult(s.world); // × bonus dei mondi
// robot che crescono: più ne hai di un tipo, più quel tipo sale di livello (più grande, finiture, pezzi in più)
// e lavora un po' meglio. Livello 1 da 1 a 4 robot, poi 2 a 5, 3 a 15, 4 a 30, 5 a 60.
export const BOT_LEVELS = [5, 15, 30, 60];
export const BOT_LEVEL_BONUS = 0.1; // +10% di kg/s per livello oltre il primo
export const botLevel = (n: number) => 1 + BOT_LEVELS.filter((x) => n >= x).length;
/** Quanti robot di quel tipo servono per il prossimo livello (0 = livello massimo). */
export const botNextAt = (n: number) => BOT_LEVELS.find((x) => n < x) ?? 0;
export const botLevelMult = (s: State, id: string) => 1 + BOT_LEVEL_BONUS * (botLevel(botCount(s, id)) - 1);
export const botRate = (s: State, b: Bot) => b.rate * botMult(s) * botLevelMult(s, b.id);

/** Zona aperta? La 0 sì, le altre quando la precedente è pulita abbastanza. */
export function zoneOpen(f: Field, z: number): boolean {
  if (z <= 0) return true;
  return zoneOpen(f, z - 1) && f.zonePct(z - 1) >= ZONES[z].unlock;
}
export function zonesOpen(f: Field) {
  let n = 1;
  while (n < ZONES.length && zoneOpen(f, n)) n++;
  return n;
}

/**
 * Chi lavora dove: per ogni tipo di robot e zona, kg/s e forza. Se una zona non ha più nulla che quel robot
 * possa aspirare, i suoi robot passano alla prossima zona aperta che ne ha (così non restano mai fermi).
 */
export type Crew = { zone: number; bot: Bot; n: number; rate: number }[];
export function crews(s: State, f: Field): Crew {
  const out: Crew = [];
  const open = zonesOpen(f);
  for (const b of BOTS) {
    const arr = s.bots[b.id] || [];
    arr.forEach((n, z) => {
      if (!n) return;
      let zz = z;
      while (zz < open && f.zoneLeft(zz, b.tier) < 0.01) zz++;
      if (zz >= open) {
        // tutto pulito fin dove si può: cerca indietro
        zz = z;
        while (zz >= 0 && f.zoneLeft(zz, b.tier) < 0.01) zz--;
        if (zz < 0) return;
      }
      out.push({ zone: zz, bot: b, n, rate: botRate(s, b) * n });
    });
  }
  return out;
}
export const autoRate = (s: State, f: Field) => crews(s, f).reduce((a, c) => a + c.rate, 0);
export const offlineRate = (s: State) => (hasPerk(s, 'notte') ? 1 : OFFLINE_RATE);

/**
 * Lavoro dei robot per `seconds` (gioco chiuso o robot lontani): toglie dal mondo in ordine di macchie.
 * Ritorna kg totali; onItem per gli effetti. A tratti, così se una zona finisce i robot passano alla successiva.
 */
export function work(s: State, f: Field, seconds: number, factor = 1, onItem?: Parameters<Field['sweep']>[3], skipZone = -1) {
  let got = 0, t = seconds;
  while (t > 0) {
    const step = Math.min(t, 300);
    const cr = crews(s, f);
    if (!cr.length) break;
    let stepGot = 0;
    for (const c of cr) {
      if (c.zone === skipZone) continue;
      stepGot += f.sweep(c.zone, c.rate * step * factor, c.bot.tier, onItem);
    }
    got += stepGot;
    t -= step;
    if (stepGot <= 0 && cr.every((c) => c.zone !== skipZone)) break;
  }
  if (got > 0) earn(s, got);
  return got;
}

export function catchUpSeconds(seconds: number) {
  return Math.max(0, Math.min(seconds, OFFLINE_CAP));
}

/** Stato pronto da salvare (bitset incluso). */
export function snapshot(s: State, f: Field): State {
  s.field = f.encode();
  s.saved = Date.now();
  return s;
}
