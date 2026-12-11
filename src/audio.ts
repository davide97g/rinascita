// Suoni e musica generati con Web Audio; brani opzionali in music/ (tracks.json) al posto del synth.
// Musica: "Tutto Pulito!", funk-pop da chiptune originale in Re maggiore a 112 BPM (vedi la sezione musica).
// Il suono segue il mondo: nella discarica vento e ronzio di fabbrica e strumenti filtrati scuri;
// man mano che la terra rinasce il filtro si apre, i campanelli si fanno avanti, arrivano uccellini e grilli.

let ctx: AudioContext | null = null;
let master: GainNode, musicBus: GainNode, sfxBus: GainNode, ambBus: GainNode;
let toneFilter: BiquadFilterNode; // filtro degli strumenti della musica (si apre col mondo e con la combo)
let echoIn: GainNode; // mandata all'eco (tema)
let noiseBuf: AudioBuffer;
let wind: { g: GainNode; f: BiquadFilterNode } | null = null;
let hum: GainNode | null = null;
let muted = false;
let drive = 0; // 0 calma … 1 frenesia: aggiunge strati alla musica
let chord = 0; // accordo che sta suonando: la nota della combo ci sta dentro
let life = 0; // 0 discarica … 1 rinata
const VOL = 0.6;
const KEY = 'rinascita-muted';
const VOL_KEY = 'trashme-vol';
/** Volumi scelti dal giocatore, 0..1: musica (brani o sintetizzata) ed effetti (rumori del gioco + ambiente). */
const vol = { music: 1, sfx: 1 }; // al massimo = i livelli di prima
try {
  muted = localStorage.getItem(KEY) === '1';
  Object.assign(vol, JSON.parse(localStorage.getItem(VOL_KEY) || '{}'));
} catch {}
// curva percettiva: lo slider a metà suona "a metà", non quasi spento
const curve = (x: number) => Math.max(0, Math.min(1, x)) ** 2;
const SYNTH = 0.05, SFX = 0.6, AMB = 0.5, TRACK = 0.25; // TRACK: un master Suno (~-17 dB RMS) finisce poco sopra il synth, sotto gli effetti

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
let tOff = 0; // solo per il rendering offline degli effetti
const t0 = () => (ctx ? ctx.currentTime + tOff : 0);

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  buildGraph();
  startMusic();
  setLife(life);
  void loadTracks();
}
/** Bus, filtri, eco, rumori continui (vento, ronzio, risucchio) sul contesto corrente. */
function buildGraph() {
  if (!ctx) return;
  master = ctx.createGain();
  master.gain.value = muted ? 0 : VOL;
  master.connect(ctx.destination);
  // la musica passa da un compressore dolce: sta sotto gli effetti e non salta mai
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -34;
  comp.knee.value = 12;
  comp.ratio.value = 2.5;
  comp.attack.value = 0.01;
  comp.release.value = 0.2;
  musicBus = ctx.createGain();
  musicBus.gain.value = SYNTH * curve(vol.music);
  musicBus.connect(comp).connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = SFX * curve(vol.sfx);
  sfxBus.connect(master);
  ambBus = ctx.createGain();
  ambBus.gain.value = AMB * curve(vol.sfx);
  ambBus.connect(master);
  toneFilter = ctx.createBiquadFilter();
  toneFilter.type = 'lowpass';
  toneFilter.frequency.value = 700;
  toneFilter.Q.value = 0.5;
  toneFilter.connect(musicBus);
  // eco a ottavo puntato sul tema, scura
  {
    const dl = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), wet = ctx.createGain();
    dl.delayTime.value = STEP * 3;
    fb.gain.value = 0.3;
    lp.type = 'lowpass';
    lp.frequency.value = 2200;
    wet.gain.value = 0.3;
    echoIn = ctx.createGain();
    echoIn.connect(dl);
    dl.connect(lp).connect(fb).connect(dl);
    lp.connect(wet).connect(toneFilter);
  }
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // vento della discarica
  {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 380;
    f.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0;
    s.connect(f).connect(g).connect(ambBus);
    s.start();
    wind = { g, f };
  }
  // ronzio lontano delle fabbriche
  {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator();
    o.type = o2.type = 'sawtooth';
    o.frequency.value = 55;
    o2.frequency.value = 55.6;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 160;
    hum = ctx.createGain();
    hum.gain.value = 0;
    o.connect(f);
    o2.connect(f);
    f.connect(hum).connect(ambBus);
    o.start();
    o2.start();
  }
  // risucchio: rumore filtrato + motore, a volume e tono secondo la potenza
  {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 0.9;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 90;
    const of = ctx.createBiquadFilter();
    of.type = 'lowpass';
    of.frequency.value = 400;
    const og = ctx.createGain();
    og.gain.value = 0.25;
    const g = ctx.createGain();
    g.gain.value = 0;
    s.connect(f).connect(g);
    o.connect(of).connect(og).connect(g);
    g.connect(sfxBus);
    s.start();
    o.start();
    suck = { g, f, o };
  }
}
let suck: { g: GainNode; f: BiquadFilterNode; o: OscillatorNode } | null = null;
/** Motore dell'attrezzo: on = sta aspirando, load = quanta roba in volo (0..1), size = taglia attrezzo (0..1). */
export function setSuck(on: boolean, load: number, size: number) {
  if (!ctx || !suck) return;
  const t = ctx.currentTime;
  suck.g.gain.setTargetAtTime(on ? 0.05 + 0.07 * load : 0, t, on ? 0.06 : 0.15);
  suck.f.frequency.setTargetAtTime((on ? 700 + 900 * load : 400) * (1.3 - size * 0.7), t, 0.1);
  suck.o.frequency.setTargetAtTime((on ? 70 + 50 * load : 40) * (1.2 - size * 0.6), t, 0.15);
}

export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem(KEY, muted ? '1' : '0');
  } catch {}
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : VOL, ctx.currentTime, 0.05);
  return muted;
}
export const isMuted = () => muted;

