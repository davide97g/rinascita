// Il finale di un mondo: quando è pulito (PRESTIGE_AT) la camera sale sopra il mondo, partono i fuochi d'artificio
// e arriva la pagella (tempo, rifiuti, esplorazione e, insieme, la classifica della squadra). Poi si parte per il
// mondo nuovo (da soli o tutta la squadra) o si resta ancora un po'. Qui fuochi e DOM; main fa la regia.
import * as THREE from 'three';
import { fmtKg, fmtTime } from './format';

// ---------- fuochi d'artificio: un solo Points, razzi che salgono e scoppiano ----------
const CAP = 4000;
const COLORS = [0xffc21a, 0xff3b2e, 0x4fe04a, 0x2fb8ff, 0xff4fc8, 0xfff2c0, 0xff8a1a, 0xa45cff];
type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; r: number; g: number; b: number; rocket: boolean; trail: number };

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, '#fff');
  gr.addColorStop(0.25, '#ffffffdd');
  gr.addColorStop(0.55, '#ffffff40');
  gr.addColorStop(1, '#fff0');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createFireworks(scene: THREE.Scene, onBoom?: () => void) {
  const pos = new Float32Array(CAP * 3), col = new Float32Array(CAP * 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  // di giorno l'additivo sparisce nel cielo chiaro: colori pieni con trasparenza (il bloom li fa brillare lo stesso)
  const mat = new THREE.PointsMaterial({ size: 3.1, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, fog: false });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.visible = false;
  pts.renderOrder = 5;
  scene.add(pts);
  const live: Spark[] = [];
  const tmp = new THREE.Color();

  function add(s: Spark) {
    if (live.length < CAP) live.push(s);
  }
  /** Un razzo da (x, y, z) che scoppia a `h` metri più su. */
  function launch(x: number, y: number, z: number, h = 45) {
    const c = tmp.setHex(COLORS[(Math.random() * COLORS.length) | 0]);
    const vy = Math.sqrt(2 * 22 * h);
    add({ x, y, z, vx: (Math.random() - 0.5) * 3, vy, vz: (Math.random() - 0.5) * 3, life: vy / 22, max: vy / 22, r: c.r, g: c.g, b: c.b, rocket: true, trail: 0 });
    pts.visible = true;
  }
  function burst(s: Spark) {
    const n = 160 + ((Math.random() * 90) | 0), sp = 16 + Math.random() * 12;
    const two = Math.random() < 0.35 ? tmp.setHex(COLORS[(Math.random() * COLORS.length) | 0]).clone() : null;
    for (let i = 0; i < n; i++) {
      // direzioni sulla sfera, velocità quasi uguali: una palla che si apre
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, k = Math.sqrt(1 - u * u), v = sp * (0.85 + Math.random() * 0.15);
      const c = two && i % 2 ? two : { r: s.r, g: s.g, b: s.b };
      const max = 1.4 + Math.random() * 0.9;
      add({ x: s.x, y: s.y, z: s.z, vx: k * Math.cos(a) * v, vy: u * v, vz: k * Math.sin(a) * v, life: max, max, r: c.r, g: c.g, b: c.b, rocket: false, trail: 0 });
    }
    onBoom?.();
  }
  function update(dt: number) {
    if (!pts.visible) return;
    dt = Math.min(dt, 0.05);
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i];
      s.life -= dt;
      if (s.rocket) {
        s.vy -= 22 * dt;
        s.trail -= dt;
        if (s.trail <= 0) {
          // scia di scintille gialle
          s.trail = 0.05;
          add({ x: s.x, y: s.y, z: s.z, vx: (Math.random() - 0.5) * 2, vy: -2, vz: (Math.random() - 0.5) * 2, life: 0.35, max: 0.7, r: 1, g: 0.75, b: 0.35, rocket: false, trail: 0 });
        }
        if (s.life <= 0) burst(s);
      } else {
        const drag = Math.exp(-1.6 * dt);
        s.vx *= drag;
        s.vz *= drag;
        s.vy = s.vy * drag - 6 * dt;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.life <= 0) {
        live[i] = live[live.length - 1];
        live.pop();
      }
    }
    for (let i = 0; i < live.length; i++) {
      const s = live[i], k = s.rocket ? 1 : Math.min(1, (s.life / s.max) * 1.6);
      // scintillio sul finire
      const tw = s.rocket || s.life > s.max * 0.4 || Math.random() > 0.3 ? 1 : 0.2;
      pos[i * 3] = s.x;
      pos[i * 3 + 1] = s.y;
      pos[i * 3 + 2] = s.z;
      col[i * 4] = s.r;
      col[i * 4 + 1] = s.g;
      col[i * 4 + 2] = s.b;
      col[i * 4 + 3] = k * tw;
    }
    geo.setDrawRange(0, live.length);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    if (!live.length) pts.visible = false;
  }
  return { launch, update, get busy() { return live.length > 0; } };
}

