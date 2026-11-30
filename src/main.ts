// Rinascita: idle game. Bidino ripulisce un mondo-discarica; dove pulisce, la natura rinasce.
import { BOAT_COST, GENS, STAGES, STAGE_BONUS, UPS, type Gen, type Up } from './data';
import { initAudio, isMuted, setLife, sfx, toggleMute } from './audio';
import { fmtKg, fmtTime } from './format';
import * as G from './game';
import { C_START, createWorld } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('c');
const sheet = $('sheet');
const s = G.load();
const world = createWorld(canvas);

// ---------- mondo ----------
let builtStage = -1;
const lastStage = STAGES.length - 1;
function ensureWorld() {
  const st = Math.min(s.stage, lastStage);
  if (st === builtStage) return;
  world.build({ stage: st, coast: st === lastStage });
  builtStage = st;
}
function worldC() {
  if (s.stage > lastStage) return 1;
  const start = s.stage === 0 ? 0 : C_START;
  return start + (1 - start) * G.stageProgress(s);
}
function syncWorld() {
  ensureWorld();
  world.setC(worldC());
  world.setHelpers({ mini: G.owned(s, 'mini'), truck: G.owned(s, 'camion'), drone: G.owned(s, 'droni') });
  world.setGear({ solar: G.has(s, 'sole1'), vac: G.owned(s, 'aspira') > 0, sprout: G.stagesDone(s) >= 1, boat: s.boat });
}

const desktop = () => innerWidth >= 900;
function layout() {
  const w = innerWidth, h = innerHeight;
  if (desktop()) world.resize(w, h, 190, 0);
  else world.resize(w, h, 0, sheet.classList.contains('closed') ? 0 : sheet.getBoundingClientRect().height * 0.42);
}
addEventListener('resize', layout);

// ---------- feedback ----------
function floater(x: number, y: number, text: string, big = false) {
  const el = document.createElement('div');
  el.className = 'fl' + (big ? ' big' : '');
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  $('floaters').appendChild(el);
  setTimeout(() => el.remove(), 950);
}
function toast(text: string) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), 3200);
}
const modalQueue: { eyebrow: string; title: string; big?: string; text: string; ok?: string }[] = [];
function modal(m: (typeof modalQueue)[number]) {
  modalQueue.push(m);
  if (modalQueue.length === 1) showModal();
}
function showModal() {
  const m = modalQueue[0];
  if (!m) return;
  $('mEyebrow').textContent = m.eyebrow;
  $('mTitle').textContent = m.title;
  $('mBig').textContent = m.big || '';
  $('mBig').hidden = !m.big;
  $('mText').textContent = m.text;
  $('mOk').textContent = m.ok || 'Avanti';
  $('modal').hidden = false;
}
$('mOk').addEventListener('click', () => {
  modalQueue.shift();
  $('modal').hidden = true;
  showModal();
});

function regionsReborn(list: number[]) {
  for (const i of list) {
    const next = STAGES[i + 1];
    modal({
      eyebrow: 'Regione rinata',
      title: `${STAGES[i].name} è rinata!`,
      big: `+${Math.round(STAGE_BONUS * 100)}% a tutta la raccolta`,
      text: next ? `Adesso tocca a ${next.name.toLowerCase()}. ${next.blurb}` : 'Tutta la terraferma è rinata. Per andare oltre serve una barca.',
    });
  }
  if (list.length) {
    sfx.reborn();
    syncWorld();
    renderStages();
  }
}

// ---------- tocco ----------
let down: { x: number; y: number; moved: boolean } | null = null;
let tapsSinceStart = 0;
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!down) return;
  const dx = e.clientX - down.x;
  if (!down.moved && Math.abs(dx) + Math.abs(e.clientY - down.y) > 10) down.moved = true;
  if (down.moved) {
    world.rotate(dx);
    down.x = e.clientX;
    down.y = e.clientY;
  }
});
canvas.addEventListener('pointerup', (e) => {
  if (down && !down.moved) collect(e.clientX, e.clientY);
  down = null;
});
function collect(x: number, y: number) {
  if (world.tapTreasure(x, y)) {
    const v = G.treasureValue(s);
    s.treasures++;
    regionsReborn(G.gain(s, v));
    sfx.treasure();
    floater(x, y, `Tesoro! +${fmtKg(v)}`, true);
    toast('Hai trovato un tesoro tra i rifiuti');
    return;
  }
  const item = world.tap(x, y);
  const v = G.tapValue(s) * (item ? 3 : 1);
  s.taps++;
  sfx.collect(item);
  regionsReborn(G.gain(s, v));
  floater(x, y, `+${fmtKg(v)}`, item);
  if (++tapsSinceStart === 6) $('hint').hidden = true;
}

