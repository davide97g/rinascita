// La mappa d'Italia: si sceglie il prossimo posto vero da pulire. 15 mila puntini (città, paesi, frazioni da
// art/italia/luoghi.json) disegnano lo Stivale; i posti puliti sono verdi, quelli raggiungibili (entro RANGE km da
// uno pulito, o tutti all'inizio) gialli. Ricerca per nome con suggerimenti, oppure tocco sulla mappa.
import type { RealPlace } from '../game';

export const RANGE = 25; // km: un posto pulito sblocca quelli attorno
type Row = [string, number, number, number]; // nome, lat, lon, tipo (0 città, 1 paese, 2 frazione)
const KIND = ['città', 'paese', 'frazione'];

let rows: Row[] | null = null;
async function load() {
  if (!rows) rows = (await (await fetch('./art/italia/luoghi.json')).json()) as Row[];
  return rows;
}
export const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const dx = (a.lon - b.lon) * 111.32 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180)), dy = (a.lat - b.lat) * 110.57;
  return Math.hypot(dx, dy);
};
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ');
/** Raggiungibile: il primo posto è libero, poi entro RANGE km da uno già pulito. */
export const reachable = (p: { lat: number; lon: number }, done: RealPlace[]) => !done.length || done.some((d) => km(d, p) <= RANGE);

let styled = false;
function style() {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = `
.it-pick { position: fixed; inset: 0; z-index: 28; display: grid; grid-template-columns: minmax(0, 1fr) min(380px, 100%); background: #0f1218f2; color: var(--ink); }
.it-pick canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: crosshair; }
.it-side { border-left: 1px solid var(--line); padding: 16px; display: grid; align-content: start; gap: 12px; overflow: auto; background: var(--paper-2); }
.it-side h2 { margin: 0; font: 900 34px/1 var(--head); text-transform: uppercase; letter-spacing: .05em; }
.it-side p { margin: 0; font: 600 13px var(--body); color: var(--ink-2); }
.it-side input { font: 700 16px var(--body); padding: 10px 12px; border-radius: 3px; border: 1px solid var(--edge); background: #0d0b08; color: var(--ink); width: 100%; }
.it-sug { display: grid; gap: 2px; }
.it-sug button { text-align: left; background: transparent; border: 1px solid transparent; color: var(--ink); padding: 7px 8px; border-radius: 3px; font: 700 14px var(--body); display: flex; justify-content: space-between; gap: 8px; }
.it-sug button:hover, .it-sug button:focus-visible { border-color: var(--edge); background: #ffffff08; outline: none; }
.it-sug small { font: 600 11px var(--mono); color: var(--ink-2); }
.it-sug button.off { opacity: .45; }
.it-card { border: 1px solid var(--edge); border-radius: 3px; padding: 12px; display: grid; gap: 8px; background: #0d0b08; }
.it-card h3 { margin: 0; font: 900 26px/1 var(--head); text-transform: uppercase; letter-spacing: .04em; }
.it-card .why { font: 600 12px var(--mono); color: var(--ink-2); }
.it-legend { font: 600 11px var(--mono); color: var(--ink-2); display: flex; gap: 12px; flex-wrap: wrap; }
.it-legend i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 5px; vertical-align: -1px; }
.it-attr { font: 600 10px var(--mono); color: var(--ink-2); opacity: .7; }
@media (max-width: 760px) { .it-pick { grid-template-columns: 1fr; grid-template-rows: 45dvh 1fr; } .it-side { border-left: 0; border-top: 1px solid var(--line); } }`;
  document.head.appendChild(st);
}