/** Volume di musica o effetti (0..1), salvato nel browser. */
export function setVolume(which: 'music' | 'sfx', v: number) {
  vol[which] = Math.max(0, Math.min(1, v));
  try {
    localStorage.setItem(VOL_KEY, JSON.stringify(vol));
  } catch {}
  if (!ctx) return;
  const t = ctx.currentTime;
  if (which === 'sfx') {
    sfxBus.gain.setTargetAtTime(SFX * curve(vol.sfx), t, 0.03);
    ambBus.gain.setTargetAtTime(AMB * curve(vol.sfx), t, 0.03);
  } else applyMusicGains(0.03);
}
export const getVolume = (which: 'music' | 'sfx') => vol[which];

// ---------- brani (music/tracks.json + file audio, fatti con Suno) ----------
// Se ci sono, sostituiscono la musica sintetizzata. Ogni momento ("tema" di giorno, "notte", "sfida" nella Sfida del
// giorno) ha un file con i punti di loop (l'intro suona una volta, poi gira il loop senza stacchi: AudioBuffer, preciso
// al campione) oppure riusa il brano di un altro momento con velocità e filtro diversi ("from"): lo stesso nastro
// rallentato e ovattato di notte, più svelto nella sfida. Fra due momenti sullo stesso nastro il cambio è una
// scivolata di velocità; con nastri diversi una dissolvenza. Senza tracks.json resta il synth.
export type Mood = 'tema' | 'notte' | 'sfida';
type TrackDef = { file?: string; from?: Mood; loopStart?: number; loopEnd?: number; loops?: number; rate?: number; lowpass?: number; gain?: number; playlist?: TrackDef[] };
/** pos: secondi di nastro suonati (circa, seguendo la velocità); end: dove passare al prossimo brano della scaletta. */
type Deck = { src: AudioBufferSourceNode; g: GainNode; buf: AudioBuffer; pos: number; end: number };
const buffers = new Map<string, AudioBuffer>();
let defs: Partial<Record<Mood, TrackDef>> = {};
let trackBus: GainNode | null = null, trackFilter: BiquadFilterNode | null = null, moodFilter: BiquadFilterNode | null = null;
let mood: Mood = 'tema', playing: Mood | null = null, deck: Deck | null = null;
let plIdx = 0; // brano della scaletta del giorno ("playlist" in tracks.json): si alternano
async function loadTracks() {
  if (!ctx) return;
  try {
    const r = await fetch('music/tracks.json', { cache: 'no-cache' });
    if (!r.ok) return;
    defs = await r.json();
  } catch {
    return; // niente brani: synth
  }
  trackFilter = ctx.createBiquadFilter(); // si apre col mondo che rinasce
  trackFilter.type = 'lowpass';
  trackFilter.frequency.value = 20000;
  moodFilter = ctx.createBiquadFilter(); // notte: ovattato
  moodFilter.type = 'lowpass';
  moodFilter.frequency.value = 20000;
  trackBus = ctx.createGain();
  trackBus.gain.value = TRACK * curve(vol.music);
  moodFilter.connect(trackFilter).connect(trackBus).connect(master);
  setLife(life);
  const files = new Set(Object.values(defs).flatMap((d) => [d?.file, ...(d?.playlist || []).map((e) => e.file)]).filter(Boolean) as string[]);
  await Promise.all([...files].map(async (f) => {
    try {
      const data = await (await fetch('music/' + f)).arrayBuffer();
      buffers.set(f, await ctx!.decodeAudioData(data));
    } catch {}
  }));
  pickTrack(true);
}
/** Il brano di un momento: file, loop, velocità, filtro (seguendo "from"). */
function resolve(m: Mood): (TrackDef & { buf: AudioBuffer; list: boolean }) | null {
  let d = defs[m];
  if (!d) return m === 'tema' ? null : resolve('tema');
  const own = { rate: d.rate, lowpass: d.lowpass, gain: d.gain };
  for (let i = 0; d?.from && i < 3; i++) d = { ...defs[d.from], ...own };
  let list = false;
  if (d?.playlist?.length) {
    // scaletta: il brano corrente; velocità e filtro del momento (notte), guadagni moltiplicati
    const e = d.playlist[plIdx % d.playlist.length];
    d = { ...e, rate: own.rate ?? e.rate, lowpass: own.lowpass ?? e.lowpass, gain: (own.gain ?? 1) * (e.gain ?? 1) };
    list = true;
  }
  const buf = d?.file ? buffers.get(d.file) : undefined;
  if (!buf) return m === 'tema' ? null : resolve('tema');
  return { ...d, buf, list };
}
function pickTrack(first = false) {
  if (!ctx || !moodFilter) return;
  const want = resolve(mood);
  const t = ctx.currentTime;
  const rate = want?.rate ?? 1;
  moodFilter.frequency.setTargetAtTime(want?.lowpass ?? 20000, t, 1.2);
  // stesso nastro: la velocità scivola (tranne la sfida, che riparte da capo)
  if (want && deck && deck.buf === want.buf && mood !== 'sfida' && playing !== 'sfida') {
    deck.src.playbackRate.setTargetAtTime(rate, t, 1.5);
    deck.g.gain.setTargetAtTime(want.gain ?? 1, t, 1);
    playing = mood;
    return applyMusicGains(0.6);
  }
  if (deck) {
    const old = deck;
    old.g.gain.setTargetAtTime(0, t, 0.5);
    old.src.stop(t + 3);
  }
  deck = null;
  playing = null;
  if (want) {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = want.buf;
    // in scaletta: un brano senza punti di loop suona una volta; con i loop gira `loops` volte, poi si passa al prossimo
    src.loop = !want.list || want.loopEnd !== undefined;
    src.loopStart = want.loopStart ?? 0;
    src.loopEnd = want.loopEnd ?? want.buf.duration;
    src.playbackRate.value = rate;
    g.gain.value = 0;
    g.gain.setTargetAtTime(want.gain ?? 1, t, first ? 0.2 : 0.5);
    src.connect(g).connect(moodFilter);
    src.start(t);
    const lp = (want.loopEnd ?? 0) - (want.loopStart ?? 0);
    const end = !want.list ? Infinity : want.loopEnd !== undefined ? want.loopEnd + Math.max(0, (want.loops ?? 1) - 1) * lp : want.buf.duration;
    deck = { src, g, buf: want.buf, pos: 0, end };
    playing = mood;
  }
  applyMusicGains(0.6);
}
/** Synth zitto quando suona un brano; i brani seguono lo slider della musica. */
function applyMusicGains(tc: number) {
  if (!ctx) return;
  const t = ctx.currentTime;
  musicBus.gain.setTargetAtTime(playing ? 0 : SYNTH * curve(vol.music), t, tc);
  trackBus?.gain.setTargetAtTime(TRACK * curve(vol.music), t, tc);
}
/** Il momento del gioco: sceglie il brano (se ci sono i file). */
export function setMood(m: Mood) {
  if (m === mood) return;
  mood = m;
  pickTrack();
}
export const hasTracks = () => !!playing;
/** Prove (window.tm.music): brano corrente della scaletta, salto alla fine del brano. */
export const musicDebug = {
  info: () => ({ plIdx, mood, file: deck ? [...buffers].find(([, b]) => b === deck!.buf)?.[0] : null, pos: deck?.pos, end: deck?.end }),
  skip: () => deck && (deck.pos = deck.end),
};

