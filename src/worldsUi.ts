// La vista "Mondi" (nella scheda Mappa dello shop) e il viaggio verso un mondo nuovo (dissolvenza in uscita e in
// arrivo). Solo DOM: lo stile è qui dentro, così index.html non cambia.
import { PRESTIGE_AT, PRESTIGE_STEP, THEMES, prestigeMult, themeOf, worldName } from './worlds';

const ARRIVE = 'trashme-arrive';
let styled = false;
function style() {
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = `
.worlds-h { font-family: var(--head); font-size: 22px; margin: 14px 0 2px; }
.row.world { justify-self: stretch; width: auto; }
.row.world .pic { background-size: cover; }
.row.world.here { background: #eaffe4; }
.travel { position: fixed; inset: 0; z-index: 30; display: grid; place-items: center; text-align: center; color: #fffaf0;
  background: radial-gradient(circle at 50% 45%, #2b3550, #11141c); opacity: 0; transition: opacity .7s ease; pointer-events: none; }
.travel.on { opacity: 1; pointer-events: auto; }
.travel .tt { font-family: var(--head); font-size: clamp(30px, 6vw, 56px); letter-spacing: .5px; }
.travel .ts { font-weight: 900; opacity: .8; margin-top: 6px; }
.travel .dots { margin-top: 18px; display: flex; gap: 10px; justify-content: center; }
.travel .dots i { width: 12px; height: 12px; border-radius: 50%; background: #ffcc33; animation: tvb 1s infinite ease-in-out; }
.travel .dots i:nth-child(2) { animation-delay: .15s } .travel .dots i:nth-child(3) { animation-delay: .3s }
@keyframes tvb { 0%, 100% { transform: translateY(0); opacity: .5 } 50% { transform: translateY(-10px); opacity: 1 } }`;
  document.head.appendChild(st);
}

/** Miniatura del tema: cielo, terreno pulito e una striscia di mare. */
const thumbs = new Map<number, string>();
function thumb(n: number) {
  const i = ((n % THEMES.length) + THEMES.length) % THEMES.length;
  let u = thumbs.get(i);
  if (u) return u;
  const T = themeOf(i), c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const hex = (h: number) => '#' + h.toString(16).padStart(6, '0');
  const lin = (v: number[]) => `rgb(${v.map((x) => Math.round(Math.pow(Math.min(1, x), 1 / 2.2) * 255)).join(',')})`;
  const sky = g.createLinearGradient(0, 0, 0, 30);
  sky.addColorStop(0, hex(T.sky[0]));
  sky.addColorStop(1, hex(T.sky[1]));
  g.fillStyle = sky;
  g.fillRect(0, 0, 64, 30);
  g.fillStyle = lin(T.grass[1]);
  g.beginPath();
  g.moveTo(0, 34);
  for (let x = 0; x <= 64; x += 8) g.lineTo(x, 28 + Math.sin(x * 0.2 + i) * 4);
  g.lineTo(64, 64);
  g.lineTo(0, 64);
  g.fill();
  g.fillStyle = lin(T.grass[0]);
  g.fillRect(0, 44, 64, 10);
  g.fillStyle = lin(T.sea[0]);
  g.fillRect(0, 54, 64, 10);
  u = c.toDataURL();
  thumbs.set(i, u);
  return u;
}

const pctTxt = (x: number) => `${Math.floor(x * 1000) / 10}%`.replace('.', ',');
const mult = (n: number) => `×${prestigeMult(n).toLocaleString('it-IT', { maximumFractionDigits: 2 })}`;

