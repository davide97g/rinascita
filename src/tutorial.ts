// Tutorial dell'apertura: pochi passi in una scheda in basso, con una freccia che indica dove guardare
// (il bottone ASPIRA, l'isola ecologica, l'officina, la Pinza). Il passo sta nel salvataggio (State.tut);
// si può saltare. Nessuna dipendenza da three: main.ts passa i getter e la proiezione a schermo.
import { TOOLS, TRASH } from './data';
import { TUT_DONE, gear, type State } from './game';
import { fmtKg } from './format';

export type TutHost = {
  s: () => State;
  hasPad: boolean;
  shopOpen: () => boolean;
  /** Isola ecologica aperta più vicina (dove scaricare). */
  station: () => { x: number; z: number; y: number };
  /** Officina più vicina (dove si compra). */
  bench: () => { x: number; z: number; y: number };
  /** Punto del mondo a schermo (px); behind = dietro la camera. */
  toScreen: (x: number, y: number, z: number) => { x: number; y: number; behind: boolean };
  save: () => void;
};

const enum Step {
  Suck = 0, // tieni premuto / tocca ASPIRA
  Fill = 1, // riempi il cestino di polvere
  Unload = 2, // portalo all'isola ecologica
  Shop = 3, // compra la Pinza
  Cans = 4, // ora le lattine
  Bravo = 5, // finito: due parole e via
}
const STEPS = 5; // passi numerati (il "bravo" non conta)
const CANS = 5; // pezzi di forza 1 da aspirare nel passo Cans

const CSS = `
.tut { position: fixed; z-index: 8; left: 50%; transform: translateX(-50%); bottom: calc(96px + env(safe-area-inset-bottom, 0px)); width: min(92vw, 440px);
  background: var(--paper); border: 3px solid var(--line); border-radius: 16px; box-shadow: var(--shadow); padding: 9px 12px 10px; display: grid; gap: 5px; pointer-events: none; animation: tutin .35s ease-out; }
.tut.tpad { bottom: calc(var(--pad) + 12px); }
.tut .tt { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 10.5px; font-weight: 900; letter-spacing: .12em; text-transform: uppercase; color: var(--green-d); }
.tut .tx { font-family: var(--head); font-size: clamp(17px, 2.4vw, 21px); line-height: 1.15; text-wrap: balance; }
.tut .bar { margin: 2px 0 0; }
.tut .bar i { background: linear-gradient(#8fd0ff, var(--blue)); }
.tut .pv { font-size: 11.5px; font-weight: 900; color: var(--ink-2); font-variant-numeric: tabular-nums; }
.tut .skip { pointer-events: auto; background: transparent; border: 2px solid var(--line); border-radius: 9px; padding: 1px 8px; font: 900 11px var(--body); letter-spacing: 0; text-transform: none; color: var(--ink-2); }
.tut.bravo { background: #dcffd4; }
@keyframes tutin { from { transform: translate(-50%, 14px); opacity: 0; } }
.tutp { position: fixed; z-index: 10; left: 0; top: 0; pointer-events: none; display: grid; justify-items: center; gap: 2px; }
.tutp .ar { width: 0; height: 0; border-left: 15px solid transparent; border-right: 15px solid transparent; border-top: 24px solid var(--yellow); filter: drop-shadow(0 3px 0 var(--line)) drop-shadow(0 -2px 0 var(--line)); animation: tutb .7s ease-in-out infinite alternate; }
.tutp .lb { font-family: var(--head); font-size: 15px; color: #fff; -webkit-text-stroke: 1.5px var(--line); paint-order: stroke fill; white-space: nowrap; }
.tutp.up .ar { order: -1; transform: rotate(180deg); animation-name: tutbu; }
@keyframes tutb { to { translate: 0 8px; } }
@keyframes tutbu { to { translate: 0 -8px; } }
.tutr { position: fixed; z-index: 10; left: 0; top: 0; pointer-events: none; width: 0; height: 0; }
.tutr i { position: absolute; left: -16px; top: -16px; width: 0; height: 0; border-top: 16px solid transparent; border-bottom: 16px solid transparent; border-left: 30px solid var(--yellow); filter: drop-shadow(2px 2px 0 var(--line)); animation: tutr .6s ease-in-out infinite alternate; }
@keyframes tutr { to { translate: 6px 0; } }
`;

