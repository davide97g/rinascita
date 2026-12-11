// Trash-Me: contenuti ed economia. Quantità in kg; i kg raccolti sono anche la moneta dello shop.

/** Forza minima per aspirare un rifiuto: 0 polvere e briciole, 1 lattine … 6 container. */
export type Tier = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type TrashKind = {
  id: string;
  name: string; // come appare nel gioco ("Distributore Moca Mola")
  tier: Tier;
  kg: number;
  size: number; // raggio d'ingombro in metri (spaziatura, presa)
  w: [number, number, number, number, number, number]; // peso di comparsa per zona 0..5
};

/** Materiale di un rifiuto: decide il suono quando si stacca e quando entra nel bocchettone. */
export type Mat = 'metal' | 'plastic' | 'crinkle' | 'glass' | 'paper' | 'soft' | 'rubber' | 'tech';
export const MAT: Record<string, Mat> = {
  polvere: 'soft', briciole: 'crinkle', mozzicone: 'paper', tappo: 'metal', caramella: 'crinkle', foglia: 'paper', cicca: 'rubber',
  lattina: 'metal', lattina2: 'metal', bottiglia: 'plastic', bottiglia2: 'plastic', patatine: 'crinkle', bicchiere: 'plastic',
  pizza: 'paper', prongles: 'paper', nutolla: 'glass', pacco: 'paper', sacco: 'soft', scarpa: 'soft',
  gomma: 'rubber', cassa: 'glass', sedia: 'plastic', microonde: 'tech', cono: 'plastic', monopattino: 'metal',
  frigo: 'tech', lavatrice: 'tech', tv: 'tech', divano: 'soft', distributore: 'tech',
  cassonetto: 'metal', auto: 'metal', furgone: 'metal', container: 'metal', insegna: 'tech',
  bici: 'metal', materasso: 'soft', carrello: 'metal', valigia: 'plastic', vernice: 'metal', ventilatore: 'plastic',
  lavastoviglie: 'tech', armadio: 'paper', vespina: 'metal', condizionatore: 'tech', pianoforte: 'paper',
  ape: 'metal', barca: 'paper', cabina: 'glass', trattore: 'metal',
  autobus: 'metal', vagone: 'metal', escavatore: 'metal',
};