// ---------- pagella ----------
export type FinaleInfo = {
  world: string; // mondo pulito
  pct: number; // quanto è pulito (0..1)
  next: string; // prossimo mondo
  nextBonus: string; // "×1,5"
  time: number; // secondi
  timeLabel: string;
  kg: number; // rifiuti del mondo raccolti
  stats: [string, string][];
  team?: { nick: string; kg: number; you: boolean; online: boolean }[];
  robots?: number;
  /** null: niente bottone (es. server coop vecchio), con il motivo. */
  travel: { label: string; sure: string; go: () => void } | { off: string };
  onClose: () => void;
};

let styled = false;
function style() {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = `
.fin-title { position: fixed; inset: 0; z-index: 27; display: grid; place-items: center; pointer-events: none; text-align: center; }
.fin-title > div { transform: scale(.6); opacity: 0; transition: transform 1s cubic-bezier(.2,1.6,.4,1), opacity .6s; }
.fin-title.on > div { transform: scale(1); opacity: 1; }
.fin-title.off > div { transform: scale(1.15) translateY(-30vh); opacity: 0; transition: transform 1.2s ease-in, opacity 1s; }
.fin-title .e { font: 700 clamp(12px, 1.6vw, 15px) var(--mono); letter-spacing: .3em; color: var(--yellow); text-transform: uppercase; text-shadow: 0 2px 8px #000c; }
.fin-title .t { font: 900 clamp(52px, 11vw, 130px)/.9 var(--head); text-transform: uppercase; letter-spacing: .04em; color: #fff;
  text-shadow: 0 0 30px #8fd46a, 0 4px 0 #2f6b1d, 0 10px 30px #000b; }
.fin-title .s { font: 800 clamp(18px, 3vw, 28px) var(--head); letter-spacing: .12em; text-transform: uppercase; color: var(--green); text-shadow: 0 2px 10px #000; margin-top: 8px; }
.fin-card { position: fixed; z-index: 26; left: 50%; top: 50%; transform: translate(-50%, -46%); opacity: 0; transition: transform .6s cubic-bezier(.2,1.3,.4,1), opacity .4s;
  width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; background: var(--paper-2); border: 1px solid var(--edge); border-radius: 4px;
  box-shadow: var(--shadow), 0 0 60px #8fd46a33; padding: 18px 18px 16px; display: grid; gap: 12px; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
.fin-card.on { transform: translate(-50%, -50%); opacity: 1; }
.fin-card .e { font: 700 11px var(--mono); letter-spacing: .25em; color: var(--green); text-transform: uppercase; }
.fin-card h2 { margin: 0; font: 900 clamp(30px, 6vw, 42px)/1 var(--head); text-transform: uppercase; letter-spacing: .05em; }
.fin-card .big { font: 800 clamp(26px, 5vw, 34px) var(--mono); color: var(--yellow); text-shadow: var(--glow); }
.fin-card .big small { font: 600 12px var(--mono); color: var(--ink-2); margin-left: 8px; }
.fin-card .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 6px; }
.fin-card .st { background: #0d0b08; border: 1px solid var(--line); border-radius: 3px; padding: 7px 9px; }
.fin-card .st b { display: block; font: 700 16px var(--mono); color: var(--ink); font-variant-numeric: tabular-nums; }
.fin-card .st span { font: 600 10px var(--mono); color: var(--ink-2); text-transform: uppercase; letter-spacing: .1em; }
.fin-card .team { display: grid; gap: 4px; }
.fin-card .team h3 { margin: 0 0 2px; font: 800 16px var(--head); text-transform: uppercase; letter-spacing: .1em; color: var(--ink-2); }
.fin-card .tr { display: grid; grid-template-columns: 26px minmax(0,1fr) auto; gap: 8px; align-items: center; font: 700 14px var(--body); }
.fin-card .tr .n { font: 800 13px var(--mono); color: var(--ink-2); text-align: right; }
.fin-card .tr .k { font: 700 13px var(--mono); font-variant-numeric: tabular-nums; }
.fin-card .tr.mvp { color: var(--yellow); }
.fin-card .tr.mvp .n { color: var(--yellow); }
.fin-card .tr.you .nm::after { content: " (tu)"; color: var(--ink-2); font-weight: 600; }
.fin-card .tr.off { opacity: .55; }
.fin-card .mvp-tag { font: 700 10px var(--mono); color: #1b1309; background: var(--yellow); border-radius: 2px; padding: 1px 5px; margin-left: 6px; letter-spacing: .1em; }
.fin-card .next { font: 600 13px var(--body); color: var(--ink-2); }
.fin-card .next b { color: var(--ink); }
.fin-card .btns { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.fin-card .btns .big-btn { flex: 1 1 auto; }
.fin-card .off-note { font: 600 12px var(--mono); color: var(--ink-2); }`;
  document.head.appendChild(st);
}

