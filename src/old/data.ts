// Contenuti di gioco: automazioni, potenziamenti, regioni. Tutte le quantità sono in kg.

export type Gen = { id: string; name: string; desc: string; base: number; rate: number };

/** Automazioni: raccolgono da sole, anche a gioco chiuso. Costo = base * 1.15^posseduti. */
export const GENS: Gen[] = [
  { id: 'mini', name: 'Bidini', desc: 'Piccoli robot aiutanti, un sacchetto alla volta.', base: 15, rate: 0.1 },
  { id: 'aspira', name: 'Aspiratutto', desc: 'Aspirapolvere da giardino, molto truccati.', base: 110, rate: 1 },
  { id: 'carrello', name: 'Carrelli', desc: 'I Bidini li trainano pieni di cubi riciclati.', base: 1200, rate: 8 },
  { id: 'compatta', name: 'Compattatori', desc: 'Schiacciano tutto in cubi ordinati.', base: 13000, rate: 47 },
  { id: 'camion', name: 'Camion verdi', desc: 'Girano la zona e caricano tonnellate.', base: 150000, rate: 260 },
  { id: 'nastro', name: 'Nastri trasportatori', desc: 'Chilometri di nastri verso il riciclo.', base: 1.8e6, rate: 1400 },
  { id: 'fabbrica', name: 'Fabbriche di riciclo', desc: 'Le vecchie fabbriche, convertite.', base: 2.4e7, rate: 7800 },
  { id: 'droni', name: 'Sciami di droni', desc: 'Migliaia di droni che raccolgono dall’alto.', base: 3.3e8, rate: 44000 },
  { id: 'treno', name: 'Treni spazzini', desc: 'Intere linee ferroviarie al servizio della pulizia.', base: 5e9, rate: 2.6e5 },
  { id: 'citta', name: 'Città-robot', desc: 'Città che camminano e riciclano tutto ciò che toccano.', base: 8e10, rate: 1.6e6 },
];
export const GROWTH = 1.15;

export type Stage = { name: string; kg: number; blurb: string };

/** Regioni da far rinascere, una dopo l'altra. Ogni regione rinata dà +50% a tutta la raccolta. */
export const STAGES: Stage[] = [
  { name: 'Il cortile', kg: 400, blurb: 'Un fazzoletto di terra attorno al rifugio di Bidino.' },
  { name: 'La discarica', kg: 3e4, blurb: 'Montagne di plastica, ferro e vestiti a perdita d’occhio.' },
  { name: 'La periferia', kg: 2e6, blurb: 'Capannoni vuoti, strade sepolte, fabbriche che fumano ancora.' },
  { name: 'La valle', kg: 6e8, blurb: 'Sotto la plastica scorre ancora un fiume.' },
  { name: 'La pianura', kg: 1.5e11, blurb: 'Una distesa infinita di rifiuti fino all’orizzonte.' },
  { name: 'La costa', kg: 2.5e13, blurb: 'La terra finisce. Il mare è pieno di isole di plastica.' },
];
export const STAGE_BONUS = 0.5;
export const BOAT_COST = 1e14;

export type UpKind =
  | { t: 'gen'; gen: string; mult: number }
  | { t: 'tap'; mult: number }
  | { t: 'tapPct'; pct: number }
  | { t: 'global'; pct: number }
  | { t: 'treasureFreq' }
  | { t: 'treasureValue' }
  | { t: 'offline' };

export type Up = { id: string; name: string; desc: string; cost: number; kind: UpKind; req: { gen?: string; count?: number; total?: number } };

const TIERS = [
  { count: 1, mult: 10, name: 'Olio nei bulloni' },
  { count: 5, mult: 50, name: 'Batterie nuove' },
  { count: 25, mult: 500, name: 'Ruote grosse' },
  { count: 50, mult: 5e4, name: 'Turbo' },
  { count: 100, mult: 5e6, name: 'Doppio turno' },
  { count: 150, mult: 5e8, name: 'Mente di sciame' },
  { count: 200, mult: 5e10, name: 'Leggenda' },
];

