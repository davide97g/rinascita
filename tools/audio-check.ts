// Controllo dei livelli della musica e degli effetti, senza ascoltarli: rendering offline (OfflineAudioContext).
// Build: bun build tools/audio-check.ts --outfile tools/out/audio-check.js --target browser
// Apri /audio-check (con `bunx serve tools`; ?full aggiunge il giro intero, ~2 min di rendering): stampa picco, RMS e RMS massimo su finestre da 400 ms per scenario.
import { renderOffline } from '../src/audio';

const BAR = (60 / 112) * 4;
const scenes: [string, number, Parameters<typeof renderOffline>[1]][] = [
  ['intro+A, discarica (life 0, drive 0)', 12 * BAR, { bar: 0, life: 0, drive: 0 }],
  ['A2, mondo rinato (life 1, drive 0)', 8 * BAR, { bar: 12, life: 1, drive: 0 }],
  ['B, frenesia (life 1, drive 1)', 8 * BAR, { bar: 20, life: 1, drive: 1 }],
  ['pausa + ripartenza (life .6, drive .3)', 6 * BAR, { bar: 36, life: 0.6, drive: 0.3 }],
  ...(['bass', 'stab', 'lead', 'bells', 'drums'] as const).map((p): [string, number, Parameters<typeof renderOffline>[1]] => [`  solo ${p} (A2, life .6, drive .6)`, 8 * BAR, { bar: 12, life: 0.6, drive: 0.6, solo: p }]),
  ['solo effetti: rifiuti ogni 0,12 s con la combo', 6 * BAR, { music: false, hits: 0.12, life: 0.6 }],
  ['musica + effetti (life .6, drive .6)', 6 * BAR, { bar: 4, life: 0.6, drive: 0.6, hits: 0.12 }],
  ...(location.search.includes('full') ? [['giro intero (56 battute, life .6, drive .3)', 56 * BAR, { bar: 0, life: 0.6, drive: 0.3 }] as [string, number, Parameters<typeof renderOffline>[1]]] : []),
];
const out: string[] = [];
const res: Record<string, unknown>[] = [];
for (const [name, sec, o] of scenes) {
  let r: Awaited<ReturnType<typeof renderOffline>>;
  try {
    r = await renderOffline(sec, o);
  } catch (e) {
    out.push(`${name}: ERRORE ${(e as Error).stack || e}`);
    document.getElementById('info')!.textContent = out.join('\n');
    continue;
  }
  // RMS massimo su finestre da 400 ms
  const d0 = r.buf.getChannelData(0), d1 = r.buf.getChannelData(1), W = Math.round(0.4 * r.buf.sampleRate);
  let maxW = 0;
  for (let i = 0; i + W < d0.length; i += W / 2) {
    let s = 0;
    for (let k = i; k < i + W; k++) s += (d0[k] * d0[k] + d1[k] * d1[k]) / 2;
    maxW = Math.max(maxW, Math.sqrt(s / W));
  }
  const maxWdb = +(20 * Math.log10(maxW)).toFixed(1);
  out.push(`${name.padEnd(48)} ${sec.toFixed(1)} s  picco ${r.peak} (${r.peakDb} dB)  RMS ${r.rmsDb} dB  RMS max 400ms ${maxWdb} dB${r.clipped ? '  CLIP!' : ''}`);
  res.push({ name, peakDb: r.peakDb, rmsDb: r.rmsDb, maxWdb, clipped: r.clipped });
  document.getElementById('info')!.textContent = out.join('\n');
}
(window as any).__result = res;
console.log(out.join('\n'));