// ---------- pannello ----------
let tab = 'gens';
document.querySelectorAll<HTMLButtonElement>('.tab').forEach((b) =>
  b.addEventListener('click', () => {
    const t = b.dataset.tab!;
    sfx.tab();
    if (t === tab && !desktop()) sheet.classList.toggle('closed');
    else sheet.classList.remove('closed');
    tab = t;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === b));
    (['gens', 'ups', 'world'] as const).forEach((p) => ($(`pane-${p}`).hidden = p !== t));
    setTimeout(layout, 260);
    refresh();
  }),
);

let buyN: 1 | 10 | 0 = 1; // 0 = massimo
const genRows: { g: Gen; row: HTMLElement; n: HTMLElement; out: HTMLElement; btn: HTMLButtonElement }[] = [];
{
  const pane = $('pane-gens');
  const seg = document.createElement('div');
  seg.className = 'seg';
  ([[1, '×1'], [10, '×10'], [0, 'max']] as const).forEach(([n, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.classList.toggle('on', n === 1);
    b.addEventListener('click', () => {
      buyN = n;
      seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      refresh();
    });
    seg.appendChild(b);
  });
  pane.appendChild(seg);
  for (const g of GENS) {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div><h3><span class="n">0</span><span class="nm"></span></h3><p></p><div class="out"></div></div><button class="buy" type="button"></button>`;
    row.querySelector('.nm')!.textContent = g.name;
    row.querySelector('p')!.textContent = g.desc;
    const btn = row.querySelector('button') as HTMLButtonElement;
    btn.addEventListener('click', () => {
      const n = buyN === 0 ? G.maxBuy(s, g) : buyN;
      if (G.buyGen(s, g, n)) {
        sfx.buy();
        syncWorld();
        refresh();
      }
    });
    pane.appendChild(row);
    genRows.push({ g, row, n: row.querySelector('.n')!, out: row.querySelector('.out')!, btn });
  }
}

const upRows: { u: Up; row: HTMLElement; btn: HTMLButtonElement }[] = [];
{
  const pane = $('pane-ups');
  const empty = document.createElement('div');
  empty.className = 'empty';
  empty.id = 'upsEmpty';
  empty.textContent = 'Nessun potenziamento per ora. Continua a raccogliere: ne arrivano di nuovi.';
  pane.appendChild(empty);
  for (const u of [...UPS].sort((a, b) => a.cost - b.cost)) {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div><h3></h3><p></p></div><button class="buy" type="button"></button>`;
    row.querySelector('h3')!.textContent = u.name;
    row.querySelector('p')!.textContent = u.desc;
    const btn = row.querySelector('button') as HTMLButtonElement;
    btn.textContent = fmtKg(u.cost);
    btn.addEventListener('click', () => {
      if (G.buyUp(s, u)) {
        sfx.upgrade();
        syncWorld();
        toast(`${u.name}: fatto`);
        refresh();
      }
    });
    pane.appendChild(row);
    upRows.push({ u, row, btn });
  }
}

const worldPane = $('pane-world');
function renderStages() {
  worldPane.innerHTML = '';
  const h = document.createElement('h4');
  h.textContent = 'Il viaggio';
  worldPane.appendChild(h);
  STAGES.forEach((st, i) => {
    const el = document.createElement('div');
    const state = i < s.stage ? 'done' : i === s.stage ? 'now' : 'next';
    el.className = `stage ${state}`;
    el.innerHTML = `<div class="dot"></div><div><div class="nm"></div><div class="bl"></div></div><div class="st"></div>`;
    el.querySelector('.dot')!.textContent = state === 'done' ? '✓' : String(i + 1);
    el.querySelector('.nm')!.textContent = st.name;
    el.querySelector('.bl')!.textContent = state === 'next' ? 'Ancora sepolta dai rifiuti' : st.blurb;
    el.querySelector('.st')!.textContent = state === 'done' ? 'rinata' : state === 'now' ? '' : fmtKg(st.kg);
    if (state === 'now') el.querySelector('.st')!.id = 'stageNowPct';
    worldPane.appendChild(el);
  });
  const sea = document.createElement('div');
  sea.className = 'row' + (s.stage >= STAGES.length ? '' : ' locked');
  sea.innerHTML = `<div><h3>La barca</h3><p></p></div><button class="buy" type="button" id="boatBtn"></button>`;
  sea.querySelector('p')!.textContent = s.boat
    ? 'Pronta sulla spiaggia. Il mare arriva con il prossimo capitolo.'
    : 'Il mare è pieno di isole di plastica. Per ripulirlo serve una barca, e si costruisce solo quando tutta la terraferma è rinata.';
  const bb = sea.querySelector('button') as HTMLButtonElement;
  bb.hidden = s.boat;
  bb.textContent = fmtKg(BOAT_COST);
  bb.addEventListener('click', () => {
    if (G.buyBoat(s)) {
      sfx.reborn();
      syncWorld();
      renderStages();
      modal({ eyebrow: 'Fine del primo capitolo', title: 'La barca è pronta', text: 'Bidino la guarda dalla spiaggia. Il mare è il prossimo capitolo: arriva con un aggiornamento. Intanto gli aiutanti continuano a raccogliere.', ok: 'Che bello' });
    }
  });
  worldPane.appendChild(sea);
  const h2 = document.createElement('h4');
  h2.textContent = 'Statistiche';
  worldPane.appendChild(h2);
  const st = document.createElement('div');
  st.className = 'stats';
  st.id = 'stats';
  worldPane.appendChild(st);
  const reset = document.createElement('button');
  reset.className = 'ghost';
  reset.type = 'button';
  reset.textContent = 'Ricomincia da zero';
  let armed = 0;
  reset.addEventListener('click', () => {
    if (Date.now() - armed < 4000) {
      G.wipe();
      saving = false;
      location.reload();
      return;
    }
    armed = Date.now();
    reset.classList.add('warn');
    reset.textContent = 'Tocca ancora: cancelli tutto';
    setTimeout(() => {
      reset.classList.remove('warn');
      reset.textContent = 'Ricomincia da zero';
    }, 4000);
  });
  worldPane.appendChild(reset);
}

function refresh() {
  const r = G.rate(s);
  $('kg').textContent = fmtKg(s.kg);
  $('rate').textContent = r > 0 ? `+${fmtKg(r)} al secondo` : 'tocca per raccogliere';
  const st = STAGES[Math.min(s.stage, lastStage)];
  const p = G.stageProgress(s);
  $('rname').textContent = s.stage > lastStage ? 'Terraferma rinata' : st.name;
  $('rbar').style.width = `${(p * 100).toFixed(2)}%`;
  $('rpct').textContent = s.stage > lastStage ? 'rinata' : `${Math.floor(p * 100)}% rinata`;
  $('regionCard').title = `${fmtKg(s.stageKg)} di ${fmtKg(st.kg)}`;
  $('rvita').innerHTML = `vita <b>+${Math.round(STAGE_BONUS * 100 * G.stagesDone(s))}%</b>`;

  const teaser = GENS.findIndex((_, i) => !G.genVisible(s, i));
  genRows.forEach((x, i) => {
    const vis = G.genVisible(s, i);
    x.row.hidden = !vis && i !== teaser;
    x.row.classList.toggle('locked', !vis);
    if (!vis) {
      x.row.querySelector('.nm')!.textContent = '???';
      x.row.querySelector('p')!.textContent = 'Raccogli ancora un po’ per scoprirlo.';
      x.out.textContent = '';
      x.n.textContent = '';
      x.btn.disabled = true;
      x.btn.innerHTML = `${fmtKg(x.g.base)}`;
      return;
    }
    x.row.querySelector('.nm')!.textContent = x.g.name;
    x.row.querySelector('p')!.textContent = x.g.desc;
    const own = G.owned(s, x.g.id);
    x.n.textContent = String(own);
    const each = x.g.rate * G.genMult(s, x.g.id) * G.globalMult(s);
    x.out.textContent = own ? `${fmtKg(G.genRate(s, x.g))}/s in tutto · ${fmtKg(each)}/s l’uno` : `${fmtKg(each)}/s l’uno`;
    const n = buyN === 0 ? Math.max(1, G.maxBuy(s, x.g)) : buyN;
    const c = G.cost(s, x.g, n);
    x.btn.disabled = c > s.kg;
    x.btn.innerHTML = `Compra ${n > 1 ? '×' + n : ''}<small>${fmtKg(c)}</small>`;
  });

  let avail = 0, affordable = 0;
  upRows.forEach((x) => {
    const ok = G.upAvailable(s, x.u);
    x.row.hidden = !ok;
    if (ok) {
      avail++;
      x.btn.disabled = x.u.cost > s.kg;
      if (!x.btn.disabled) affordable++;
    }
  });
  $('upsEmpty').hidden = avail > 0;
  const badge = $('upBadge');
  badge.hidden = affordable === 0;
  badge.textContent = String(affordable);

  const now = document.getElementById('stageNowPct');
  if (now) now.textContent = `${Math.floor(p * 100)}%`;
  const boatBtn = document.getElementById('boatBtn') as HTMLButtonElement | null;
  if (boatBtn) boatBtn.disabled = !G.canBoat(s) || s.kg < BOAT_COST;
  const stats = document.getElementById('stats');
  if (stats)
    stats.innerHTML = [
      ['Raccolti in tutto', fmtKg(s.total)],
      ['Al secondo', fmtKg(r)],
      ['Un tocco vale', fmtKg(G.tapValue(s))],
      ['Tocchi', String(s.taps)],
      ['Tesori trovati', String(s.treasures)],
      ['In gioco da', fmtTime((Date.now() - s.started) / 1000)],
      ['A gioco chiuso', `${Math.round(G.offlineRate(s) * 100)}%`],
    ]
      .map(([k, v]) => `<span>${k}</span><b>${v}</b>`)
      .join('');
}

// ---------- audio: parte al primo tocco (i browser lo vogliono così), M o il bottone per il muto ----------
addEventListener('pointerdown', () => initAudio(), { capture: true });
const muteBtn = $<HTMLButtonElement>('mute');
const showMute = () => {
  muteBtn.textContent = isMuted() ? '♪ spento' : '♪';
  muteBtn.setAttribute('aria-pressed', String(isMuted()));
};
muteBtn.addEventListener('click', () => {
  initAudio();
  toggleMute();
  showMute();
});
addEventListener('keydown', (e) => {
  if (e.key === 'm' || e.key === 'M') {
    initAudio();
    toggleMute();
    showMute();
  }
});
showMute();

// ---------- tempo, salvataggi, gioco chiuso ----------
let saving = true;
const persist = () => saving && G.save(s);
function welcomeBack(seconds: number) {
  if (seconds < 30) return;
  const before = s.stage;
  const r = G.catchUp(s, seconds);
  if (r.got <= 0) return;
  sfx.welcome();
  modal({
    eyebrow: 'Bentornato',
    title: `Sei stato via ${fmtTime(r.seconds)}`,
    big: `+${fmtKg(r.got)}`,
    text:
      `Mentre eri via gli aiutanti hanno continuato a raccogliere${G.offlineRate(s) < 1 ? ' (al 60%: i Turni di notte li portano al 100%)' : ''}.` +
      (s.stage > before ? ` E nel frattempo ${s.stage - before === 1 ? 'una regione è rinata' : `${s.stage - before} regioni sono rinate`}!` : ''),
    ok: 'Si riparte',
  });
  if (s.stage > before) regionsReborn([]);
}
welcomeBack((Date.now() - s.last) / 1000);
setInterval(persist, 5000);
addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});
renderStages();
syncWorld();
layout();
refresh();
if (s.taps > 5) $('hint').hidden = true;

let nextTreasure = 40 + Math.random() * 40;
let clock = 0;
let lastWall = Date.now();
let lastUi = 0;
let lastLife = 0;
let lastRegionBuild = s.stage;
function frame(now: number) {
  const wall = Date.now();
  let econ = (wall - lastWall) / 1000;
  lastWall = wall;
  if (econ > 10) {
    // la scheda è rimasta in background: conta come gioco chiuso
    welcomeBack(econ);
    econ = 0;
  }
  const done = G.gain(s, G.rate(s) * econ);
  if (done.length) regionsReborn(done);
  if (s.stage !== lastRegionBuild) {
    lastRegionBuild = s.stage;
    syncWorld();
  }
  world.setC(worldC());
  if (now - lastLife > 500) {
    lastLife = now;
    setLife(worldC());
  }
  const dt = Math.min(0.05, econ || 0.016);
  clock += dt;
  if (clock > nextTreasure && !world.treasureOn) {
    world.spawnTreasure(20);
    sfx.treasureAppear();
    nextTreasure = clock + G.treasureEvery(s) * (0.7 + Math.random() * 0.6);
  }
  world.frame(dt);
  if (now - lastUi > 150) {
    lastUi = now;
    refresh();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