export const UPS: Up[] = [
  { id: 'guanti', name: 'Guanti da lavoro', desc: 'Ogni tocco raccoglie il doppio.', cost: 30, kind: { t: 'tap', mult: 2 }, req: { total: 10 } },
  { id: 'pinza', name: 'Pinza lunga', desc: 'Ogni tocco raccoglie il doppio.', cost: 400, kind: { t: 'tap', mult: 2 }, req: { total: 150 } },
  { id: 'sacco', name: 'Sacco gigante', desc: 'Ogni tocco raccoglie il triplo.', cost: 6000, kind: { t: 'tap', mult: 3 }, req: { total: 2000 } },
  { id: 'tocco1', name: 'Occhio allenato', desc: 'Ogni tocco vale anche il 3% della raccolta al secondo.', cost: 8e4, kind: { t: 'tapPct', pct: 0.03 }, req: { total: 3e4 } },
  { id: 'tocco2', name: 'Riflessi da robot', desc: 'Ogni tocco vale un altro 5% della raccolta al secondo.', cost: 6e6, kind: { t: 'tapPct', pct: 0.05 }, req: { total: 2e6 } },
  { id: 'tocco3', name: 'Tocco della natura', desc: 'Ogni tocco vale un altro 8% della raccolta al secondo.', cost: 5e8, kind: { t: 'tapPct', pct: 0.08 }, req: { total: 2e8 } },
  { id: 'tocco4', name: 'Mano verde', desc: 'Ogni tocco vale un altro 12% della raccolta al secondo.', cost: 4e10, kind: { t: 'tapPct', pct: 0.12 }, req: { total: 1.5e10 } },
  { id: 'sole1', name: 'Pannelli solari', desc: 'Bidino si ricarica al sole: tutta la raccolta +20%.', cost: 5000, kind: { t: 'global', pct: 0.2 }, req: { total: 1500 } },
  { id: 'sole2', name: 'Pale eoliche', desc: 'Tutta la raccolta +20%.', cost: 4e5, kind: { t: 'global', pct: 0.2 }, req: { total: 1e5 } },
  { id: 'sole3', name: 'Batterie al sale', desc: 'Tutta la raccolta +25%.', cost: 3e7, kind: { t: 'global', pct: 0.25 }, req: { total: 1e7 } },
  { id: 'sole4', name: 'Rete intelligente', desc: 'Tutta la raccolta +30%.', cost: 2e9, kind: { t: 'global', pct: 0.3 }, req: { total: 8e8 } },
  { id: 'sole5', name: 'Centrale geotermica', desc: 'Tutta la raccolta +40%.', cost: 1.5e11, kind: { t: 'global', pct: 0.4 }, req: { total: 5e10 } },
  { id: 'tesoro1', name: 'Fiuto per i tesori', desc: 'I tesori tra i rifiuti spuntano il doppio delle volte.', cost: 2e4, kind: { t: 'treasureFreq' }, req: { total: 5000 } },
  { id: 'tesoro2', name: 'Metal detector', desc: 'I tesori valgono il doppio.', cost: 2e6, kind: { t: 'treasureValue' }, req: { total: 5e5 } },
  { id: 'notte', name: 'Turni di notte', desc: 'A gioco chiuso gli aiutanti lavorano al 100% invece del 60%.', cost: 1e5, kind: { t: 'offline' }, req: { total: 3e4 } },
];
for (const g of GENS) {
  TIERS.forEach((t, i) =>
    UPS.push({
      id: `${g.id}-${i}`,
      name: `${g.name}: ${t.name}`,
      desc: `La raccolta dei ${g.name} raddoppia.`,
      cost: g.base * t.mult,
      kind: { t: 'gen', gen: g.id, mult: 2 },
      req: { gen: g.id, count: t.count },
    }),
  );
}