/** Apre la mappa: risolve col posto scelto (o null se si chiude). */
export async function pickPlace(o: { done: RealPlace[]; here?: RealPlace | null; title?: string; cancel?: string }): Promise<RealPlace | null> {
  style();
  const list = await load();
  const el = document.createElement('div');
  el.className = 'it-pick';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<canvas aria-label="Mappa d'Italia"></canvas><div class="it-side">
    <h2></h2><p class="lead"></p>
    <input type="search" placeholder="Cerca un posto: Vicenza, Matera, Bosa…" aria-label="Cerca un posto" autocomplete="off" />
    <div class="it-sug" role="listbox"></div>
    <div class="it-card" hidden><h3></h3><div class="why"></div><button class="big-btn go"></button></div>
    <div class="it-legend"><span><i style="background:#8fd46a"></i>pulito</span><span><i style="background:#f2b13c"></i>raggiungibile</span><span><i style="background:#5b6170"></i>ancora lontano</span></div>
    <button class="ghost cancel"></button>
    <div class="it-attr">Mappe © OpenStreetMap contributors, OpenMapTiles · rilievo Terrarium (Mapzen/AWS)</div>
  </div>`;
  document.body.appendChild(el);
  const $ = <T extends HTMLElement>(s: string) => el.querySelector(s) as T;
  $('h2').textContent = o.title || 'Italia';
  $('.lead').textContent = o.done.length
    ? `Ogni posto pulito sblocca quelli entro ${RANGE} km. Scegli dove andare.`
    : 'Il mondo vero comincia da qui: scegli un posto qualsiasi d’Italia. Casa tua, magari.';
  $('.cancel').textContent = o.cancel || 'Chiudi';
  const cv = $<HTMLCanvasElement>('canvas'), g = cv.getContext('2d')!;
  const input = $<HTMLInputElement>('input'), sug = $('.it-sug'), card = $('.it-card');
  // proiezione: equirettangolare corretta per la latitudine media, Italia centrata
  const B = { lat0: 35.4, lat1: 47.2, lon0: 6.5, lon1: 18.8 }, kx = Math.cos((41.5 * Math.PI) / 180);
  let sc = 1, ox = 0, oy = 0;
  const fit = () => {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    const w = (B.lon1 - B.lon0) * kx, h = B.lat1 - B.lat0;
    sc = Math.min(cv.width / w, cv.height / h) * 0.94;
    ox = (cv.width - w * sc) / 2;
    oy = (cv.height - h * sc) / 2;
  };
  const toX = (lon: number) => ox + (lon - B.lon0) * kx * sc, toY = (lat: number) => oy + (B.lat1 - lat) * sc;
  let sel: Row | null = null;
  const isDone = (r: { lat: number; lon: number }) => o.done.some((d) => km(d, r) < 1);
  function draw() {
    g.fillStyle = '#0f1218';
    g.fillRect(0, 0, cv.width, cv.height);
    const s = Math.max(1, sc / 120);
    // raggi delle zone sbloccate
    g.fillStyle = '#f2b13c14';
    for (const d of o.done) {
      g.beginPath();
      g.arc(toX(d.lon), toY(d.lat), (RANGE / 110.57) * sc, 0, Math.PI * 2);
      g.fill();
    }
    for (const r of list) {
      const ok = reachable({ lat: r[1], lon: r[2] }, o.done);
      g.fillStyle = ok ? (r[3] === 0 ? '#ffd27a' : '#c9973a') : r[3] === 0 ? '#9aa1b0' : '#4a5060';
      const d = (r[3] === 0 ? 2.6 : r[3] === 1 ? 1.5 : 1) * s;
      g.fillRect(toX(r[2]) - d / 2, toY(r[1]) - d / 2, d, d);
    }
    for (const d of o.done) {
      g.fillStyle = '#8fd46a';
      g.beginPath();
      g.arc(toX(d.lon), toY(d.lat), 5 * s, 0, Math.PI * 2);
      g.fill();
    }
    if (o.here) {
      g.strokeStyle = '#fff';
      g.lineWidth = 2 * s;
      g.beginPath();
      g.arc(toX(o.here.lon), toY(o.here.lat), 8 * s, 0, Math.PI * 2);
      g.stroke();
    }
    if (sel) {
      const x = toX(sel[2]), y = toY(sel[1]);
      g.strokeStyle = '#ff6a4d';
      g.lineWidth = 3 * s;
      g.beginPath();
      g.arc(x, y, 10 * s, 0, Math.PI * 2);
      g.stroke();
      g.font = `800 ${Math.round(15 * s)}px Barlow, sans-serif`;
      g.fillStyle = '#fff';
      g.strokeStyle = '#000a';
      g.lineWidth = 4 * s;
      g.strokeText(sel[0], x + 14 * s, y + 5 * s);
      g.fillText(sel[0], x + 14 * s, y + 5 * s);
    }
  }
  let resolve!: (p: RealPlace | null) => void;
  const done = new Promise<RealPlace | null>((r) => (resolve = r));
  const close = (p: RealPlace | null) => {
    removeEventListener('resize', onResize);
    el.remove();
    resolve(p);
  };
  function select(r: Row) {
    sel = r;
    card.hidden = false;
    const ok = reachable({ lat: r[1], lon: r[2] }, o.done), already = isDone({ lat: r[1], lon: r[2] });
    $('h3').textContent = r[0];
    const near = o.done.length ? Math.min(...o.done.map((d) => km(d, { lat: r[1], lon: r[2] }))) : 0;
    $('.why').textContent = `${KIND[r[3]]} · ${r[1].toFixed(3)}, ${r[2].toFixed(3)}` + (o.done.length ? ` · ${Math.round(near)} km dal posto pulito più vicino` : '') + (already ? ' · già pulito' : '');
    const go = $<HTMLButtonElement>('.go');
    go.disabled = !ok || already;
    go.textContent = already ? 'Già pulito' : ok ? `Pulisci ${r[0]}` : `Troppo lontano (max ${RANGE} km)`;
    go.onclick = () => close({ name: r[0], lat: r[1], lon: r[2] });
    draw();
  }
  function suggest() {
    const t = norm(input.value).trim();
    sug.replaceChildren();
    if (t.length < 2) return;
    const hits: Row[] = [];
    for (const r of list) {
      const n = norm(r[0]);
      if (n.startsWith(t) || (t.length > 3 && n.includes(' ' + t))) hits.push(r);
      if (hits.length > 60) break;
    }
    hits.sort((a, b) => Number(!reachable({ lat: b[1], lon: b[2] }, o.done)) - Number(!reachable({ lat: a[1], lon: a[2] }, o.done)) || a[3] - b[3] || a[0].length - b[0].length);
    for (const r of hits.slice(0, 8)) {
      const b = document.createElement('button');
      b.setAttribute('role', 'option');
      if (!reachable({ lat: r[1], lon: r[2] }, o.done)) b.className = 'off';
      const nm = document.createElement('span');
      nm.textContent = r[0];
      const k = document.createElement('small');
      k.textContent = KIND[r[3]] + ' · ' + r[1].toFixed(2) + ', ' + r[2].toFixed(2);
      b.append(nm, k);
      b.onclick = () => select(r);
      sug.appendChild(b);
    }
  }
  input.addEventListener('input', suggest);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') (sug.querySelector('button') as HTMLButtonElement | null)?.click();
  });
  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect(), dpr = cv.width / r.width;
    const x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr;
    let best: Row | null = null, bd = 18 * dpr;
    for (const p of list) {
      const d = Math.hypot(toX(p[2]) - x, toY(p[1]) - y) * (p[3] === 0 ? 0.6 : p[3] === 1 ? 0.8 : 1); // le città vincono
      if (d < bd) (bd = d), (best = p);
    }
    if (best) select(best);
  });
  $('.cancel').addEventListener('click', () => close(null));
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close(null);
  });
  const onResize = () => {
    fit();
    draw();
  };
  addEventListener('resize', onResize);
  requestAnimationFrame(() => {
    fit();
    draw();
    input.focus();
  });
  return done;
}