/** Sezione "Mondi" nella scheda Mappa: mondi puliti, quello attuale col bottone per partire, i prossimi. */
export function renderWorlds(pane: HTMLElement, o: { world: number; pct: number; onTravel: () => void; onReplay?: () => void; team?: { can: boolean } }) {
  style();
  const h = document.createElement('div');
  h.className = 'worlds-h';
  h.textContent = 'Mondi';
  pane.appendChild(h);
  const note = document.createElement('div');
  note.className = 'note';
  note.textContent = o.team
    ? `Pulite il ${Math.round(PRESTIGE_AT * 100)}% del mondo e partite tutti insieme per uno nuovo, con un'altra mappa e lo stesso codice. Si riparte con la bocchetta, senza crediti, robot e bonus, ma ogni mondo pulito dà +${Math.round(PRESTIGE_STEP * 100)}% di crediti e di velocità dei robot. Restano personaggi e stile.`
    : `Pulisci il ${Math.round(PRESTIGE_AT * 100)}% del mondo e parti per uno nuovo, con un'altra mappa. Si riparte con la bocchetta, senza crediti, robot e bonus, ma ogni mondo pulito dà +${Math.round(PRESTIGE_STEP * 100)}% di crediti e di velocità dei robot per sempre. Restano personaggi, album, trofei e livelli.`;
  pane.appendChild(note);
  const last = Math.max(o.world + 1, THEMES.length - 1);
  for (let n = 0; n <= last; n++) {
    const r = document.createElement('div');
    const here = n === o.world, done = n < o.world, next = n === o.world + 1;
    r.className = 'row world' + (here ? ' here' : '') + (n > o.world + 1 ? ' locked' : '');
    r.innerHTML = `<div class="pic"></div><div><h3><span class="t"></span><span class="n"></span></h3><p></p><div class="st"></div></div><button class="buy"></button>`;
    (r.querySelector('.pic') as HTMLElement).style.backgroundImage = `url(${thumb(n)})`;
    (r.querySelector('.t') as HTMLElement).textContent = `${n + 1}. ${n > o.world + 1 ? '???' : worldName(n)}`;
    (r.querySelector('.n') as HTMLElement).textContent = done ? 'pulito' : here ? 'sei qui' : '';
    (r.querySelector('p') as HTMLElement).textContent = n > o.world + 1 ? 'Un mondo ancora da scoprire.' : themeOf(n).blurb;
    (r.querySelector('.st') as HTMLElement).textContent = here ? `Pulito ${pctTxt(o.pct)} · bonus ${mult(n)}` : `Bonus crediti e robot ${mult(n)}`;
    const b = r.querySelector('.buy') as HTMLButtonElement;
    if (here) {
      const ready = o.pct >= PRESTIGE_AT && (!o.team || o.team.can);
      b.textContent = !ready ? `${pctTxt(o.pct)} / ${Math.round(PRESTIGE_AT * 100)}%` : o.team ? 'Partiamo tutti' : 'Nuovo mondo';
      b.disabled = !ready;
      b.onclick = () => {
        if (b.dataset.sure) o.onTravel();
        else {
          b.dataset.sure = '1';
          b.textContent = o.team ? 'Sicuri? Si parte tutti' : 'Sicuro? Tocca di nuovo';
        }
      };
    } else {
      b.textContent = done ? '✓' : next ? 'Prossimo' : '—';
      b.disabled = true;
      if (done) b.classList.add('eq');
    }
    pane.appendChild(r);
  }
  if (o.onReplay && o.pct >= PRESTIGE_AT) {
    const b = document.createElement('button');
    b.className = 'ghost';
    b.textContent = 'Rivedi il finale';
    b.onclick = o.onReplay;
    pane.appendChild(b);
  }
}

function overlay(title: string, sub: string) {
  style();
  const el = document.createElement('div');
  el.className = 'travel';
  el.innerHTML = `<div><div class="tt"></div><div class="ts"></div><div class="dots"><i></i><i></i><i></i></div></div>`;
  (el.querySelector('.tt') as HTMLElement).textContent = title;
  (el.querySelector('.ts') as HTMLElement).textContent = sub;
  document.body.appendChild(el);
  return el;
}
/** Dissolvenza verso il viaggio: si scurisce, poi si ricarica (la pagina riparte nel mondo nuovo). */
export async function travelFade(n: number, sub?: string) {
  const el = overlay(`In viaggio verso ${worldName(n)}…`, sub || `Mondo ${n + 1} · bonus ${mult(n)}`);
  requestAnimationFrame(() => el.classList.add('on'));
  try {
    sessionStorage.setItem(ARRIVE, String(n));
  } catch {}
  await new Promise((r) => setTimeout(r, 1300));
}
/** All'avvio dopo un viaggio: il nome del mondo nuovo che sfuma via quando il mondo è pronto. */
export function arrivalFade(): ((delay?: number) => void) | null {
  let n: number;
  try {
    const v = sessionStorage.getItem(ARRIVE);
    if (v === null) return null;
    sessionStorage.removeItem(ARRIVE);
    n = Number(v);
  } catch {
    return null;
  }
  const el = overlay(`Benvenuto: ${worldName(n)}`, `${themeOf(n).blurb} Bonus ${mult(n)} su crediti e robot.`);
  el.classList.add('on');
  return (delay = 1600) =>
    setTimeout(() => {
      el.classList.remove('on');
      setTimeout(() => el.remove(), 900);
    }, delay);
}