/** Quanto è rinato il mondo visibile, 0..1: muove vento, ronzio, filtro della musica, animali. */
export function setLife(c: number) {
  life = c;
  if (!ctx) return;
  const t = ctx.currentTime;
  wind!.g.gain.setTargetAtTime(0.16 * (1 - c) ** 1.5, t, 0.5);
  wind!.f.frequency.setTargetAtTime(300 + 200 * Math.sin(t * 0.13) ** 2, t, 1);
  hum!.gain.setTargetAtTime(0.05 * Math.max(0, 1 - c * 1.6), t, 0.5);
  toneFilter.frequency.setTargetAtTime(toneHz(), t, 0.6);
  trackFilter?.frequency.setTargetAtTime(2200 * Math.pow(9, Math.min(1, c * 1.2)), t, 0.8); // 2,2 kHz … aperto
}

// ---------- strumenti ----------
function env(g: GainNode, t: number, a: number, peak: number, dec: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}
function kalimba(m: number, t: number, vol = 0.18, bus: AudioNode = musicBus) {
  if (!ctx) return;
  const f = hz(m);
  [1, 2.01, 4.2].forEach((mul, i) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = i ? 'sine' : 'triangle';
    o.frequency.value = f * mul;
    env(g, t, 0.004, vol * [1, 0.35, 0.12][i], [1.4, 0.5, 0.18][i]);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 1.6);
  });
}
function pad(ms: number[], t: number, dur: number) {
  if (!ctx) return;
  for (const m of ms)
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = hz(m);
      o.detune.value = det;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + dur * 0.35);
      g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
      o.connect(g).connect(toneFilter);
      o.start(t);
      o.stop(t + dur * 1.1);
    }
}
function bass(m: number, t: number) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = hz(m);
  env(g, t, 0.01, 0.22, 1.2);
  o.connect(g).connect(musicBus);
  o.start(t);
  o.stop(t + 1.4);
}
function blip(f0: number, f1: number, t: number, dur: number, vol: number, type: OscillatorType = 'sine', bus: AudioNode = sfxBus) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, 0.005, vol, dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.05);
}
function rustle(t: number, dur: number, vol: number, freq = 2400) {
  if (!ctx) return;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 1.2;
  env(g, t, 0.005, vol, dur);
  s.connect(f).connect(g).connect(sfxBus);
  s.start(t, Math.random());
  s.stop(t + dur + 0.05);
}

/** Rumore filtrato generico (terra, colpi, piatti). */
function noise(t: number, dur: number, vol: number, freq: number, type: BiquadFilterType = 'bandpass', q = 1, bus: AudioNode = sfxBus, a = 0.003) {
  if (!ctx) return;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  env(g, t, a, vol, dur);
  s.connect(f).connect(g).connect(bus);
  s.start(t, Math.random());
  s.stop(t + a + dur + 0.05);
}
/** Parziali inarmoniche (metallo, vetro): un colpo che risuona. */
function ring(f0: number, parts: number[], t: number, dec: number, vol: number) {
  parts.forEach((m, i) => blip(f0 * m, f0 * m * 0.995, t, dec / (1 + i * 0.6), vol / (1 + i * 0.8), 'sine'));
}
/** Sale e scende: la gomma. */
function boing(f0: number, t: number, vol: number) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f0 * 2.4, t + 0.07);
  o.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + 0.22);
  env(g, t, 0.005, vol, 0.24);
  o.connect(g).connect(sfxBus);
  o.start(t);
  o.stop(t + 0.3);
}
const PITCH = [1.35, 1, 0.8, 0.62, 0.45, 0.32, 0.24]; // [0] minuzie: più acute e leggere
/** Il suono di un materiale che sbatte nel bocchettone. */
function hitMat(mat: string, tier: number, t: number, v = 1) {
  const p = PITCH[tier] * (0.9 + Math.random() * 0.2), big = tier >= 4;
  switch (mat) {
    case 'metal':
      ring(1500 * p, [1, 2.76, 5.4, 8.9], t, 0.12 + tier * 0.09, 0.07 * v);
      noise(t, 0.02, 0.05 * v, 6500, 'highpass', 0.7);
      if (big) {
        ring(95 * p * 2, [1, 1.52, 2.7], t, 0.9, 0.2 * v);
        noise(t, 0.5, 0.12 * v, 900 * p, 'bandpass', 3);
      }
      break;
    case 'glass':
      ring(2300 * p, [1, 2.32, 4.25], t, 0.28, 0.06 * v);
      if (tier >= 3) for (let i = 1; i < 4; i++) ring(2600 * p * (0.9 + Math.random() * 0.3), [1, 2.4], t + i * 0.035, 0.15, 0.035 * v);
      break;
    case 'crinkle':
      for (let i = 0; i < 5; i++) noise(t + i * (0.012 + Math.random() * 0.014), 0.012, 0.05 * v, 4500 + Math.random() * 2500, 'bandpass', 2.5);
      blip(700 * p, 380 * p, t, 0.04, 0.04 * v, 'triangle');
      break;
    case 'paper':
      noise(t, 0.09, 0.09 * v, 1100 * p, 'lowpass', 0.8);
      blip(170 * p, 80 * p, t, 0.1, 0.12 * v);
      break;
    case 'soft':
      noise(t, 0.13 + tier * 0.04, 0.12 * v, 380 * p + 100, 'lowpass', 0.6);
      blip(130 * p + 30, 45, t, 0.16 + tier * 0.03, 0.2 * v);
      break;
    case 'rubber':
      boing(170 * p + 40, t, 0.16 * v);
      break;
    case 'tech':
      ring(700 * p, [1, 2.1, 3.9], t, 0.2 + tier * 0.05, 0.06 * v);
      blip(1300 * p, 240 * p, t + 0.02, 0.08, 0.025 * v, 'sawtooth');
      noise(t, 0.3, 0.1 * v, 600 * p, 'lowpass', 1);
      if (big) blip(120, 42, t, 0.45, 0.22 * v);
      break;
    default: // plastica: pok cavo
      blip(820 * p, 330 * p, t, 0.055, 0.1 * v, 'triangle');
      noise(t, 0.06, 0.05 * v, 1400 * p, 'bandpass', 6);
      if (tier >= 3) blip(200 * p, 90 * p, t, 0.18, 0.12 * v);
  }
}

