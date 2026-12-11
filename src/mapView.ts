// Mappa grande, apribile ovunque (tasto Tab o bottone Mappa): non serve andare in officina.
// In partita insieme mostra gli altri giocatori: passandoci sopra si accendono, toccandoli propone di raggiungerli
// e Bidino ci arriva in un lampo. Dalla stessa mappa si cambia il proprio nome.
export type MapPlayer = { pid: string; nick: string; x: number; z: number };
export type MapCtx = {
  /** Disegna la mappa (quadrato da 460 unità) sul canvas. */
  draw: (cv: HTMLCanvasElement, hl: { hover?: string | null; sel?: string | null; t?: number }) => void;
  /** Altri giocatori visibili (vuoto da soli). */
  players: () => MapPlayer[];
  half: number; // metà del lato del mondo in metri
  world: number; // lato del mondo
  me: () => string; // il proprio nome
  rename: () => void;
  go: (p: MapPlayer) => void;
  title: () => string;
  opened?: (on: boolean) => void;
};

const CSS = `
.bigmap { position: fixed; inset: 0; z-index: 45; background: #0d0b08e8; display: grid; grid-template-columns: minmax(0, 1fr) min(300px, 100%); gap: 0; color: var(--ink); }
.bigmap .bm-c { display: grid; place-items: center; padding: 14px; min-height: 0; position: relative; }
.bigmap canvas { width: min(100%, calc(100dvh - 28px)); aspect-ratio: 1; border: 1px solid var(--edge); border-radius: 3px; background: #2f8fb8; touch-action: none; }
.bigmap canvas.hot { cursor: pointer; }
.bigmap .bm-side { border-left: 1px solid var(--line); background: var(--paper-2); padding: 16px; display: grid; gap: 12px; align-content: start; overflow: auto; }
.bigmap h2 { margin: 0; font: 900 30px/1 var(--head); text-transform: uppercase; letter-spacing: .05em; }
.bigmap .bm-me { display: flex; gap: 8px; align-items: center; justify-content: space-between; font: 700 14px var(--body); }
.bigmap .bm-me b { font: 800 15px var(--body); color: var(--yellow); }
.bigmap .bm-list { display: grid; gap: 4px; }
.bigmap .bm-list button { display: flex; justify-content: space-between; align-items: center; gap: 8px; text-align: left; background: #0d0b08; color: var(--ink); border: 1px solid var(--line); border-radius: 3px; padding: 8px 10px; font: 700 14px var(--body); cursor: pointer; }
.bigmap .bm-list button:hover, .bigmap .bm-list button:focus-visible, .bigmap .bm-list button.on { border-color: var(--yellow); outline: none; }
.bigmap .bm-list small { font: 600 11px var(--mono); color: var(--ink-2); }
.bigmap .bm-note { font: 600 12px var(--mono); color: var(--ink-2); }
.bigmap .bm-ask { position: absolute; left: 50%; bottom: 28px; transform: translateX(-50%); background: var(--paper); border: 1px solid var(--yellow); border-radius: 3px; box-shadow: var(--shadow); padding: 12px 14px; display: grid; gap: 10px; min-width: min(320px, 90vw); text-align: center; }
.bigmap .bm-ask p { margin: 0; font: 800 18px var(--body); }
.bigmap .bm-ask div { display: flex; gap: 8px; justify-content: center; }
.bigmap .bm-x { justify-self: start; }
@media (max-width: 760px) { .bigmap { grid-template-columns: 1fr; grid-template-rows: minmax(0, 1fr) auto; } .bigmap .bm-side { border-left: 0; border-top: 1px solid var(--line); max-height: 40dvh; } .bigmap canvas { width: min(100%, 60dvh); } }`;