export function createTutorial(h: TutHost) {
  let card: HTMLElement | null = null, ptr: HTMLElement | null = null, rim: HTMLElement | null = null;
  let shown = -1, bravoT = 0, cans0 = -1;
  const tier1 = TRASH.filter((t) => t.tier === 1).map((t) => t.id);
  const pinza = TOOLS.find((t) => t.tier === 1)!;
  const cansGot = (s: State) => tier1.reduce((a, id) => a + (s.fun.counts[id] || 0), 0);

  function ensureDom() {
    if (card) return;
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    card = document.createElement('div');
    card.className = 'tut' + (h.hasPad ? ' tpad' : '');
    card.innerHTML = '<div class="tt"><span class="tn"></span><button class="skip">Salta il tutorial</button></div><div class="tx"></div><div class="bar" hidden><i></i></div><div class="pv" hidden></div>';
    card.querySelector('.skip')!.addEventListener('click', skip);
    ptr = document.createElement('div');
    ptr.className = 'tutp';
    ptr.innerHTML = '<div class="lb"></div><div class="ar"></div>';
    rim = document.createElement('div');
    rim.className = 'tutr';
    rim.innerHTML = '<i></i>';
    document.body.append(card, ptr, rim);
  }
  function hideAll() {
    if (card) card.hidden = true;
    if (ptr) ptr.hidden = true;
    if (rim) rim.hidden = true;
  }
  function skip() {
    h.s().tut = TUT_DONE;
    hideAll();
    h.save();
  }
  function go(step: number) {
    const s = h.s();
    if (s.tut === step) return;
    s.tut = step;
    h.save();
    if (/[?&]bot/.test(location.search)) console.info(`[tut] passo ${step} a ${s.play.toFixed(1)} s · crediti ${s.kg.toFixed(3)}`); // test col pilota
  }
  /** Testo, progresso (0..1 o null) e didascalia del progresso. */
  function setCard(step: number, text: string, prog: number | null, pv = '') {
    const c = card!;
    c.hidden = false;
    if (shown !== step) {
      shown = step;
      // ricomincia l'animazione d'entrata a ogni passo
      c.style.animation = 'none';
      void c.offsetWidth;
      c.style.animation = '';
    }
    c.classList.toggle('bravo', step === Step.Bravo);
    (c.querySelector('.tn') as HTMLElement).textContent = step === Step.Bravo ? 'Tutorial finito' : `Tutorial · ${step + 1}/${STEPS}`;
    (c.querySelector('.skip') as HTMLElement).hidden = step === Step.Bravo;
    const tx = c.querySelector('.tx') as HTMLElement;
    if (tx.textContent !== text) tx.textContent = text;
    const bar = c.querySelector('.bar') as HTMLElement, p = c.querySelector('.pv') as HTMLElement;
    bar.hidden = prog === null;
    if (prog !== null) (bar.firstElementChild as HTMLElement).style.width = (Math.min(1, prog) * 100).toFixed(1) + '%';
    p.hidden = !pv;
    if (p.textContent !== pv) p.textContent = pv;
  }
  /** Freccia che punta un elemento (dall'alto, o dal basso se l'elemento è in cima allo schermo). */
  function pointEl(el: Element | null, label = '') {
    if (!el || !(el as HTMLElement).offsetParent) return pointAt(null);
    const r = el.getBoundingClientRect();
    if (r.top < 70) pointAt({ x: r.left + r.width / 2, y: r.bottom + 4 }, label, true);
    else pointAt({ x: r.left + r.width / 2, y: r.top - 4 }, label, false);
  }
  function pointAt(p: { x: number; y: number } | null, label = '', up = false) {
    const e = ptr!;
    if (!p) {
      e.hidden = true;
      return;
    }
    e.hidden = false;
    e.classList.toggle('up', up);
    const lb = e.querySelector('.lb') as HTMLElement;
    if (lb.textContent !== label) lb.textContent = label;
    lb.hidden = !label;
    // la punta della freccia sul punto: sopra (giù) o sotto (su)
    const w = e.offsetWidth, hh = e.offsetHeight;
    e.style.transform = `translate(${Math.round(p.x - w / 2)}px, ${Math.round(up ? p.y : p.y - hh)}px)`;
  }
  /** Un punto del mondo: freccia sopra se si vede, altrimenti freccia sul bordo dello schermo che indica la direzione. */
  function pointWorld(x: number, y: number, z: number, label: string) {
    const p = h.toScreen(x, y, z);
    const W = innerWidth, H = innerHeight - (h.hasPad ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--pad')) || 0 : 0);
    const m = 46;
    const inside = !p.behind && p.x > m && p.x < W - m && p.y > m + 60 && p.y < H - m;
    if (inside) {
      rim!.hidden = true;
      pointAt(p, label);
      return;
    }
    ptr!.hidden = true;
    // direzione dal centro; dietro la camera la proiezione è specchiata
    let dx = p.x - W / 2, dy = p.y - H / 2;
    if (p.behind) {
      dx = -dx;
      dy = -dy;
      if (dy < 0) dy = Math.abs(dy) + 1; // dietro: indica in basso (girati)
    }
    const k = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(dx)), (H / 2 - m) / Math.max(1e-3, Math.abs(dy)));
    const e = rim!;
    e.hidden = false;
    e.style.transform = `translate(${Math.round(W / 2 + dx * k)}px, ${Math.round(H / 2 + dy * k)}px) rotate(${Math.atan2(dy, dx)}rad)`;
  }

  function update(dt: number) {
    const s = h.s();
    if (s.tut >= TUT_DONE) {
      if (card && !card.hidden) hideAll();
      return;
    }
    ensureDom();
    const g = gear(s);
    const own = s.tools.includes(pinza.id);
    // chi ha già la Pinza (anche saltando dei passi) va dritto alle lattine
    if (own && s.tut < Step.Cans) go(Step.Cans);
    const step = s.tut as Step;
    const shop = h.shopOpen();
    if (ptr) ptr.hidden = true;
    if (rim) rim.hidden = true;
    switch (step) {
      case Step.Suck: {
        if (s.total > 0) return go(Step.Fill);
        setCard(step, h.hasPad ? 'Tocca ASPIRA e cammina sulla polvere: Bidino la risucchia.' : 'Tieni premuto il tasto sinistro (o Spazio) e cammina con WASD sulla polvere.', null);
        if (h.hasPad && !shop) pointEl(document.getElementById('suckBtn'), 'Aspira');
        break;
      }
      case Step.Fill: {
        if (s.bin >= g.bin * 0.97) return go(Step.Unload);
        if (s.kg >= pinza.cost) return go(Step.Shop);
        setCard(step, 'Polvere, briciole, mozziconi, tappi: riempi il cestino.', s.bin / g.bin, `${fmtKg(s.bin)} / ${fmtKg(g.bin)}`);
        break;
      }
      case Step.Unload: {
        if (s.kg >= pinza.cost) return go(Step.Shop);
        if (s.bin <= 0) return go(Step.Fill); // scaricato ma non basta: ancora un giro
        setCard(step, 'Il cestino è pieno! Portalo all’isola ecologica (segui la freccia) per avere i crediti.', null);
        if (!shop) {
          const st = h.station();
          pointWorld(st.x, st.y + 3, st.z, 'Scarica qui');
        }
        break;
      }
      case Step.Shop: {
        if (s.kg < pinza.cost) {
          setCard(step, `Ti servono ${fmtKg(pinza.cost)} di crediti per la ${pinza.name}: riempi ancora il cestino e scaricalo.`, (s.kg + s.bin) / pinza.cost);
          break;
        }
        if (!shop) {
          setCard(step, `Hai ${fmtKg(s.kg)} di crediti: vai in officina (sali sulla pedana gialla) e compra la ${pinza.name}.`, null);
          const b = h.bench();
          pointWorld(b.x, b.y + 3, b.z, 'Officina');
          break;
        }
        card!.hidden = true;
        // nello shop: prima la scheda Attrezzi, poi il bottone della Pinza
        const tab = [...document.querySelectorAll('#tabs .tab')].find((b) => b.textContent === 'Attrezzi');
        if (tab && !tab.classList.contains('on')) {
          pointEl(tab, 'Attrezzi');
          break;
        }
        const row = [...document.querySelectorAll('#pane .row')].find((r) => r.querySelector('.t')?.textContent === pinza.name);
        if (row) {
          row.scrollIntoView({ block: 'nearest' });
          pointEl(row.querySelector('.buy'), 'Compra!');
        }
        break;
      }
      case Step.Cans: {
        if (cans0 < 0 || shop) cans0 = cansGot(s); // contano da quando chiudi lo shop (sul telefono ASPIRA resta acceso)
        const got = cansGot(s) - cans0;
        if (got >= CANS) {
          bravoT = 0;
          return go(Step.Bravo);
        }
        if (shop) {
          card!.hidden = true;
          pointEl(document.getElementById('shopClose'), 'Prova!');
          break;
        }
        setCard(step, `Con la ${pinza.name} aspiri anche lattine, bottiglie e patatine: prendine ${CANS}!`, got / CANS, `${got} / ${CANS}`);
        break;
      }
      case Step.Bravo: {
        bravoT += dt;
        setCard(step, 'Bravo! Riempi, scarica, compra attrezzi più forti: il mondo è enorme e tutto da pulire.', null);
        if (bravoT > 6) skip();
        break;
      }
      default:
        skip();
    }
  }

  return {
    update,
    /** Il tutorial è in corso (main.ts tiene lontane le distrazioni: rifiuto d'oro, toast d'avvio). */
    active: () => h.s().tut < TUT_DONE,
    skip,
  };
}