// ---------- musica ----------
// "Tutto Pulito!": funk-pop da chiptune, 112 BPM, Re maggiore, griglia di sedicesimi con un filo di swing.
// Strofa A (8 battute, Re Si- Sol La ×2) col tema saltellante, A2 = tema con la terza sotto e campanelli,
// B (Sol La Fa#- Si- Mi- La Re La) più cantabile e alto, pausa (Si- Sol Re La a mezzo tempo: pad, campanelli,
// basso lungo, rullata e salita di rumore che rilancia). Giro: intro, A, A2, B, A, pausa, B, A2, poi da A.
// Sempre: basso funk, accordi a stacchetto in levare, cassa leggera, battimani, shaker. Con la combo (drive)
// arrivano charleston, cassa dritta, arpeggio a sedicesimi, rullante e piatto in frenesia.
type Chord = { stab: number[]; pad: number[]; bass: number; tones: number[] };
// tones: note dell'accordo in salita (la nota della combo, sfx.hit, ci sale sopra)
const CHORDS: Chord[] = [
  { stab: [62, 66, 69], pad: [62, 66, 69, 73], bass: 38, tones: [62, 66, 69, 74, 78, 81] }, // 0 Re
  { stab: [62, 66, 71], pad: [59, 62, 66, 69], bass: 35, tones: [59, 62, 66, 71, 74, 78] }, // 1 Si-
  { stab: [62, 67, 71], pad: [55, 59, 62, 66], bass: 31, tones: [62, 67, 71, 74, 79, 83] }, // 2 Sol
  { stab: [61, 64, 69], pad: [57, 61, 64, 67], bass: 33, tones: [61, 64, 69, 73, 76, 81] }, // 3 La
  { stab: [61, 66, 69], pad: [54, 57, 61, 64], bass: 30, tones: [61, 66, 69, 73, 78, 81] }, // 4 Fa#-
  { stab: [64, 67, 71], pad: [52, 55, 59, 62], bass: 40, tones: [64, 67, 71, 76, 79, 83] }, // 5 Mi-
];
const D = 0, Bm = 1, G_ = 2, A_ = 3, Fm = 4, Em = 5;
/** Nota: [sedicesimo, midi, durata in sedicesimi]. Una battuta = lista di note. */
type N = [number, number, number];
const MEL_A: N[][] = [
  [[0, 69, 2], [2, 74, 2], [4, 78, 3], [7, 76, 1], [8, 74, 2], [10, 78, 2], [12, 81, 4]],
  [[2, 83, 2], [4, 81, 2], [6, 78, 2], [8, 74, 3], [11, 76, 1], [12, 78, 4]],
  [[0, 71, 2], [2, 74, 2], [4, 79, 3], [7, 78, 1], [8, 79, 2], [10, 81, 2], [12, 83, 4]],
  [[0, 81, 3], [3, 79, 1], [4, 78, 2], [6, 76, 2], [8, 73, 4], [14, 69, 2]],
  [[0, 74, 2], [2, 78, 2], [4, 81, 3], [7, 78, 1], [8, 86, 4], [12, 85, 2], [14, 83, 2]],
  [[0, 83, 3], [3, 81, 1], [4, 78, 2], [6, 81, 2], [8, 83, 2], [10, 81, 2], [12, 78, 4]],
  [[0, 79, 2], [2, 78, 2], [4, 76, 2], [6, 74, 2], [8, 71, 2], [10, 74, 2], [12, 79, 2], [14, 78, 2]],
  [[0, 76, 4], [4, 73, 2], [6, 76, 2], [8, 81, 6]],
];
const MEL_B: N[][] = [
  [[0, 83, 4], [4, 81, 2], [6, 79, 2], [8, 81, 2], [10, 83, 2], [12, 86, 4]],
  [[0, 85, 6], [6, 83, 2], [8, 81, 4], [12, 76, 4]],
  [[0, 81, 4], [4, 78, 2], [6, 81, 2], [8, 85, 4], [12, 83, 2], [14, 81, 2]],
  [[0, 83, 6], [6, 78, 2], [8, 74, 4], [12, 78, 4]],
  [[0, 79, 4], [4, 76, 2], [6, 79, 2], [8, 83, 4], [12, 81, 2], [14, 79, 2]],
  [[0, 81, 4], [4, 85, 2], [6, 88, 2], [8, 85, 4], [12, 83, 2], [14, 85, 2]],
  [[0, 86, 8], [8, 81, 2], [10, 78, 2], [12, 81, 2], [14, 86, 2]],
  [[0, 85, 4], [4, 83, 2], [6, 81, 2], [8, 76, 2], [10, 78, 2], [12, 79, 2], [14, 73, 2]],
];
// basso: [sedicesimo, intervallo dalla fondamentale, durata]
const BASS_FUNK: N[] = [[0, 0, 2], [3, 0, 1], [4, 12, 2], [7, 0, 1], [8, 0, 2], [10, 12, 1], [11, 0, 1], [12, 7, 2], [14, 12, 2]];
const BASS_DRIVE: N[] = [[0, 0, 1], [2, 12, 1], [4, 0, 1], [6, 12, 1], [8, 0, 1], [10, 12, 1], [12, 0, 1], [14, 7, 1]];
type Sec = { id: 'I' | 'A' | 'A2' | 'B' | 'BR'; chords: number[] };
const SEC: Record<Sec['id'], Sec> = {
  I: { id: 'I', chords: [D, Bm, G_, A_] },
  A: { id: 'A', chords: [D, Bm, G_, A_, D, Bm, G_, A_] },
  A2: { id: 'A2', chords: [D, Bm, G_, A_, D, Bm, G_, A_] },
  B: { id: 'B', chords: [G_, A_, Fm, Bm, Em, A_, D, A_] },
  BR: { id: 'BR', chords: [Bm, G_, D, A_] },
};
const ORDER: Sec['id'][] = ['I', 'A', 'A2', 'B', 'A', 'BR', 'B', 'A2'];
/** Il brano battuta per battuta; dopo la fine si riparte dalla prima A (l'intro solo all'inizio). */
const SONG = ORDER.flatMap((id) => SEC[id].chords.map((c, bar) => ({ sec: id, bar, chord: c })));
const LOOP_AT = SEC.I.chords.length;
const BPM = 112, STEP = 60 / BPM / 4, SWING = 0.12;
/** Scala di Re maggiore: la terza sotto per la seconda voce di A2. */
const SCALE = [0, 2, 4, 5, 7, 9, 11].map((x) => (x + 2) % 12);
function thirdBelow(m: number) {
  for (let k = 3; k <= 4; k++) if (SCALE.includes((((m - k) % 12) + 12) % 12)) return m - k;
  return m - 3;
}
let step = 0, nextAt = 0;
let timer: ReturnType<typeof setInterval> | null = null;
function startMusic() {
  nextAt = t0() + 0.2;
  step = 0;
  if (!timer) timer = setInterval(schedule, 90);
}
function schedule() {
  if (!ctx || ctx.state !== 'running') return;
  if (playing) {
    // suona un brano: il synth non lavora, riparte pulito se il brano sparisce
    nextAt = ctx.currentTime + 0.2;
    return;
  }
  scheduleUntil(ctx.currentTime + 0.3);
}
function scheduleUntil(end: number) {
  while (nextAt < end) {
    const barN = Math.floor(step / 16), inBar = step % 16;
    const b = SONG[barN < SONG.length ? barN : LOOP_AT + ((barN - LOOP_AT) % (SONG.length - LOOP_AT))];
    playStep(b.sec, b.bar, inBar, nextAt + (inBar % 2 ? STEP * SWING : 0));
    nextAt += STEP;
    step++;
  }
}
const notesAt = (bar: N[], s: number) => bar.filter((n) => n[0] === s);
/** Solo per renderOffline: suona una parte sola (misura dell'equilibrio fra le parti). */
let solo: 'bass' | 'stab' | 'lead' | 'bells' | 'drums' | null = null;
const on = (p: NonNullable<typeof solo>) => !solo || solo === p;
function playStep(sec: Sec['id'], bar: number, s: number, t: number) {
  chord = SEC[sec].chords[bar];
  const ch = CHORDS[chord];
  const brk = sec === 'BR', lastBrk = brk && bar === 3;
  // --- basso ---
  if (!on('bass')) {
  } else if (brk) {
    if (s === 0 && !lastBrk) bassNote(ch.bass, t, STEP * 15, 0.08, 420);
    if (lastBrk && s % 2 === 0) bassNote(ch.bass + (s >= 8 ? 12 : 0), t, STEP * 1.6, 0.04 + s * 0.004, 500 + s * 80);
  } else for (const [, iv, len] of notesAt(sec === 'B' ? BASS_DRIVE : BASS_FUNK, s)) bassNote(ch.bass + iv, t, STEP * (len + 0.4), 0.09, sec === 'I' ? 700 : 1100);
  // --- accordi a stacchetto ---
  if (!on('stab')) {
  } else if (!brk) {
    const stabs = sec === 'B' ? [0, 6, 10, 13] : sec === 'A2' ? [2, 6, 10, 13, 14] : [2, 6, 10, 14];
    if (stabs.includes(s)) stab(ch.stab, t, sec === 'B' && s === 0 ? STEP * 3 : STEP * 0.9, (0.13 + 0.05 * life) * (s === 13 ? 0.7 : 1));
  } else if (s === 0) pad(ch.pad, t, STEP * 16);
  // --- tema ---
  const mel = sec === 'A' || sec === 'A2' ? MEL_A[bar] : sec === 'B' ? MEL_B[bar] : null;
  if (mel && on('lead'))
    for (const [, m, len] of notesAt(mel, s)) {
      lead(m, t, STEP * len * 0.92, 0.2);
      if (sec === 'A2') lead(thirdBelow(m), t, STEP * len * 0.92, 0.1, 'triangle');
    }
  // campanelli: contromelodia sugli accordi (A2 e pausa), più presenti quando il mondo rinasce
  if (on('bells') && ((sec === 'A2' && s % 4 === 2) || (brk && s % 2 === 0))) {
    const k = brk ? s / 2 : (s - 2) / 4 + bar * 2;
    kalimba(ch.tones[k % ch.tones.length] + 12, t, (brk ? 0.22 : 0.17) * (0.6 + 0.6 * life));
  }
  // --- ritmo di base ---
  if (!on('drums')) {
  } else if (!brk) {
    if (s === 0 || s === 10 || (sec === 'B' && s === 8)) kick(t, 0.4);
    if (s === 4 || s === 12) clap(t, sec === 'I' ? 0.05 : 0.08);
    if (s % 2 === 1) noise(t, 0.025, 0.012 + 0.008 * life, 7000, 'highpass', 0.8, musicBus); // shaker
  } else if (lastBrk) {
    // rullata che cresce + salita di rumore: si riparte
    if (s >= 8) snare(t, 0.04 + (s - 8) * 0.012);
    if (s === 0) riser(t, STEP * 16);
  } else if (s === 0 || s === 8) kick(t, 0.28);
  if (on('drums')) drums(s, t, ch, brk);
  if (on('drums') && s === 0 && bar === 0 && (sec === 'A' || sec === 'B') && drive > 0.5) crash(t, 0.05 + 0.04 * drive);
  // animali: uccellini quando il mondo è rinato, grilli quando è tutto verde (come prima)
  if (s % 2 === 0 && !solo) {
    if (life > 0.5 && Math.random() < (life - 0.5) * 0.18) bird(t + Math.random() * STEP * 2);
    if (life > 0.8 && s % 4 === 0) cricket(t, (life - 0.8) * 5);
  }
}
/** Strati che arrivano con la combo: charleston, cassa dritta, arpeggio, rullante e aperto in frenesia. */
function drums(s: number, t: number, ch: Chord, brk: boolean) {
  const d = drive;
  if (d < 0.12) return;
  const q = brk ? 0.5 : 1;
  if (s % 2 === 0 || d > 0.4) hat(t, (s % 4 === 2 ? 0.032 : 0.02) * d * q, false);
  if (d > 0.3 && s % 4 === 0 && !brk) kick(t, 0.38 * Math.min(1, d * 1.3));
  if (d > 0.6 && !brk) {
    const m = ch.tones[[0, 2, 1, 3, 2, 4, 3, 5][s % 8]] + 12;
    pluck(m, t, 0.09 * d);
  }
  if (d > 0.88 && !brk) {
    if (s === 4 || s === 12) snare(t, 0.11);
    if (s % 4 === 2) hat(t, 0.03, true);
  }
}
/** Intensità della musica 0..1 (combo, frenesia). Sale subito, scende piano. */
export function setDrive(x: number, dt: number) {
  drive += (x - drive) * Math.min(1, dt * (x > drive ? 6 : 0.35));
  // scaletta: 2,5 s prima della fine del brano, dissolvenza nel prossimo
  if (deck && deck.end < Infinity) {
    deck.pos += dt * deck.src.playbackRate.value;
    if (deck.pos > deck.end - 2.5 * deck.src.playbackRate.value) {
      plIdx++;
      pickTrack();
    }
  }
  if (ctx) toneFilter.frequency.setTargetAtTime(toneHz(), ctx.currentTime, 0.3);
}
/** Taglio del filtro sugli strumenti: scuro nella discarica, aperto dove il mondo è rinato o in frenesia. */
const toneHz = () => 1100 + 5200 * Math.max(life, drive * 0.8) ** 1.2;