/** Il titolone "MONDO PULITO!" (si chiude da solo). */
export function finaleTitle(world: string, team: boolean, ms = 3600) {
  style();
  const el = document.createElement('div');
  el.className = 'fin-title';
  el.innerHTML = `<div><div class="e">Mondo pulito</div><div class="t"></div><div class="s"></div></div>`;
  (el.querySelector('.s') as HTMLElement).textContent = world;
  (el.querySelector('.t') as HTMLElement).textContent = team ? "Ce l'avete fatta!" : "Ce l'hai fatta!";
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  setTimeout(() => el.classList.add('off'), ms);
  setTimeout(() => el.remove(), ms + 1300);
  return el;
}

/** La pagella: statistiche, classifica della squadra, viaggio o "resto qui". */
export function finaleCard(o: FinaleInfo) {
  style();
  document.querySelector('.fin-card')?.remove();
  const el = document.createElement('div');
  el.className = 'fin-card';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'finH');
  const t = (tag: string, cls: string, text: string) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.textContent = text;
    return e;
  };
  el.append(t('div', 'e', `Mondo pulito al ${Math.floor(o.pct * 1000) / 10}%`.replace('.', ',')));
  const h = t('h2', '', o.world);
  h.id = 'finH';
  el.append(h);
  const big = t('div', 'big', fmtKg(o.kg));
  big.append(t('small', '', 'di rifiuti tolti dal mondo'));
  el.append(big);
  const grid = t('div', 'grid', '');
  for (const [k, v] of [[o.timeLabel, fmtTime(o.time)], ...o.stats] as [string, string][]) {
    const s = t('div', 'st', '');
    s.append(t('b', '', v), t('span', '', k));
    grid.append(s);
  }
  el.append(grid);
  if (o.team?.length) {
    const box = t('div', 'team', '');
    box.append(t('h3', '', 'La squadra'));
    const rows = o.team.slice().sort((a, b) => b.kg - a.kg);
    rows.forEach((p, i) => {
      const r = t('div', 'tr' + (i === 0 ? ' mvp' : '') + (p.you ? ' you' : '') + (p.online ? '' : ' off'), '');
      const nm = t('span', 'nm', p.nick);
      if (i === 0) nm.append(t('span', 'mvp-tag', 'MVP'));
      r.append(t('span', 'n', `${i + 1}.`), nm, t('span', 'k', fmtKg(p.kg)));
      box.append(r);
    });
    if (o.robots) {
      const r = t('div', 'tr', '');
      r.append(t('span', 'n', '⚙'), t('span', 'nm', 'Robot della squadra'), t('span', 'k', fmtKg(o.robots)));
      box.append(r);
    }
    el.append(box);
  }
  const next = t('div', 'next', '');
  next.append('Prossimo mondo: ', t('b', '', o.next), ` · crediti e robot ${o.nextBonus} per sempre. Si riparte con la bocchetta, senza crediti, robot e bonus.`);
  el.append(next);
  const btns = t('div', 'btns', '');
  const stay = t('button', 'ghost', 'Resto qui ancora');
  const close = () => {
    el.classList.remove('on');
    setTimeout(() => el.remove(), 400);
    o.onClose();
  };
  stay.onclick = close;
  if ('off' in o.travel) {
    btns.append(stay, t('div', 'off-note', o.travel.off));
  } else {
    const tr = o.travel;
    const go = t('button', 'big-btn', tr.label) as HTMLButtonElement;
    go.onclick = () => {
      if (!go.dataset.sure) {
        go.dataset.sure = '1';
        go.textContent = tr.sure;
        return;
      }
      go.disabled = true;
      el.remove();
      tr.go();
    };
    btns.append(go, stay);
  }
  el.append(btns);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  (btns.querySelector('button') as HTMLButtonElement).focus();
  return { close };
}