// Marchi finti (parodie): il nome sull'etichetta del modello. Mai loghi veri.
export const TRASH: TrashKind[] = [
  // tier 0: minuzie del cortile (strato a parte in field.ts, w = peso fra le minuzie per zona; oltre la discarica non ce ne sono)
  { id: 'polvere', name: 'Batuffolo di polvere', tier: 0, kg: 0.003, size: 0.05, w: [10, 6, 0, 0, 0, 0] },
  { id: 'briciole', name: 'Briciole di cracker', tier: 0, kg: 0.002, size: 0.05, w: [8, 4, 0, 0, 0, 0] },
  { id: 'mozzicone', name: 'Mozzicone', tier: 0, kg: 0.002, size: 0.04, w: [7, 9, 0, 0, 0, 0] },
  { id: 'tappo', name: 'Tappo a corona', tier: 0, kg: 0.004, size: 0.03, w: [6, 7, 0, 0, 0, 0] },
  { id: 'caramella', name: 'Carta di caramella', tier: 0, kg: 0.002, size: 0.04, w: [6, 5, 0, 0, 0, 0] },
  { id: 'foglia', name: 'Foglia secca', tier: 0, kg: 0.003, size: 0.05, w: [9, 5, 0, 0, 0, 0] },
  { id: 'cicca', name: 'Gomma da masticare', tier: 0, kg: 0.002, size: 0.025, w: [4, 4, 0, 0, 0, 0] },
  // tier 1: minuzie
  { id: 'lattina', name: 'Lattina Moca Mola', tier: 1, kg: 0.02, size: 0.12, w: [10, 8, 6, 5, 4, 3] },
  { id: 'lattina2', name: 'Lattina Red Bue', tier: 1, kg: 0.02, size: 0.12, w: [6, 6, 5, 4, 3, 3] },
  { id: 'bottiglia', name: 'Bottiglia Moca Mola', tier: 1, kg: 0.05, size: 0.2, w: [9, 8, 6, 5, 4, 5] },
  { id: 'bottiglia2', name: "Acqua Sant'Anza", tier: 1, kg: 0.03, size: 0.18, w: [6, 6, 5, 4, 4, 6] },
  { id: 'patatine', name: "Patatine Loy's", tier: 1, kg: 0.02, size: 0.16, w: [7, 6, 5, 3, 3, 2] },
  { id: 'bicchiere', name: 'Bibitone McDonaldo', tier: 1, kg: 0.03, size: 0.12, w: [6, 6, 5, 4, 3, 3] },
  // tier 2: piccoli
  { id: 'pizza', name: 'Cartone Pizza Bella', tier: 2, kg: 0.3, size: 0.3, w: [3, 5, 5, 4, 3, 2] },
  { id: 'prongles', name: 'Tubo Prongles', tier: 2, kg: 0.2, size: 0.15, w: [3, 4, 4, 3, 2, 2] },
  { id: 'nutolla', name: 'Barattolo Nutolla', tier: 2, kg: 0.4, size: 0.12, w: [2, 3, 3, 3, 2, 2] },
  { id: 'pacco', name: 'Pacco Amazzone', tier: 2, kg: 1, size: 0.35, w: [2, 5, 6, 5, 4, 3] },
  { id: 'sacco', name: 'Sacco nero', tier: 2, kg: 2.5, size: 0.4, w: [2, 6, 6, 6, 5, 4] },
  { id: 'scarpa', name: 'Scarpa Naik', tier: 2, kg: 0.8, size: 0.2, w: [1, 3, 3, 3, 2, 3] },
  // tier 3: medi
  { id: 'gomma', name: 'Gomma Pirello', tier: 3, kg: 9, size: 0.45, w: [0, 1.8, 2.4, 3, 3, 1.8] },
  { id: 'cassa', name: 'Cassa Perone', tier: 3, kg: 6, size: 0.35, w: [0, 1.2, 1.8, 1.8, 1.8, 1.2] },
  { id: 'sedia', name: 'Sedia di plastica', tier: 3, kg: 3, size: 0.45, w: [0, 1.2, 1.8, 1.8, 1.8, 1.8] },
  { id: 'microonde', name: 'Microonde Whirlpaul', tier: 3, kg: 12, size: 0.35, w: [0, 0.6, 1.2, 1.8, 1.8, 1.2] },
  { id: 'cono', name: 'Cono stradale', tier: 3, kg: 3, size: 0.25, w: [0, 0.6, 1.8, 1.8, 1.2, 0.6] },
  { id: 'monopattino', name: 'Monopattino Lame', tier: 3, kg: 12, size: 0.6, w: [0, 0.6, 1.2, 1.2, 1.2, 0.6] },
  { id: 'bici', name: 'Bici Bianchetti', tier: 3, kg: 9, size: 0.85, w: [0, 0.8, 1.3, 1.4, 1.3, 0.7] },
  { id: 'materasso', name: 'Materasso Permaflop', tier: 3, kg: 12, size: 0.95, w: [0, 0.7, 1.2, 1.4, 1.3, 0.8] },
  { id: 'carrello', name: 'Carrello Essebunga', tier: 3, kg: 12, size: 0.55, w: [0, 0.7, 1.2, 1.3, 1.1, 0.6] },
  { id: 'valigia', name: 'Valigia Samsorite', tier: 3, kg: 4, size: 0.5, w: [0, 0.5, 0.9, 1.1, 1.3, 1.4] },
  { id: 'vernice', name: 'Secchio Bolfix', tier: 3, kg: 5, size: 0.4, w: [0, 0.7, 1.2, 1.3, 1.1, 0.6] },
  { id: 'ventilatore', name: 'Ventilatore Imetto', tier: 3, kg: 4, size: 0.35, w: [0, 0.6, 1, 1.1, 1.1, 0.7] },
  // tier 4: ingombranti
  { id: 'frigo', name: 'Frigo Smog', tier: 4, kg: 60, size: 0.6, w: [0, 0, 1.4, 2.1, 2.1, 1.4] },
  { id: 'lavatrice', name: 'Lavatrice Candi', tier: 4, kg: 70, size: 0.5, w: [0, 0, 1.4, 2.1, 2.1, 1.4] },
  { id: 'tv', name: 'TV Samsang', tier: 4, kg: 25, size: 0.8, w: [0, 0, 1.4, 1.4, 1.4, 1.4] },
  { id: 'divano', name: 'Divano IKAE', tier: 4, kg: 80, size: 1.1, w: [0, 0, 0.7, 1.4, 1.4, 1.4] },
  { id: 'distributore', name: 'Distributore Moca Mola', tier: 4, kg: 150, size: 0.7, w: [0, 0, 0.7, 1.4, 1.4, 1.4] },
  { id: 'lavastoviglie', name: 'Lavastoviglie Bosh', tier: 4, kg: 45, size: 0.6, w: [0, 0, 0.6, 0.9, 0.9, 0.7] },
  { id: 'armadio', name: 'Armadio IKAE', tier: 4, kg: 70, size: 0.8, w: [0, 0, 0.6, 0.9, 0.9, 0.7] },
  { id: 'vespina', name: 'Vespina Piaggiola', tier: 4, kg: 95, size: 0.95, w: [0, 0, 0.4, 0.7, 0.7, 0.7] },
  { id: 'condizionatore', name: 'Condizionatore Daikon', tier: 4, kg: 40, size: 0.55, w: [0, 0, 0.6, 0.8, 0.8, 0.65] },
  { id: 'pianoforte', name: 'Pianoforte Fazzoletti', tier: 4, kg: 200, size: 0.75, w: [0, 0, 0.2, 0.3, 0.3, 0.25] },
  // tier 5: enormi
  { id: 'cassonetto', name: 'Cassonetto', tier: 5, kg: 250, size: 1.1, w: [0, 0, 0, 1.5, 2, 2] },
  { id: 'auto', name: 'Fiot Pando', tier: 5, kg: 900, size: 1.9, w: [0, 0, 0, 1, 1.5, 1.5] },
  { id: 'furgone', name: 'Furgone DHM', tier: 5, kg: 1800, size: 2.6, w: [0, 0, 0, 0.6, 1, 1] },
  { id: 'ape', name: 'Ape Piaggiola', tier: 5, kg: 420, size: 1.4, w: [0, 0, 0, 0.6, 0.7, 0.6] },
  { id: 'barca', name: 'Motoscafo Rivva', tier: 5, kg: 1200, size: 2.8, w: [0, 0, 0, 0.1, 0.3, 0.5] },
  { id: 'cabina', name: 'Cabina Telecomo', tier: 5, kg: 350, size: 1.2, w: [0, 0, 0, 0.6, 0.6, 0.4] },
  { id: 'trattore', name: 'Trattore Lambroghino', tier: 5, kg: 1900, size: 1.9, w: [0, 0, 0, 0.35, 0.4, 0.25] },
  // tier 6: colossali
  { id: 'container', name: 'Container Marsk', tier: 6, kg: 3800, size: 6, w: [0, 0, 0, 0, 0.35, 0.6] },
  { id: 'insegna', name: 'Insegna McDonaldo', tier: 6, kg: 2200, size: 4, w: [0, 0, 0, 0, 0.2, 0.3] },
  { id: 'autobus', name: 'Autobus Iveko', tier: 6, kg: 5000, size: 6.3, w: [0, 0, 0, 0, 0.08, 0.1] },
  { id: 'vagone', name: 'Vagone Trenitaglia', tier: 6, kg: 6000, size: 8, w: [0, 0, 0, 0, 0.04, 0.1] },
  { id: 'escavatore', name: 'Escavatore Kaputtpillar', tier: 6, kg: 3500, size: 3.3, w: [0, 0, 0, 0, 0.1, 0.1] },
];
export const TRASH_BY_ID = Object.fromEntries(TRASH.map((t, i) => [t.id, i]));