// ---------- strumenti della musica ----------
let pulseWave: PeriodicWave | null = null;
/** Onda quadra al 25% (il suono "da cartuccia"). */
function pulse25() {
  if (pulseWave || !ctx) return pulseWave!;
  const n = 24, re = new Float32Array(n), im = new Float32Array(n);
  for (let k = 1; k < n; k++) im[k] = ((2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25)) * (1 / Math.sqrt(k) ** 0.3);
  pulseWave = ctx.createPeriodicWave(re, im);
  return pulseWave;
}
/** Voce del tema: quadra 25% con vibrato leggero, un po' di eco. */
function lead(m: number, t: number, dur: number, vol: number, type: 'pulse' | 'triangle' = 'pulse') {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  if (type === 'pulse') o.setPeriodicWave(pulse25());
  else o.type = 'triangle';
  o.frequency.value = hz(m);
  if (dur > STEP * 2.5) {
    // vibrato solo sulle note lunghe, dopo un attimo
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 5.5;
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(hz(m) * 0.006, t + dur);
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.15);
  }
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.006);
  g.gain.setTargetAtTime(vol * 0.62, t + 0.01, 0.07);
  g.gain.setTargetAtTime(0.0001, t + dur, 0.035);
  o.connect(g);
  g.connect(toneFilter);
  g.connect(echoIn);
  o.start(t);
  o.stop(t + dur + 0.25);
}
/** Basso: dente di sega + sub sinusoidale, filtro che si chiude (il "plok" del funk). */
function bassNote(m: number, t: number, dur: number, vol: number, open: number) {
  if (!ctx) return;
  const o = ctx.createOscillator(), sub = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = 'sawtooth';
  sub.type = 'sine';
  o.frequency.value = sub.frequency.value = hz(m);
  f.type = 'lowpass';
  f.Q.value = 5;
  f.frequency.setValueAtTime(open, t);
  f.frequency.setTargetAtTime(180, t + 0.01, 0.07);
  const sg = ctx.createGain();
  sg.gain.value = 0.8;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.setTargetAtTime(vol * 0.7, t + 0.02, 0.12);
  g.gain.setTargetAtTime(0.0001, t + dur, 0.03);
  o.connect(f).connect(g);
  sub.connect(sg).connect(g);
  g.connect(musicBus);
  o.start(t);
  sub.start(t);
  o.stop(t + dur + 0.2);
  sub.stop(t + dur + 0.2);
}
/** Accordo a stacchetto: tre quadre corte filtrate (tipo clavinet). */
function stab(ms: number[], t: number, dur: number, vol: number) {
  if (!ctx) return;
  const f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'bandpass';
  f.frequency.value = 1500;
  f.Q.value = 0.7;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.004);
  g.gain.setTargetAtTime(0.0001, t + Math.min(dur, 0.06), dur > 0.2 ? 0.12 : 0.04);
  f.connect(g).connect(toneFilter);
  for (const m of ms) {
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = hz(m);
    o.detune.value = (m % 3) * 4 - 4;
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.4);
  }
}
/** Arpeggio di frenesia: triangolo pizzicato. */
function pluck(m: number, t: number, vol: number) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle';
  o.frequency.value = hz(m);
  env(g, t, 0.003, vol, 0.14);
  o.connect(g).connect(toneFilter);
  o.start(t);
  o.stop(t + 0.2);
}
function kick(t: number, vol: number) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
  env(g, t, 0.002, vol, 0.22);
  o.connect(g).connect(musicBus);
  o.start(t);
  o.stop(t + 0.3);
  noise(t, 0.012, vol * 0.08, 3000, 'bandpass', 1, musicBus); // il "tic" del battente
}
function snare(t: number, vol: number) {
  noise(t, 0.13, vol, 2000, 'bandpass', 0.7, musicBus);
  blip(230, 170, t, 0.07, vol * 0.7, 'triangle', musicBus);
}
function clap(t: number, vol: number) {
  for (let i = 0; i < 3; i++) noise(t + i * 0.011, i === 2 ? 0.09 : 0.012, vol * (i === 2 ? 1 : 0.7), 1300, 'bandpass', 1.4, musicBus);
}
function hat(t: number, vol: number, open: boolean) {
  noise(t, open ? 0.16 : 0.03, vol, open ? 8500 : 9500, 'highpass', 0.7, musicBus);
}
function crash(t: number, vol: number) {
  noise(t, 1.2, vol, 6000, 'highpass', 0.5, musicBus, 0.004);
}
/** Salita di rumore (fine della pausa). */
function riser(t: number, dur: number) {
  if (!ctx) return;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  s.loop = true;
  f.type = 'bandpass';
  f.Q.value = 2;
  f.frequency.setValueAtTime(400, t);
  f.frequency.exponentialRampToValueAtTime(6000, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05, t + dur * 0.95);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(musicBus);
  s.start(t);
  s.stop(t + dur + 0.05);
}
function bird(t: number) {
  const base = 2600 + Math.random() * 1400, n = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) blip(base, base * (1.2 + Math.random() * 0.4), t + i * 0.09, 0.07, 0.035, 'sine', ambBus);
}
function cricket(t: number, amt: number) {
  for (let i = 0; i < 3; i++) blip(4300, 4200, t + i * 0.035, 0.02, 0.012 * amt, 'square', ambBus);
}

