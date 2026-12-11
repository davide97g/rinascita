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
.it-map { position: relative; min-height: 0; }
.it-pick canvas { width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
.it-pick canvas.drag { cursor: grabbing; }
.it-zoom { position: absolute; right: 12px; bottom: 12px; display: grid; gap: 6px; }
.it-zoom button { width: 44px; height: 44px; border-radius: 3px; border: 1px solid var(--edge); background: #0d0b08e6; color: var(--ink); font: 800 22px/1 var(--body); }
.it-zoom button.it-all { font: 700 10px var(--mono); }
.it-hint { position: absolute; left: 12px; bottom: 12px; font: 600 11px var(--mono); color: var(--ink-2); background: #0f1218d9; padding: 4px 7px; border-radius: 3px; pointer-events: none; }
.it-card .go:disabled { background: #2a2d34; color: #9aa1b0; border-color: #3a3d45; box-shadow: none; cursor: not-allowed; }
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
  el.innerHTML = `<div class="it-map"><canvas aria-label="Mappa d'Italia"></canvas>
    <div class="it-zoom"><button class="zin" aria-label="Avvicina">+</button><button class="zout" aria-label="Allontana">−</button><button class="it-all" aria-label="Tutta l'Italia">ITALIA</button></div>
    <div class="it-hint">rotella o pizzico per lo zoom · trascina per spostarti</div></div><div class="it-side">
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
  // vista: zoom Z e spostamento (pixel del canvas) sopra la proiezione di base
  let Z = 1, panX = 0, panY = 0;
  const fit = () => {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const ow = cv.width || 1;
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    const w = (B.lon1 - B.lon0) * kx, h = B.lat1 - B.lat0;
    sc = Math.min(cv.width / w, cv.height / h) * 0.94;
    ox = (cv.width - w * sc) / 2;
    oy = (cv.height - h * sc) / 2;
    panX *= cv.width / ow;
    panY *= cv.width / ow;
  };
  const toX = (lon: number) => (ox + (lon - B.lon0) * kx * sc) * Z + panX, toY = (lat: number) => (oy + (B.lat1 - lat) * sc) * Z + panY;
  const ZMAX = 90;
  /** Zoom di un fattore f attorno al punto (mx, my) del canvas. */
  const zoomAt = (f: number, mx: number, my: number) => {
    const z1 = Math.min(ZMAX, Math.max(1, Z * f));
    panX = mx - ((mx - panX) * z1) / Z;
    panY = my - ((my - panY) * z1) / Z;
    Z = z1;
    if (Z === 1) (panX = 0), (panY = 0);
    draw();
  };
  /** Centra un posto con almeno lo zoom z. */
  const focus = (lat: number, lon: number, z: number) => {
    Z = Math.max(Z, z);
    panX = 0;
    panY = 0;
    panX = cv.width / 2 - toX(lon);
    panY = cv.height / 2 - toY(lat);
    draw();
  };
  let sel: Row | null = null;
  const isDone = (r: { lat: number; lon: number }) => o.done.some((d) => km(d, r) < 1);
  function draw() {
    g.fillStyle = '#0f1218';
    g.fillRect(0, 0, cv.width, cv.height);
    const s = Math.max(1, sc / 120), zs = 1 + Math.log2(Z) * 0.55; // i puntini crescono un po' con lo zoom
    const W = cv.width, H = cv.height;
    // raggi delle zone sbloccate
    g.fillStyle = '#f2b13c14';
    for (const d of o.done) {
      g.beginPath();
      g.arc(toX(d.lon), toY(d.lat), (RANGE / 110.57) * sc * Z, 0, Math.PI * 2);
      g.fill();
    }
    // nomi: con lo zoom compaiono città, poi paesi, poi frazioni (senza sovrapporsi)
    const labels: [string, number, number, boolean][] = [];
    for (const r of list) {
      const x = toX(r[2]), y = toY(r[1]);
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
      const ok = reachable({ lat: r[1], lon: r[2] }, o.done);
      g.fillStyle = ok ? (r[3] === 0 ? '#ffd27a' : '#c9973a') : r[3] === 0 ? '#9aa1b0' : '#4a5060';
      const d = (r[3] === 0 ? 2.6 : r[3] === 1 ? 1.5 : 1) * s * zs;
      g.fillRect(x - d / 2, y - d / 2, d, d);
      if ((r[3] === 0 && Z >= 2.5) || (r[3] === 1 && Z >= 7) || (r[3] === 2 && Z >= 22)) labels.push([r[0], x, y, ok]);
    }
    if (labels.length) {
      const fs = Math.round(12 * s);
      g.font = `700 ${fs}px Barlow, sans-serif`;
      g.lineWidth = 3 * s;
      g.strokeStyle = '#0f1218';
      const taken: number[][] = [];
      let n = 0;
      for (const [name, x, y, ok] of labels) {
        const w = g.measureText(name).width, x0 = x + 5 * s, y0 = y - fs / 2;
        if (taken.some((t) => x0 < t[2] && x0 + w > t[0] && y0 < t[3] && y0 + fs > t[1])) continue;
        taken.push([x0 - 2, y0 - 2, x0 + w + 2, y0 + fs + 2]);
        g.fillStyle = ok ? '#f6e2b0' : '#8d93a1';
        g.strokeText(name, x0, y + fs * 0.35);
        g.fillText(name, x0, y + fs * 0.35);
        if (++n > 260) break;
      }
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
    if (Z < 8) focus(r[1], r[2], 8);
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
  const at = (e: { clientX: number; clientY: number }) => {
    const r = cv.getBoundingClientRect(), dpr = cv.width / r.width;
    return [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr, dpr];
  };
  function pick(x: number, y: number, dpr: number) {
    let best: Row | null = null, bd = 18 * dpr;
    for (const p of list) {
      const d = Math.hypot(toX(p[2]) - x, toY(p[1]) - y) * (p[3] === 0 ? 0.6 : p[3] === 1 ? 0.8 : 1); // le città vincono
      if (d < bd) (bd = d), (best = p);
    }
    if (best) select(best);
  }
  // trascina per spostarsi, pizzico per lo zoom, tocco breve per scegliere
  const ptr = new Map<number, [number, number]>();
  let moved = 0, pinch = 0;
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    ptr.set(e.pointerId, [x, y]);
    if (ptr.size === 1) moved = 0;
    if (ptr.size === 2) {
      const [a, b] = [...ptr.values()];
      pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
      moved = 99;
    }
  });
  cv.addEventListener('pointermove', (e) => {
    const old = ptr.get(e.pointerId);
    if (!old) return;
    const [x, y] = at(e);
    ptr.set(e.pointerId, [x, y]);
    if (ptr.size === 1) {
      moved += Math.hypot(x - old[0], y - old[1]);
      if (moved > 6) {
        cv.classList.add('drag');
        panX += x - old[0];
        panY += y - old[1];
        draw();
      }
    } else if (ptr.size === 2) {
      const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch > 0) zoomAt(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      pinch = d;
    }
  });
  const up = (e: PointerEvent) => {
    if (!ptr.has(e.pointerId)) return;
    ptr.delete(e.pointerId);
    cv.classList.remove('drag');
    if (ptr.size === 0 && moved <= 6 && e.type === 'pointerup') {
      const [x, y, dpr] = at(e);
      pick(x, y, dpr);
    }
    if (ptr.size < 2) pinch = 0;
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [x, y] = at(e);
    zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)), x, y);
  }, { passive: false });
  cv.addEventListener('dblclick', (e) => {
    const [x, y] = at(e);
    zoomAt(2.5, x, y);
  });
  $('.zin').addEventListener('click', () => zoomAt(2, cv.width / 2, cv.height / 2));
  $('.zout').addEventListener('click', () => zoomAt(0.5, cv.width / 2, cv.height / 2));
  $('.it-all').addEventListener('click', () => {
    Z = 1;
    panX = panY = 0;
    draw();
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
    if (o.here) focus(o.here.lat, o.here.lon, 5); // si parte guardando dove si è (e il raggio dei vicini)
    else if (o.done.length) focus(o.done[o.done.length - 1].lat, o.done[o.done.length - 1].lon, 5);
    draw();
    input.focus();
  });
  return done;
}