export function createMapView(ctx: MapCtx) {
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const el = document.createElement('div');
  el.className = 'bigmap';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Mappa');
  el.innerHTML = `<div class="bm-c"><canvas width="920" height="920" aria-label="Mappa del mondo"></canvas>
    <div class="bm-ask" hidden><p></p><div><button class="big-btn bm-go">Vai</button><button class="ghost bm-no">No</button></div></div></div>
    <div class="bm-side"><h2></h2>
      <div class="bm-me"><span>Sei <b></b></span><button class="ghost bm-name">Cambia nome</button></div>
      <div class="bm-note bm-pl"></div><div class="bm-list"></div>
      <div class="bm-note">Tab o Esc per chiudere</div>
      <button class="ghost bm-x">Chiudi</button></div>`;
  document.body.appendChild(el);
  const $ = <T extends HTMLElement>(s: string) => el.querySelector(s) as T;
  const cv = $<HTMLCanvasElement>('canvas'), ask = $('.bm-ask'), list = $('.bm-list');
  let hover: string | null = null, sel: string | null = null, raf = 0, t0 = performance.now(), listSig = '';

  const toCanvas = (p: { x: number; z: number }) => [((p.x + ctx.half) / ctx.world) * cv.width, ((p.z + ctx.half) / ctx.world) * cv.width];
  function hit(e: { clientX: number; clientY: number }) {
    const r = cv.getBoundingClientRect(), k = cv.width / r.width;
    const x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
    let best: MapPlayer | null = null, bd = 26 * k;
    for (const p of ctx.players()) {
      const [px, py] = toCanvas(p), d = Math.hypot(px - x, py - y);
      if (d < bd) (bd = d), (best = p);
    }
    return best;
  }
  function choose(p: MapPlayer | null) {
    sel = p?.pid ?? null;
    ask.hidden = !p;
    if (p) {
      $(".bm-ask p").textContent = `Raggiungi ${p.nick}?`;
      ($('.bm-go') as HTMLButtonElement).focus();
    }
    renderList();
  }
  function renderList() {
    const pl = ctx.players();
    const sig = JSON.stringify([pl.map((p) => [p.pid, p.nick]), sel, ctx.me()]);
    if (sig === listSig) return;
    listSig = sig;
    $('.bm-me b').textContent = ctx.me();
    $('.bm-pl').textContent = pl.length ? 'Trova un giocatore: toccalo qui o sulla mappa.' : 'Da solo: in una partita insieme qui vedi gli altri e puoi andare da loro.';
    list.replaceChildren(
      ...pl.map((p) => {
        const b = document.createElement('button');
        b.className = sel === p.pid ? 'on' : '';
        const n = document.createElement('span');
        n.textContent = p.nick;
        const sm = document.createElement('small');
        sm.textContent = 'raggiungi';
        b.append(n, sm);
        b.onmouseenter = () => (hover = p.pid);
        b.onmouseleave = () => (hover = null);
        b.onclick = () => choose(p);
        return b;
      }),
    );
  }
  function frame() {
    raf = requestAnimationFrame(frame);
    ctx.draw(cv, { hover, sel, t: (performance.now() - t0) / 1000 });
    renderList();
  }
  cv.addEventListener('pointermove', (e) => {
    const p = hit(e);
    hover = p?.pid ?? null;
    cv.classList.toggle('hot', !!p);
    cv.title = p ? `Raggiungi ${p.nick}` : "";
  });
  cv.addEventListener('pointerleave', () => (hover = null));
  cv.addEventListener('click', (e) => choose(hit(e)));
  $('.bm-no').addEventListener('click', () => choose(null));
  $('.bm-go').addEventListener('click', () => {
    const p = ctx.players().find((x) => x.pid === sel);
    if (!p) return choose(null);
    close();
    ctx.go(p);
  });
  $('.bm-name').addEventListener('click', () => ctx.rename());
  $('.bm-x').addEventListener('click', () => close());
  el.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (k === 'escape' || k === 'tab') {
      e.preventDefault();
      e.stopPropagation();
      if (!ask.hidden && k === 'escape') choose(null);
      else close();
    }
  });
  function open(pick?: string) {
    if (!el.hidden) return;
    el.hidden = false;
    $('h2').textContent = ctx.title();
    listSig = '';
    hover = null;
    choose(ctx.players().find((p) => p.pid === pick) ?? null);
    t0 = performance.now();
    frame();
    if (!pick) ($('.bm-x') as HTMLButtonElement).focus();
    ctx.opened?.(true);
  }
  function close() {
    if (el.hidden) return;
    el.hidden = true;
    cancelAnimationFrame(raf);
    ask.hidden = true;
    sel = null;
    ctx.opened?.(false);
  }
  return {
    open,
    close,
    toggle: () => (el.hidden ? open() : close()),
    get isOpen() {
      return !el.hidden;
    },
  };
}

/** Finestrella per cambiare nome (niente prompt del browser): risolve col nome nuovo o null. */
export function askName(current: string): Promise<string | null> {
  return new Promise((res) => {
    const el = document.createElement('div');
    el.className = 'bigmap';
    el.style.zIndex = '70';
    el.style.gridTemplateColumns = '1fr';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="bm-c"><form class="bm-ask" style="position:static;transform:none"><p>Il tuo nome</p>
      <input maxlength="16" autocomplete="nickname" aria-label="Il tuo nome" style="font:700 18px var(--body);padding:10px 12px;border-radius:3px;border:1px solid var(--edge);background:#0d0b08;color:var(--ink)" />
      <div><button class="big-btn" type="submit">Salva</button><button class="ghost" type="button">Annulla</button></div></form></div>`;
    document.body.appendChild(el);
    const input = el.querySelector('input')!, form = el.querySelector('form')!;
    input.value = current;
    const done = (v: string | null) => {
      el.remove();
      res(v);
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.replace(/\s+/g, ' ').trim().slice(0, 16);
      done(v || null);
    });
    (el.querySelector('button[type=button]') as HTMLButtonElement).onclick = () => done(null);
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') done(null);
    });
    requestAnimationFrame(() => (input.focus(), input.select()));
  });
}