// ---------- effetti ----------
let popAt = 0, popN = 0, ripAt = 0, chimeAt = 0;
export const sfx = {
  /** Un rifiuto del giocatore entra nel bocchettone: suono del suo materiale + nota della combo sull'accordo. */
  hit(mat: string, tier: number, combo: number) {
    if (!ctx) return;
    const t = t0();
    if (t - popAt < 0.022 && tier < 3) return;
    popAt = t;
    hitMat(mat, tier, t, tier === 0 ? 0.6 : 1); // le minuzie fanno solo un ticchettio
    if (combo >= 3 && t - chimeAt > 0.06) {
      chimeAt = t;
      const tones = CHORDS[chord].tones, i = Math.min(combo - 3, 17);
      const m = tones[i % tones.length] + 12 * Math.floor(i / tones.length) + 12;
      kalimba(m, t + 0.01, 0.05 + Math.min(0.05, combo / 2000), sfxBus);
    }
  },
  /** Un rifiuto si stacca da terra: zolle, scricchiolio, per i grossi uno strappo. */
  rip(mat: string, tier: number) {
    if (!ctx) return;
    const t = t0();
    if (t - ripAt < 0.03) return;
    ripAt = t;
    const p = PITCH[tier];
    noise(t, 0.06 + tier * 0.03, 0.04 + tier * 0.02, 500 + 300 * p, 'lowpass', 0.8);
    if (tier >= 3) {
      if (!ctx) return;
      // scricchiolio: dente di sega basso che tremola
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(60 * p + 30, t);
      o.frequency.linearRampToValueAtTime(110 * p + 40, t + 0.15);
      f.type = 'bandpass';
      f.frequency.value = mat === 'metal' || mat === 'tech' ? 1600 : 700;
      f.Q.value = 4;
      env(g, t, 0.01, 0.06 + tier * 0.015, 0.2);
      o.connect(f).connect(g).connect(sfxBus);
      o.start(t);
      o.stop(t + 0.3);
      blip(90 * p + 30, 35, t + 0.05, 0.25, 0.1 + tier * 0.03);
    }
  },
  /** Lo sforzo mentre un pezzo grosso resiste: ronzio che sale (0..1 = quanto manca allo stacco). */
  strain(tier: number, k: number) {
    if (!ctx || tier < 3 || Math.random() > 0.25) return;
    noise(t0(), 0.05, 0.015 * tier * (0.4 + k), 300 + k * 900, 'bandpass', 5);
  },
  /** Un rifiuto entra nel bocchettone: più è grosso, più il suono è basso e pieno. */
  pop(tier: number) {
    if (!ctx) return;
    const t = t0();
    if (t - popAt < 0.025) return; // non più di ~40 al secondo
    popN = t - popAt < 0.4 ? popN + 1 : 0;
    popAt = t;
    const climb = Math.min(12, popN) * 0.03; // in serie salgono di tono: soddisfazione
    const p = (1 + climb) * (0.92 + Math.random() * 0.16) * [1.6, 1.4, 1.15, 0.85, 0.6, 0.42, 0.32][tier];
    blip(900 * p, 420 * p, t, 0.06, 0.11, 'sine');
    blip(1500 * p, 1900 * p, t + 0.01, 0.04, 0.035, 'triangle');
    rustle(t, 0.05, 0.03 + tier * 0.012, 2600 * p);
    if (tier >= 4) {
      blip(140, 60, t, 0.25, 0.25, 'sine');
      rustle(t, 0.25, 0.12, 500);
    }
  },
  /** Un ingombrante con marchio: ka-ching. */
  bigOne() {
    const t = t0();
    [88, 93, 100].forEach((m, i) => blip(hz(m), hz(m), t + i * 0.06, 0.25, 0.06, 'triangle'));
  },
  collect(item: boolean) {
    const t = t0(), p = 0.9 + Math.random() * 0.25;
    blip(520 * p, 300 * p, t, 0.09, 0.16);
    rustle(t, 0.07, 0.05, 1800 + Math.random() * 1200);
    if (item) blip(780 * p, 1170 * p, t + 0.06, 0.12, 0.1, 'triangle');
  },
  buy() {
    const t = t0();
    kalimba(74, t, 0.2, sfxBus);
    kalimba(81, t + 0.08, 0.2, sfxBus);
  },
  upgrade() {
    const t = t0();
    [74, 78, 81, 86].forEach((m, i) => kalimba(m, t + i * 0.07, 0.18, sfxBus));
  },
  cantAfford() {
    blip(220, 180, t0(), 0.12, 0.08, 'triangle');
  },
  treasureAppear() {
    const t = t0();
    [93, 98, 102, 105].forEach((m, i) => blip(hz(m), hz(m) * 1.01, t + i * 0.06, 0.18, 0.05, 'triangle'));
  },
  treasure() {
    const t = t0();
    for (let i = 0; i < 9; i++) kalimba(86 + [0, 4, 7, 12, 7, 12, 16, 19, 24][i], t + i * 0.055, 0.14, sfxBus);
  },
  reborn() {
    const t = t0();
    [62, 66, 69, 73, 78].forEach((m, i) => kalimba(m, t + i * 0.12, 0.2, sfxBus));
    pad([50, 57, 62, 66, 69], t, 3.5);
    for (let i = 0; i < 5; i++) bird(t + 0.6 + i * 0.35);
  },
  welcome() {
    const t = t0();
    [69, 74, 78].forEach((m, i) => kalimba(m, t + i * 0.15, 0.16, sfxBus));
  },
  tab() {
    blip(900, 700, t0(), 0.04, 0.05, 'triangle');
  },
  /** Magnete: ronzio che sale e si apre, come una bobina che si carica. */
  magnet() {
    if (!ctx) return;
    const t = t0();
    blip(70, 220, t, 0.7, 0.16, 'sawtooth');
    blip(140, 440, t + 0.02, 0.6, 0.06, 'square');
    noise(t, 0.6, 0.05, 1800, 'bandpass', 6);
    [74, 81].forEach((m, i) => blip(hz(m), hz(m), t + 0.45 + i * 0.07, 0.2, 0.05, 'triangle'));
  },
  /** Onda d'urto: botta bassa, soffio d'aria che si allarga, sferragliare. */
  shock() {
    if (!ctx) return;
    const t = t0();
    blip(120, 32, t, 0.5, 0.42, 'sine');
    blip(240, 60, t, 0.18, 0.12, 'triangle');
    noise(t, 0.7, 0.22, 900, 'lowpass', 0.7, sfxBus, 0.002);
    noise(t + 0.05, 0.5, 0.08, 3200, 'bandpass', 1.5);
    for (let i = 0; i < 5; i++) hitMat('metal', 2 + (i % 3), t + 0.12 + i * 0.05 + Math.random() * 0.03, 0.6);
  },
};

