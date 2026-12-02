// Confronti con il mondo vero: "hai pulito quanto il Brasile butta in un'ora".
// Rifiuti urbani prodotti in un anno, in tonnellate.
// Fonti: World Bank, What a Waste 2.0 (2018), dataset per paese (anni di riferimento 2012-2017, CC BY 4.0);
// Italia: ISPRA, Rapporto Rifiuti Urbani 2025 (dati 2024: 29,9 milioni di t); mondo: What a Waste 2.0 (2,01 miliardi di t, 2016).
// Persona: media italiana ~507 kg/anno (29,9 Mt / 59 milioni di abitanti).

type Place = { name: string; t: number; art: string }; // art: "il", "la", "l'", "" (per "come il Brasile")
export const PLACES: Place[] = [
  { name: 'il mondo intero', t: 2.01e9, art: '' },
  { name: 'Cina', t: 395_081_376, art: 'la' },
  { name: 'Stati Uniti', t: 265_224_528, art: 'gli' },
  { name: 'India', t: 189_750_000, art: "l'" },
  { name: 'Brasile', t: 79_069_584, art: 'il' },
  { name: 'Indonesia', t: 65_200_000, art: "l'" },
  { name: 'Russia', t: 60_000_000, art: 'la' },
  { name: 'Messico', t: 53_100_000, art: 'il' },
  { name: 'Germania', t: 50_627_876, art: 'la' },
  { name: 'Giappone', t: 42_720_000, art: 'il' },
  { name: 'Francia', t: 36_748_820, art: 'la' },
  { name: 'Regno Unito', t: 30_771_140, art: 'il' },
  { name: 'Italia', t: 29_900_000, art: "l'" },
  { name: 'Nigeria', t: 27_614_830, art: 'la' },
  { name: 'Spagna', t: 22_408_548, art: 'la' },
  { name: 'Argentina', t: 17_910_550, art: "l'" },
  { name: 'Colombia', t: 12_150_120, art: 'la' },
  { name: 'Perù', t: 8_356_711, art: 'il' },
  { name: 'Svizzera', t: 6_079_556, art: 'la' },
  { name: 'Grecia', t: 5_615_352, art: 'la' },
  { name: 'Portogallo', t: 5_268_211, art: 'il' },
  { name: 'Lussemburgo', t: 490_338, art: 'il' },
  { name: 'Malta', t: 348_841, art: '' },
  { name: 'Islanda', t: 225_270, art: "l'" },
  { name: 'Principato di Monaco', t: 46_000, art: 'il' },
  { name: 'Andorra', t: 43_000, art: '' },
  { name: 'Liechtenstein', t: 32_382, art: 'il' },
  { name: 'San Marino', t: 17_175, art: '' },
];
const PERSON_T = 0.507; // un italiano in un anno
const YEAR = 365.25 * 24 * 3600;

const UNITS: [number, string, string][] = [
  [60, 'minuto', 'minuti'],
  [3600, 'ora', 'ore'],
  [86400, 'giorno', 'giorni'],
  [7 * 86400, 'settimana', 'settimane'],
  [YEAR / 12, 'mese', 'mesi'],
  [YEAR, 'anno', 'anni'],
];
const ONE: Record<string, string> = { minuto: 'un minuto', ora: "un'ora", giorno: 'un giorno', settimana: 'una settimana', mese: 'un mese', anno: 'un anno' };

/** Durata leggibile: "un'ora", "3 giorni", "mezz'ora"… e quanto è "tonda" (0 = perfetta). */
function human(sec: number): { text: string; off: number } {
  let best = { text: '', off: 9 };
  for (const [s, one, many] of UNITS) {
    const v = sec / s;
    if (v < 0.45 || v > 59) continue;
    let text: string, r: number;
    if (v < 0.75) {
      if (one !== 'ora' && one !== 'minuto' && one !== 'giorno') continue;
      text = one === 'ora' ? "mezz'ora" : one === 'minuto' ? 'mezzo minuto' : 'mezza giornata';
      r = 0.5;
    } else if (v < 1.5) {
      text = ONE[one];
      r = 1;
    } else {
      r = Math.round(v);
      text = `${r} ${many}`;
    }
    const off = Math.abs(Math.log(v / r)) + (r === 1 ? 0 : r === 0.5 ? 0.05 : 0.08 + Math.log10(r) * 0.04);
    if (off < best.off) best = { text, off };
  }
  return best;
}

/** Posti che tutti conoscono: a parità di "rotondità" vincono loro. */
const FAMOUS = new Set(['Italia', 'Brasile', 'Colombia', 'Stati Uniti', 'Cina', 'il mondo intero', 'Germania', 'Francia', 'Spagna', 'Giappone', 'India', 'Messico', 'Argentina', 'San Marino', 'Principato di Monaco', 'Svizzera']);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const who = (p: Place) => (p.art === '' ? p.name : p.art.endsWith("'") ? p.art + p.name : `${p.art} ${p.name}`);

/**
 * Frasi di confronto per `tons` tonnellate raccolte (la migliore prima). `avoid`: posti già usati (varietà).
 * Es. 10.000 t: "Come il Brasile in un'ora".
 */
export function comparisons(tons: number, avoid: string[] = []): string[] {
  const out: { s: string; off: number }[] = [];
  for (const p of PLACES) {
    const h = human((tons / p.t) * YEAR);
    if (h.text) out.push({ s: `Come ${who(p)} in ${h.text}`, off: h.off - (FAMOUS.has(p.name) ? 0.25 : 0) + (avoid.includes(p.name) ? 0.3 : 0) });
  }
  // una persona: utile all'inizio
  const ph = human((tons / PERSON_T) * YEAR);
  if (ph.text && tons < 20) out.push({ s: `Quanto butta un italiano in ${ph.text}`, off: ph.off });
  const people = Math.round(tons / PERSON_T);
  if (people >= 2) out.push({ s: `La spazzatura di un anno di ${people.toLocaleString('it-IT')} italiani`, off: 0.35 });
  out.sort((a, b) => a.off - b.off);
  // un posto una volta sola
  const seen = new Set<string>();
  for (let i = out.length - 1; i >= 0; i--) {
    const k = out[i].s.replace(/ in .*/, '');
    if (seen.has(k)) out.splice(i, 1);
  }
  for (const o of out) seen.add(o.s.replace(/ in .*/, ''));
  return out.slice(0, 3).map((x) => cap(x.s));
}

/** Nome del posto in una frase (per `avoid`). */
export const placeOf = (phrase: string) => PLACES.find((p) => phrase.includes(p.name))?.name ?? '';

/** Soglie (tonnellate raccolte in tutto) a cui il gioco festeggia con un confronto. */
export const CMP_STEPS = [0.1, 0.5, 1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2000, 4000, 6000, 8000, 10000, 20000, 50000];
