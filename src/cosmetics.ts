// Stile dei personaggi: cappelli, vernici, scie. Solo dati e regole (niente three): i modelli sono in
// src/models/accessories.ts, le scie in src/trail.ts, la scheda "Stile" dello shop in src/styleShop.ts.
// Si sbloccano coi livelli, coi trofei, coi rifiuti d'oro trovati, oppure si comprano coi crediti.
// Lo stile è condiviso fra Bidino e Cingo (i cappelli calzano a tutti e due).
import { TROPHIES, type Fun } from './fun';

export type Slot = 'hat' | 'paint' | 'trail';
export type Unlock =
  | { t: 'free' }
  | { t: 'buy'; kg: number }
  | { t: 'level'; n: number }
  | { t: 'trophy'; id: string }
  | { t: 'gold'; n: number };
export type Cosmetic = { id: string; slot: Slot; name: string; desc: string; unlock: Unlock };

/** Nel salvataggio: cosa è indossato, cosa è stato comprato, quali sblocchi sono già stati festeggiati. */
export type Style = { hat: string; paint: string; trail: string; owned: string[]; seen: string[] };
export const freshStyle = (): Style => ({ hat: '', paint: 'base', trail: '', owned: [], seen: [] });

export const HATS: Cosmetic[] = [
  { id: 'cappellino', slot: 'hat', name: 'Cappellino', desc: 'Visiera rossa, bottoncino in cima. Netturbino in pausa caffè.', unlock: { t: 'level', n: 3 } },
  { id: 'elmetto', slot: 'hat', name: 'Elmetto da cantiere', desc: 'Arancione, con la lucina. Sicurezza prima di tutto.', unlock: { t: 'trophy', id: 'scarico10' } },
  { id: 'cuffie', slot: 'hat', name: 'Cuffie', desc: 'Per aspirare a tempo di musica.', unlock: { t: 'trophy', id: 'combo25' } },
  { id: 'cuoco', slot: 'hat', name: 'Cappello da cuoco', desc: 'Oggi lo chef consiglia: lattine al vapore.', unlock: { t: 'buy', kg: 1500 } },
  { id: 'elica', slot: 'hat', name: 'Berretto con elica', desc: 'Gira più forte quando corri. Non vola (ancora).', unlock: { t: 'buy', kg: 20000 } },
  { id: 'corona', slot: 'hat', name: 'Corona', desc: 'Il re dei rifiuti d’oro.', unlock: { t: 'gold', n: 10 } },
  { id: 'cilindro', slot: 'hat', name: 'Cilindro', desc: 'Elegante anche in discarica.', unlock: { t: 'level', n: 12 } },
  { id: 'vichingo', slot: 'hat', name: 'Elmo vichingo', desc: 'Corna lucide, conquista la costa.', unlock: { t: 'buy', kg: 300000 } },
];
export const PAINTS: Cosmetic[] = [
  { id: 'base', slot: 'paint', name: 'Originale', desc: 'La vernice di fabbrica.', unlock: { t: 'free' } },
  { id: 'ciliegia', slot: 'paint', name: 'Rosso ciliegia', desc: 'Lucido come una macchina nuova.', unlock: { t: 'buy', kg: 800 } },
  { id: 'notte', slot: 'paint', name: 'Blu notte', desc: 'Blu profondo con le venature viola.', unlock: { t: 'level', n: 6 } },
  { id: 'mimetica', slot: 'paint', name: 'Mimetica', desc: 'Per nascondersi tra i sacchi (non funziona).', unlock: { t: 'trophy', id: 'robot25' } },
  { id: 'corsa', slot: 'paint', name: 'Strisce da corsa', desc: 'Bianco con due strisce blu: +0 km/h, ma sembra di più.', unlock: { t: 'buy', kg: 40000 } },
  { id: 'oro', slot: 'paint', name: 'Oro', desc: 'Tutto d’oro, per chi i rifiuti d’oro li prende tutti.', unlock: { t: 'gold', n: 25 } },
  { id: 'cromo', slot: 'paint', name: 'Cromato', desc: 'Specchio a rotelle.', unlock: { t: 'level', n: 16 } },
];
export const TRAILS: Cosmetic[] = [
  { id: 'scintille', slot: 'trail', name: 'Scintille', desc: 'Stelline che restano dietro quando corri.', unlock: { t: 'level', n: 4 } },
  { id: 'bolle', slot: 'trail', name: 'Bolle di sapone', desc: 'Pulito che più pulito non si può.', unlock: { t: 'buy', kg: 5000 } },
  { id: 'foglie', slot: 'trail', name: 'Foglie', desc: 'Dove passi tu torna la primavera.', unlock: { t: 'trophy', id: 'zona3' } },
  { id: 'arcobaleno', slot: 'trail', name: 'Arcobaleno', desc: 'Una scia di tutti i colori.', unlock: { t: 'trophy', id: 'combo80' } },
];
export const COSMETICS: Cosmetic[] = [...HATS, ...PAINTS, ...TRAILS];
export const cosmetic = (id: string) => COSMETICS.find((c) => c.id === id);