/** Zone: anelli attorno al rifugio, sempre più grandi e sporchi. r = raggio esterno in metri. */
export type Zone = { name: string; r: number; density: number; unlock: number; blurb: string };
export const ZONES: Zone[] = [
  { name: 'Il cortile', r: 45, density: 1.0, unlock: 0, blurb: 'Il fazzoletto di terra attorno al rifugio di Bidino.' },
  { name: 'La discarica', r: 140, density: 0.95, unlock: 0.5, blurb: 'Montagne di sacchi e lattine a perdita d’occhio.' },
  { name: 'La periferia', r: 270, density: 0.88, unlock: 0.5, blurb: 'Capannoni vuoti, frigoriferi, divani abbandonati.' },
  { name: 'La valle', r: 430, density: 0.8, unlock: 0.5, blurb: 'Sotto le auto sventrate scorre ancora un fiume.' },
  { name: 'La pianura', r: 600, density: 0.74, unlock: 0.5, blurb: 'Container ovunque, fino all’orizzonte.' },
  { name: 'La costa', r: 760, density: 0.7, unlock: 0.5, blurb: 'La terra finisce. Il mare ha restituito tutto.' },
];
/** Una zona si apre quando la precedente è pulita almeno a ZONES[i].unlock. */

/** Attrezzi che Bidino tiene in mano (o guida). Comprarne uno lo equipaggia. */
export type Tool = { id: string; name: string; desc: string; cost: number; tier: Tier; radius: number; flow: number; pull: number; speed: number; bin: number };
// radius = portata del risucchio (m), flow = rifiuti in volo insieme, pull = kg al secondo che riesce a staccare
// (un frigo da 60 kg con pull 30 arriva in ~2 s), speed = velocità di Bidino (m/s), bin = capienza del cestino (kg).
export const TOOLS: Tool[] = [
  // apertura: la bocchetta prende solo le minuzie (forza 0), piano; la Pinza è il primo acquisto (~1 min)
  { id: 'bocchetta', name: 'Bocchetta', desc: 'Il beccuccio di serie di Bidino: polvere, briciole, mozziconi. Poco alla volta.', cost: 0, tier: 0, radius: 0.9, flow: 2, pull: 0.1, speed: 4, bin: 0.35 },
  { id: 'mani', name: 'Pinza', desc: 'Le mani a pinza di Bidino: lattine, bottiglie e buste di patatine.', cost: 0.35, tier: 1, radius: 1.6, flow: 3, pull: 0.3, speed: 5, bin: 3 },
  { id: 'dysan', name: 'Dysan V-Mini', desc: 'Aspirabriciole a ciclone. Lattine e bottiglie spariscono.', cost: 5, tier: 2, radius: 2.6, flow: 4, pull: 1.5, speed: 5.5, bin: 12 },
  { id: 'spiritello', name: 'Spiritello VK', desc: 'Il traino di casa, col sacco. Divora sacchi e scatole.', cost: 150, tier: 3, radius: 4, flow: 7, pull: 8, speed: 6, bin: 60 },
  { id: 'kercher', name: 'Kercher NT Pro', desc: 'Bidone industriale a zaino: anche frigoriferi e divani.', cost: 4000, tier: 4, radius: 6, flow: 10, pull: 40, speed: 7, bin: 400 },
  { id: 'spazzatrice', name: 'Spazzatrice Duletti', desc: 'Bidino guida la spazzatrice comunale. Si porta via le auto.', cost: 150000, tier: 5, radius: 10, flow: 16, pull: 160, speed: 11, bin: 4000 },
  { id: 'turbina', name: 'Turbina T-800', desc: 'Una turbina d’aereo al contrario. Anche i container.', cost: 600000, tier: 6, radius: 18, flow: 26, pull: 700, speed: 14, bin: 30000 },
  { id: 'buconero', name: 'Buco Nero Tascabile', desc: 'Non chiedere dove finisce la roba.', cost: 2.5e+06, tier: 6, radius: 34, flow: 45, pull: 3500, speed: 18, bin: 250000 },
];

