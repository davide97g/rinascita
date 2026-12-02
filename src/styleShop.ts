// Scheda "Stile" dello shop: cappelli, vernici e scie, con anteprime, indossa/togli e come si sbloccano.
// main.ts le passa i suoi attrezzi (riga dello shop, nota, miniature, ricostruzione del personaggio).
import { HATS, PAINTS, TRAILS, equipped, isUnlocked, price, styleOf, toggleCosmetic, buyCosmetic, unlockProgress, unlockText, type Cosmetic } from './cosmetics';
import type { State } from './game';
import { fmtKg } from './format';

type Row = (o: { pic?: string; title: string; n?: string; desc: string; stat?: string; btn: string; small?: string; cost?: number; dis?: boolean; cls?: string; eq?: boolean; on: () => void }) => void;
export type StileDeps = {
  s: State;
  pane: HTMLElement;
  row: Row;
  note: (t: string) => void;
  /** Miniatura: personaggio in uso con quel cappello/vernice, o il cappello da solo. */
  preview: (hat: string, paint: string, hatOnly?: boolean) => string;
  /** Lo stile è cambiato: ricostruisci il personaggio, la scia, salva. */
  apply: (c: Cosmetic, bought: boolean) => void;
  cantAfford: () => void;
  /** Multiplayer: compra passando dal server; `done` quando dice sì (poi si indossa). */
  buy?: (c: Cosmetic, done: () => void) => void;
};

/** Icone delle scie disegnate su canvas (non sono modelli). */
const trailIcons = new Map<string, string>();
export function trailIcon(id: string): string {
  const got = trailIcons.get(id);
  if (got) return got;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 112;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 112);
  g.addColorStop(0, '#cfe8ff');
  g.addColorStop(1, '#e8f6ff');
  c.fillStyle = g;
  c.fillRect(0, 0, 112, 112);
  let seed = 3;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const star = (x: number, y: number, s: number, col: string) => {
    c.fillStyle = col;
    c.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, rr = k % 2 ? s * 0.35 : s;
      c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.fill();
  };
  if (id === 'scintille') {
    for (let i = 0; i < 14; i++) star(14 + i * 6 + r() * 6, 80 - i * 4 + (r() - 0.5) * 20, 3 + i * 0.7, ['#ffd23a', '#ffffff', '#ff9ad8', '#9adfff'][i % 4]);
  } else if (id === 'bolle') {
    for (let i = 0; i < 9; i++) {
      const x = 18 + r() * 76, y = 18 + r() * 76, s = 6 + r() * 13;
      const gr = c.createRadialGradient(x - s * 0.3, y - s * 0.3, 1, x, y, s);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.5, 'rgba(190,230,255,0.35)');
      gr.addColorStop(0.85, 'rgba(255,170,240,0.55)');
      gr.addColorStop(1, 'rgba(120,180,255,0.8)');
      c.fillStyle = gr;
      c.beginPath();
      c.arc(x, y, s, 0, 7);
      c.fill();
    }
  } else if (id === 'foglie') {
    for (let i = 0; i < 10; i++) {
      c.save();
      c.translate(16 + r() * 80, 16 + r() * 80);
      c.rotate(r() * 6.28);
      c.fillStyle = ['#5ab83a', '#7cd04a', '#3a9a2a', '#ffa0c8'][i % 4];
      c.beginPath();
      c.moveTo(0, -12);
      c.quadraticCurveTo(9, 0, 0, 12);
      c.quadraticCurveTo(-9, 0, 0, -12);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.25)';
      c.beginPath();
      c.moveTo(0, -10);
      c.lineTo(0, 10);
      c.stroke();
      c.restore();
    }
  } else {
    const cols = ['#ff4a4a', '#ff9a2a', '#ffe03a', '#4ad05a', '#3a9aff', '#8a5aff'];
    cols.forEach((col, i) => {
      c.strokeStyle = col;
      c.lineWidth = 7;
      c.beginPath();
      c.arc(56, 96, 62 - i * 7, Math.PI * 1.05, Math.PI * 1.95);
      c.stroke();
    });
  }
  const url = cv.toDataURL('image/png');
  trailIcons.set(id, url);
  return url;
}

export function renderStile(d: StileDeps) {
  const { s, row, note } = d;
  const st = styleOf(s);
  // anteprima grande dello stile attuale
  const top = document.createElement('div');
  top.className = 'stylePreview';
  const pic = document.createElement('div');
  pic.className = 'pic';
  pic.style.backgroundImage = `url(${d.preview(st.hat, st.paint)})`;
  const txt = document.createElement('div');
  const names = [HATS.find((h) => h.id === st.hat)?.name ?? 'niente cappello', PAINTS.find((p) => p.id === st.paint)?.name ?? 'Originale', TRAILS.find((t) => t.id === st.trail)?.name ?? 'nessuna scia'];
  txt.innerHTML = '<b>Il tuo stile</b><span></span>';
  (txt.querySelector('span') as HTMLElement).textContent = names.join(' · ');
  top.append(pic, txt);
  d.pane.appendChild(top);

  const section = (title: string, list: Cosmetic[], pic: (c: Cosmetic) => string) => {
    note(title);
    for (const c of list) {
      const open = isUnlocked(s, c), on = equipped(st, c), cost = price(c);
      const prog = unlockProgress(s.fun, c);
      const lockedTxt = open ? '' : c.unlock.t === 'buy' ? '' : unlockText(c) + (prog ? ` (${prog})` : '');
      row({
        pic: pic(c),
        title: c.name,
        n: on ? 'addosso' : '',
        desc: c.desc,
        stat: open ? (c.unlock.t === 'buy' ? 'comprato' : 'sbloccato') : lockedTxt || `${fmtKg(cost)} di crediti`,
        btn: on ? (c.id === 'base' ? 'Addosso' : 'Togli') : open ? 'Indossa' : c.unlock.t === 'buy' ? fmtKg(cost) : '🔒',
        small: !open && c.unlock.t === 'buy' ? 'compra' : undefined,
        cost: !open && c.unlock.t === 'buy' ? cost : undefined,
        dis: (!open && c.unlock.t !== 'buy') || (on && c.id === 'base'),
        eq: on,
        cls: on ? 'cur' : open || c.unlock.t === 'buy' ? '' : 'locked',
        on: () => {
          let bought = false;
          if (!open && d.buy) return d.buy(c, () => (toggleCosmetic(s, c), d.apply(c, true)));
          if (!open) {
            if (!buyCosmetic(s, c)) return d.cantAfford();
            bought = true;
          }
          toggleCosmetic(s, c);
          d.apply(c, bought);
        },
      });
    }
  };
  section('Cappelli: si mettono sulla testa di Bidino e di Cingo. Tocca di nuovo per toglierlo.', HATS, (c) => d.preview(c.id, st.paint, true));
  section('Vernici: ridipingono la carrozzeria del personaggio in campo.', PAINTS, (c) => d.preview(st.hat, c.id));
  section('Scie: escono dietro quando corri.', TRAILS, (c) => trailIcon(c.id));
}