/** Stile dal salvataggio, coi campi mancanti (salvataggi vecchi o parziali) presi dai default. */
export function styleOf(s: { style?: Partial<Style> }): Style {
  const d = freshStyle() as Record<string, unknown>;
  const st = (s.style ||= {}) as Record<string, unknown>;
  for (const k in d) if (st[k] === undefined || typeof st[k] !== typeof d[k]) st[k] = d[k]; // sempre lo stesso oggetto
  return st as Style;
}

/** Condizione soddisfatta (senza contare l'acquisto). */
function earned(fun: Fun, u: Unlock) {
  switch (u.t) {
    case 'free':
      return true;
    case 'level':
      return fun.level >= u.n;
    case 'trophy':
      return fun.trophies.includes(u.id);
    case 'gold':
      return fun.golden >= u.n;
    default:
      return false;
  }
}
export function isUnlocked(s: { style?: Partial<Style>; fun: Fun }, c: Cosmetic) {
  return earned(s.fun, c.unlock) || styleOf(s).owned.includes(c.id);
}
/** Come si sblocca, in breve (per le righe bloccate dello shop). */
export function unlockText(c: Cosmetic) {
  const u = c.unlock;
  switch (u.t) {
    case 'level':
      return `Raggiungi il livello ${u.n}`;
    case 'trophy':
      return `Trofeo «${TROPHIES.find((t) => t.id === u.id)?.name ?? u.id}»`;
    case 'gold':
      return `Trova ${u.n} rifiuti d’oro`;
    case 'buy':
      return 'Si compra';
    default:
      return '';
  }
}
/** Avanzamento verso lo sblocco (0..1), per la barretta; null se non ha senso. */
export function unlockProgress(fun: Fun, c: Cosmetic): string | null {
  const u = c.unlock;
  if (u.t === 'level') return `livello ${Math.min(fun.level, u.n)}/${u.n}`;
  if (u.t === 'gold') return `oro ${Math.min(fun.golden, u.n)}/${u.n}`;
  return null;
}
export const price = (c: Cosmetic) => (c.unlock.t === 'buy' ? c.unlock.kg : 0);

/** Compra un oggetto (solo quelli in vendita). */
export function buyCosmetic(s: { style?: Partial<Style>; fun: Fun; kg: number }, c: Cosmetic) {
  const st = styleOf(s);
  if (isUnlocked(s, c) || c.unlock.t !== 'buy' || s.kg < c.unlock.kg) return false;
  s.kg -= c.unlock.kg;
  st.owned.push(c.id);
  st.seen.push(c.id);
  return true;
}
export const equipped = (st: Style, c: Cosmetic) => (c.slot === 'hat' ? st.hat : c.slot === 'paint' ? st.paint : st.trail) === c.id;
/** Indossa (o toglie, se è già addosso: il cappello va via, la vernice torna originale, la scia si spegne). */
export function toggleCosmetic(s: { style?: Partial<Style>; fun: Fun }, c: Cosmetic) {
  const st = styleOf(s);
  if (!isUnlocked(s, c)) return false;
  const on = equipped(st, c);
  if (c.slot === 'hat') st.hat = on ? '' : c.id;
  else if (c.slot === 'paint') st.paint = on ? 'base' : c.id;
  else st.trail = on ? '' : c.id;
  return true;
}
/**
 * Sblocchi appena guadagnati (livello, trofeo, oro) da festeggiare: li segna come visti. `silent` al primo avvio
 * di un salvataggio vecchio, per non annunciare tutto insieme.
 */
export function newUnlocks(s: { style?: Partial<Style>; fun: Fun }, silent = false): Cosmetic[] {
  const st = styleOf(s);
  const out: Cosmetic[] = [];
  for (const c of COSMETICS) {
    if (c.unlock.t === 'free' || c.unlock.t === 'buy' || st.seen.includes(c.id) || !earned(s.fun, c.unlock)) continue;
    st.seen.push(c.id);
    if (!silent) out.push(c);
  }
  return out;
}
