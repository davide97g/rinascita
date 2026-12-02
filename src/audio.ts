// Suoni e musica generati con Web Audio, nessun file esterno.
// Musica: "Germogli", ninna nanna originale in Re maggiore (pad morbido, kalimba, basso di legno).
// Il suono segue il mondo: nella discarica vento e ronzio di fabbrica, filtro scuro e kalimba rada;
// man mano che la terra rinasce il filtro si apre, la kalimba riempie la frase, arrivano uccellini e grilli.

let ctx: AudioContext | null = null;
let master: GainNode, musicBus: GainNode, sfxBus: GainNode, ambBus: GainNode;
let padFilter: BiquadFilterNode;
let noiseBuf: AudioBuffer;
let wind: { g: GainNode; f: BiquadFilterNode } | null = null;
let hum: GainNode | null = null;
let muted = false;
let drive = 0; // 0 calma … 1 frenesia: aggiunge strati alla musica
let chord = 0; // accordo che sta suonando: la nota della combo ci sta dentro
let life = 0; // 0 discarica … 1 rinata
const VOL = 0.6;
const KEY = 'rinascita-muted';
try {
  muted = localStorage.getItem(KEY) === '1';
} catch {}

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const t0 = () => (ctx ? ctx.currentTime : 0);

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : VOL;
  master.connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.22;
  musicBus.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.6;
  sfxBus.connect(master);
  ambBus = ctx.createGain();
  ambBus.gain.value = 0.5;
  ambBus.connect(master);
  padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 700;
  padFilter.Q.value = 0.4;
  padFilter.connect(musicBus);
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
  startMusic();
  setLife(life);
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

/** Quanto è rinato il mondo visibile, 0..1: muove vento, ronzio, filtro della musica, animali. */
export function setLife(c: number) {
  life = c;
  if (!ctx) return;
  const t = ctx.currentTime;
  wind!.g.gain.setTargetAtTime(0.16 * (1 - c) ** 1.5, t, 0.5);
  wind!.f.frequency.setTargetAtTime(300 + 200 * Math.sin(t * 0.13) ** 2, t, 1);
  hum!.gain.setTargetAtTime(0.05 * Math.max(0, 1 - c * 1.6), t, 0.5);
  padFilter.frequency.setTargetAtTime(650 + 2600 * c, t, 0.6);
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
      o.connect(g).connect(padFilter);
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
// Accordi (2 battute ciascuno): Re maj7, Si-7, Sol maj7, La6. Kalimba sulla pentatonica di Re.
const CHORDS = [
  { pad: [62, 66, 69, 73], bass: 38, tones: [62, 66, 69, 73, 74, 78] },
  { pad: [59, 62, 66, 69], bass: 35, tones: [59, 62, 66, 69, 71, 74] },
  { pad: [55, 59, 62, 66], bass: 31, tones: [62, 66, 67, 71, 74, 78] },
  { pad: [57, 61, 64, 66], bass: 33, tones: [61, 64, 66, 69, 73, 76] },
];
// motivi in gradi della lista "tones", 8 ottavi a battuta, -1 = pausa
const MOTIFS = [
  [2, -1, 3, -1, 4, -1, 3, -1],
  [4, -1, -1, 3, 2, -1, 0, -1],
  [1, -1, 2, 3, -1, -1, 2, -1],
  [3, -1, 5, -1, 4, 3, -1, -1],
  [0, -1, -1, -1, 2, -1, 1, -1],
  [5, -1, 4, -1, 3, -1, 1, -1],
];
const PHRASE = [0, 1, 2, 4, 3, 1, 5, 4]; // una battuta per voce, 8 battute
const BPM = 76, EIGHTH = 60 / BPM / 2;
let step = 0, nextAt = 0;
function startMusic() {
  nextAt = t0() + 0.2;
  setInterval(schedule, 90);
}
function schedule() {
  if (!ctx || ctx.state !== 'running') return;
  while (nextAt < ctx.currentTime + 0.3) {
    const bar = Math.floor(step / 8) % 8, inBar = step % 8;
    chord = Math.floor(bar / 2);
    const ch = CHORDS[chord];
    drums(inBar, nextAt, ch);
    if (inBar === 0 && bar % 2 === 0) pad(ch.pad, nextAt, EIGHTH * 16);
    if (inBar === 0 || (inBar === 4 && life > 0.4)) bass(ch.bass + (inBar === 4 ? 7 : 0), nextAt);
    const deg = MOTIFS[PHRASE[bar]][inBar];
    // nella discarica la kalimba suona solo le note forti; rinascendo riempie tutta la frase
    const keep = deg >= 0 && (inBar % 4 === 0 || Math.random() < 0.25 + life * 0.75);
    if (keep) kalimba(ch.tones[deg] + (life > 0.85 && bar >= 4 ? 12 : 0), nextAt, 0.12 + 0.06 * life);
    // animali: uccellini dal tramonto in poi, grilli di notte
    if (life > 0.5 && Math.random() < (life - 0.5) * 0.18) bird(nextAt + Math.random() * EIGHTH);
    if (life > 0.8 && inBar % 2 === 0) cricket(nextAt, (life - 0.8) * 5);
    nextAt += EIGHTH;
    step++;
  }
}
/** Strati che arrivano con la combo: charleston, cassa, arpeggio, rullante in frenesia. */
function drums(inBar: number, t: number, ch: (typeof CHORDS)[number]) {
  const d = drive;
  if (d < 0.12) return;
  const half = EIGHTH / 2;
  noise(t, 0.03, 0.035 * d * (inBar % 2 ? 1 : 0.6), 8000, 'highpass', 0.7, musicBus);
  if (d > 0.4) noise(t + half, 0.02, 0.025 * d, 9000, 'highpass', 0.7, musicBus);
  if (d > 0.3 && inBar % 2 === 0) {
    blip(130, 42, t, 0.2, 0.32 * Math.min(1, d * 1.3), 'sine', musicBus);
  }
  if (d > 0.6) {
    for (let k = 0; k < 2; k++) kalimba(ch.tones[(inBar * 2 + k) % ch.tones.length] + 12, t + k * half, 0.05 * d);
    blip(hz(ch.bass + 12), hz(ch.bass + 12), t, EIGHTH * 0.8, 0.1 * d, 'triangle', musicBus);
  }
  if (d > 0.88 && (inBar === 2 || inBar === 6)) {
    noise(t, 0.14, 0.12, 1900, 'bandpass', 0.8, musicBus);
    blip(240, 160, t, 0.08, 0.08, 'triangle', musicBus);
  }
}
/** Intensità della musica 0..1 (combo, frenesia). Sale subito, scende piano. */
export function setDrive(x: number, dt: number) {
  drive += (x - drive) * Math.min(1, dt * (x > drive ? 6 : 0.35));
  if (ctx) padFilter.frequency.setTargetAtTime(650 + 2600 * Math.max(life, drive * 0.8), ctx.currentTime, 0.3);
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