// ---------- notte (ciclo giorno-notte, src/daynight.ts) ----------
// Di sera i grilli friniscono anche dove il mondo non è ancora rinato del tutto (più forte sull'erba pulita),
// e ogni tanto passa un gufo. Un suo piccolo orologio, staccato dalla musica.
let night = 0, nightTimer = 0;
/** Quanto è notte, 0 giorno … 1 notte piena. */
export function setNight(n: number) {
  night = n;
  if (!nightTimer && n > 0) nightTimer = setInterval(nightTick, 180) as unknown as number;
}
function nightTick() {
  if (!ctx || ctx.state !== 'running' || night < 0.15) return;
  const amt = (night - 0.15) * (0.35 + life * 0.9);
  if (Math.random() < 0.55) cricket(ctx.currentTime + Math.random() * 0.1, amt * 2.2);
  if (night > 0.7 && Math.random() < 0.006) {
    // gufo: due "uh" morbidi che scendono
    const t = ctx.currentTime + 0.05;
    blip(410, 380, t, 0.28, 0.03, 'sine', ambBus);
    blip(390, 340, t + 0.42, 0.42, 0.028, 'sine', ambBus);
  }
}

// ---------- controllo dei livelli (solo strumenti di test: tools/audio-check.ts) ----------
/**
 * Rende `seconds` di musica (dalla battuta `bar`) con drive e life fissi in un OfflineAudioContext, più, se
 * `hits`, un rifiuto che entra ogni `hits` secondi (sfx.hit plastica, combo in salita): misura picco e RMS.
 * Da usare in una pagina senza audio vero (sostituisce il contesto del modulo).
 */