/** Potenziamenti a livelli dell'attrezzo in mano. Costo = base * growth^livello. */
export type Track = { id: 'raggio' | 'flusso' | 'ruote' | 'cestino'; name: string; desc: string; base: number; growth: number; per: number; max: number };
export const TRACKS: Track[] = [
  { id: 'raggio', name: 'Bocchettone largo', desc: '+12% di portata del risucchio', base: 3, growth: 1.75, per: 0.12, max: 25 },
  { id: 'flusso', name: 'Motore truccato', desc: '+20% di rifiuti in volo e di forza', base: 5, growth: 1.8, per: 0.2, max: 25 },
  { id: 'ruote', name: 'Ruote grosse', desc: '+8% di velocità di Bidino', base: 8, growth: 1.9, per: 0.08, max: 15 },
  { id: 'cestino', name: 'Cestino più grande', desc: '+40% di capienza: meno viaggi a scaricare', base: 2, growth: 1.7, per: 0.4, max: 20 },
];

/** Robot automatici: lavorano da soli in una zona, anche a gioco chiuso (calcolato al ritorno). */
export type Bot = { id: string; name: string; desc: string; base: number; rate: number; tier: Tier; speed: number };
// rate = kg/s per robot, costo del n-esimo = base * 1.15^n
export const BOTS: Bot[] = [
  { id: 'rumba', name: 'Rumba', desc: 'Il robot aspirapolvere di casa. Gira, sbatte, raccoglie.', base: 40, rate: 0.03, tier: 2, speed: 2 },
  { id: 'spazzolone', name: 'Spazzolone', desc: 'Due spazzole rotanti e tanta buona volontà.', base: 400, rate: 0.25, tier: 3, speed: 3 },
  { id: 'apetta', name: 'Apetta', desc: 'Il motocarro col bidone aspiratore sul cassone.', base: 4000, rate: 1.5, tier: 3, speed: 5 },
  { id: 'camion', name: 'Camion compattatore', desc: 'Carica, schiaccia, riparte. Tonnellate all’ora.', base: 40000, rate: 10, tier: 4, speed: 6 },
  { id: 'ruspa', name: 'Ruspa', desc: 'Spinge via le montagne di rifiuti.', base: 300000, rate: 70, tier: 5, speed: 4 },
  { id: 'droni', name: 'Sciame di droni', desc: 'Sei droni aspiranti, lavorano dall’alto.', base: 2e+06, rate: 400, tier: 5, speed: 9 },
  { id: 'dirigibile', name: 'Dirigibile aspirante', desc: 'Passa sopra la zona e la lascia lucida.', base: 1e+07, rate: 2000, tier: 6, speed: 7 },
];
/** Isole ecologiche dove si scarica il cestino: il rifugio più una ogni ~220 m a metà di ogni anello. */
export type Station = { x: number; z: number; zone: number };
export const STATIONS: Station[] = (() => {
  const out: Station[] = [{ x: 4.5, z: 3, zone: 0 }];
  ZONES.forEach((z, i) => {
    if (i === 0) return;
    const r = (ZONES[i - 1].r + z.r) / 2, n = Math.max(3, Math.round((2 * Math.PI * r) / 220));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i * 0.7;
      out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, zone: i });
    }
  });
  return out;
})();
export const STATION_R = 5;

export const BOT_GROWTH = 1.15;
/** A gioco chiuso i robot lavorano a questa frazione; il potenziamento "Turni di notte" la porta a 1. */
export const OFFLINE_RATE = 0.6;
export const OFFLINE_CAP = 7 * 86400;

/** Bonus fissi. */
export type Perk = { id: string; name: string; desc: string; cost: number; needZone: number };
export const PERKS: Perk[] = [
  { id: 'autista', name: 'Autista (tasto E)', desc: 'Premi E (o tocca il cestino): Bidino guida da solo, di corsa, fino all’isola ecologica più vicina e scarica.', cost: 2500, needZone: 0 },
  { id: 'calamita', name: 'Calamita', desc: 'Lattine e roba di ferro volano da più lontano (+30% portata).', cost: 40, needZone: 1 },
  { id: 'notte', name: 'Turni di notte', desc: 'A gioco chiuso i robot lavorano al 100% invece del 60%.', cost: 2000, needZone: 2 },
  { id: 'riciclo', name: 'Centro di riciclo', desc: 'Ogni kg raccolto ne vale 1,5 nello shop.', cost: 8000, needZone: 2 },
  { id: 'corriere', name: 'Drone corriere', desc: 'Quando il cestino è pieno arriva un drone e lo svuota al volo (ci mette 4 s).', cost: 30000, needZone: 3 },
  { id: 'officina', name: 'Officina robot', desc: 'Tutti i robot +50%.', cost: 100000, needZone: 3 },
  { id: 'riciclo2', name: 'Riciclo totale', desc: 'Ogni kg raccolto ne vale 2,5 nello shop.', cost: 800000, needZone: 4 },
  { id: 'officina2', name: 'Robot di seconda mano… nuovi', desc: 'Tutti i robot ×3.', cost: 4e+06, needZone: 5 },
];