export async function renderOffline(seconds: number, o: { drive?: number; life?: number; bar?: number; music?: boolean; hits?: number; solo?: typeof solo } = {}) {
  solo = o.solo ?? null;
  const sr = 44100;
  const off = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr);
  ctx = off as unknown as AudioContext;
  pulseWave = null;
  muted = false;
  buildGraph();
  drive = o.drive ?? 0;
  life = o.life ?? 0;
  setLife(life);
  toneFilter.frequency.value = toneHz();
  wind!.g.gain.value = 0;
  hum!.gain.value = 0;
  if (o.music !== false) {
    step = (o.bar ?? 0) * 16;
    nextAt = 0.02;
    scheduleUntil(seconds);
  }
  if (o.hits) {
    let c = 0;
    for (let t = 0.05; t < seconds; t += o.hits) {
      tOff = t;
      // l'accordo del momento, come in gioco
      const barN = Math.floor(t / (STEP * 16)) + (o.bar ?? 0);
      const b = SONG[barN < SONG.length ? barN : LOOP_AT + ((barN - LOOP_AT) % (SONG.length - LOOP_AT))];
      chord = SEC[b.sec].chords[b.bar];
      popAt = -1;
      chimeAt = -1;
      sfx.hit('plastic', 2, (c++ % 40) + 3);
    }
    tOff = 0;
  }
  const buf = await off.startRendering();
  ctx = null;
  let peak = 0, sum = 0, n = 0;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]);
      if (v > peak) peak = v;
      sum += d[i] * d[i];
      n++;
    }
  }
  const rms = Math.sqrt(sum / n), db = (x: number) => +(20 * Math.log10(Math.max(1e-9, x))).toFixed(1);
  return { peak: +peak.toFixed(3), peakDb: db(peak), rms: +rms.toFixed(4), rmsDb: db(rms), clipped: peak >= 1, buf };
}
