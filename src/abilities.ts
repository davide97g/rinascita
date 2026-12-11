// Abilità attive: oltre agli attrezzi a livelli, due colpi da usare quando servono, con la loro ricarica.
// - Magnete (Q): per 5 s Bidino attira tutto attorno a sé (360°), da lontano e molto più in fretta.
// - Onda d'urto (F): un colpo d'aria compressa che strappa in un attimo tutto quello che c'è nel raggio, anche
//   i pezzi di un livello di forza sopra l'attrezzo; gli ingombranti si spaccano nei loro pezzi (src/breakup.ts).
// Si sbloccano con gli attrezzi (forza 1 e 3). La ricarica non si salva: è una cosa del momento.
// Qui ci sono regole, bottoni e anelli a terra; gli effetti sul risucchio li applica main.
import * as THREE from 'three';

export type AbilityId = 'magnete' | 'onda';
export type Ability = { id: AbilityId; key: string; name: string; desc: string; cd: number; dur: number; tier: number };
export const ABILITIES: Ability[] = [
  { id: 'magnete', key: 'Q', name: 'Magnete', desc: 'Per 5 secondi attiri tutto attorno a te, da lontano.', cd: 28, dur: 5, tier: 1 },
  { id: 'onda', key: 'F', name: "Onda d'urto", desc: 'Strappi in un colpo tutto quello che hai attorno, anche un livello sopra.', cd: 40, dur: 0, tier: 3 },
];
/** Quanto il Magnete allarga raggio, flusso e tiro dell'attrezzo. */
export const MAGNET = { radius: 2.4, flow: 2.5, pull: 2.5 };
/** Raggio dell'Onda d'urto, dato il raggio dell'attrezzo; pezzi massimi in un colpo. */
export const shockRadius = (toolRadius: number) => Math.max(7, toolRadius * 2.6);
export const SHOCK_MAX = 70;

// ---------- potenziamenti delle abilità: livelli separati per Magnete e Onda, e ranghi sempre più tamarri ----------
// Non ripartono cambiando attrezzo (solo cambiando mondo). Il rango dipende dalla somma dei livelli dell'abilità.
export type AbTrack = { id: string; ab: AbilityId; name: string; desc: string; base: number; growth: number; max: number };
export const AB_TRACKS: AbTrack[] = [
  { id: 'magRaggio', ab: 'magnete', name: 'Campo magnetico XXL', desc: '+15% di raggio del magnete', base: 60, growth: 1.8, max: 15 },
  { id: 'magDurata', ab: 'magnete', name: 'Batteria al plutonio', desc: '+0,7 s di magnete acceso', base: 80, growth: 1.85, max: 15 },
  { id: 'magTiro', ab: 'magnete', name: 'Bobine al neodimio', desc: '+20% di forza del risucchio col magnete', base: 100, growth: 1.9, max: 12 },
  { id: 'magRicarica', ab: 'magnete', name: 'Raffreddamento a liquido', desc: '−6% di ricarica del magnete', base: 140, growth: 1.95, max: 10 },
  { id: 'ondaRaggio', ab: 'onda', name: 'Onda larga', desc: '+12% di raggio dell’onda d’urto', base: 150, growth: 1.8, max: 15 },
  { id: 'ondaPezzi', ab: 'onda', name: 'Compressore V12', desc: '+15 pezzi strappati per colpo', base: 180, growth: 1.85, max: 15 },
  { id: 'ondaRicarica', ab: 'onda', name: 'Turbo intercooler', desc: '−6% di ricarica dell’onda', base: 220, growth: 1.95, max: 10 },
  { id: 'ondaForza', ab: 'onda', name: 'Spaccatutto', desc: '+1 livello di forza oltre l’attrezzo', base: 3000, growth: 12, max: 2 },
];
export type AbLevels = Record<string, number>;
export const abLv = (ab: AbLevels | undefined, id: string) => ab?.[id] || 0;
/** Valori delle abilità con i potenziamenti. */
export function abMods(ab: AbLevels | undefined) {
  const l = (id: string) => abLv(ab, id);
  return {
    magR: 1 + 0.15 * l('magRaggio'),
    magPull: 1 + 0.2 * l('magTiro'),
    magDur: 5 + 0.7 * l('magDurata'),
    magCd: 28 * (1 - 0.06 * l('magRicarica')),
    ondaR: 1 + 0.12 * l('ondaRaggio'),
    ondaMax: SHOCK_MAX + 15 * l('ondaPezzi'),
    ondaCd: 40 * (1 - 0.06 * l('ondaRicarica')),
    ondaTier: 1 + l('ondaForza'),
  };
}
/** Costo del prossimo livello (scala con l'attrezzo, come i potenziamenti dell'attrezzo). */
export const abCost = (tr: AbTrack, lv: number, scale: number) => tr.base * Math.pow(tr.growth, lv) * scale;
export const RANKS = [
  { at: 0, name: 'Base', color: '#fff1d0' },
  { at: 3, name: 'Turbo', color: '#ffc24a' },
  { at: 7, name: 'Mega', color: '#47e3ff' },
  { at: 12, name: 'Ultra', color: '#ff47d1' },
  { at: 18, name: 'Giga', color: '#8cff47' },
  { at: 26, name: 'Tamarro supremo', color: 'rainbow' },
  { at: 36, name: 'Leggenda del parcheggio', color: 'rainbow' },
];
export const abSum = (ab: AbLevels | undefined, id: AbilityId) => AB_TRACKS.filter((t) => t.ab === id).reduce((a, t) => a + abLv(ab, t.id), 0);
export const rankOf = (ab: AbLevels | undefined, id: AbilityId) => {
  const n = abSum(ab, id);
  let r = 0;
  RANKS.forEach((k, i) => n >= k.at && (r = i));
  return r;
};
/** Colore del rango (gli ultimi due girano l'arcobaleno col tempo t). */
export function rankColor(r: number, t: number, out = new THREE.Color()) {
  const c = RANKS[Math.min(r, RANKS.length - 1)].color;
  return c === 'rainbow' ? out.setHSL((t * 0.35) % 1, 1, 0.6) : out.set(c);
}

const CSS = `
.abils { display: flex; gap: 8px; align-items: stretch; }
.abil { position: relative; overflow: hidden; min-width: 112px; display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 2px 8px; text-align: left; background: var(--paper); color: var(--ink); border: 1px solid var(--line); border-radius: 3px; box-shadow: var(--shadow), inset 0 1px 0 #ffffff12; padding: 6px 12px 6px 6px; font: 800 14px/1 var(--head); text-transform: uppercase; letter-spacing: .06em; cursor: pointer; }
.abil .ak { grid-row: span 2; width: 30px; height: 30px; display: grid; place-items: center; border: 1px solid var(--yellow); border-radius: 2px; color: var(--yellow); font: 700 13px var(--mono); background: #0d0b08; }
.abil small { font: 600 10px var(--mono); color: #b7a98f; letter-spacing: 0; text-transform: none; }
.abil > * { position: relative; z-index: 1; }
.abil::after { content: ""; position: absolute; inset: 0; z-index: 0; background: #000000b0; transform-origin: left; transform: scaleX(var(--cd, 0)); pointer-events: none; }
.abil.ready { border-color: var(--yellow); }
.abil.ready .ak { background: var(--yellow); color: #1b1309; }
.abil.on { border-color: #fff3d6; box-shadow: 0 0 18px #f2b13c88; }
.abil.flash { animation: abilFlash .5s ease-out; }
@keyframes abilFlash { 0% { box-shadow: 0 0 0 0 #f2b13c; } 100% { box-shadow: 0 0 0 14px #f2b13c00; } }
.abils-m { display: flex; gap: 8px; }
.abils-m .abil { min-width: 0; width: 48px; height: 48px; padding: 0; border-radius: 50%; display: grid; place-items: center; grid-template-columns: 1fr; font-size: 11px; }
.abils-m .abil .ak { width: auto; height: auto; border: 0; background: none; font: 800 12px/1 var(--head); grid-row: auto; }
.abils-m .abil.ready .ak { background: none; color: var(--yellow); }
.abils-m .abil small, .abils-m .abil .an { display: none; }
.abils-m .abil::after { transform-origin: bottom; transform: scaleY(var(--cd, 0)); }
.abil[data-rk] { border-color: var(--rk); }
.abil[data-rk].ready .ak { background: var(--rk); }
.abil[data-rk] .an::after { content: attr(data-rn); display: block; font: 800 9px var(--mono); color: var(--rk); letter-spacing: .08em; margin-top: 2px; }
.abil.rainbow { animation: abilRb 2.4s linear infinite; }
@keyframes abilRb { to { filter: hue-rotate(360deg); } }
`;

export function createAbilities(opts: { scene: THREE.Scene; dock: HTMLElement; padMid: HTMLElement; use: (id: AbilityId) => boolean; levels: () => AbLevels | undefined }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const wrap = document.createElement('div');
  wrap.className = 'abils';
  opts.dock.appendChild(wrap); // accanto alla scheda dell'attrezzo
  const wrapM = document.createElement('div');
  wrapM.className = 'abils-m';
  opts.padMid.insertBefore(wrapM, opts.padMid.firstChild); // al centro della barra, sopra Scarica
  const st = new Map<AbilityId, { until: number; ready: number; unlocked: boolean; els: HTMLButtonElement[] }>();
  for (const a of ABILITIES) {
    const els = [wrap, wrapM].map((w, mob) => {
      const b = document.createElement('button');
      b.className = 'abil';
      b.hidden = true;
      b.title = `${a.name} (${a.key}): ${a.desc}`;
      b.innerHTML = mob ? `<span class="ak">${a.id === 'magnete' ? 'MAG' : 'ONDA'}</span>` : `<span class="ak">${a.key}</span><span class="an">${a.name}</span><small>pronto</small>`;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', () => trigger(a.id));
      w.appendChild(b);
      return b;
    });
    st.set(a.id, { until: 0, ready: 0, unlocked: false, els });
  }

  // ---------- anelli a terra ----------
  const ringMat = (o: number) => new THREE.MeshBasicMaterial({ color: 0xfff1d0, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const ringGeo = new THREE.RingGeometry(0.92, 1, 64);
  ringGeo.rotateX(-Math.PI / 2);
  // magnete: anelli che si stringono verso Bidino (3, più uno per rango)
  const mag = Array.from({ length: 9 }, () => {
    const m = new THREE.Mesh(ringGeo, ringMat(0));
    m.visible = false;
    m.renderOrder = 4;
    opts.scene.add(m);
    return m;
  });
  // onda: un anello che corre verso fuori + uno più lento (e altri coi ranghi alti)
  const shock = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(ringGeo, ringMat(0));
    m.visible = false;
    m.renderOrder = 4;
    opts.scene.add(m);
    return { m, t: 9, r: 1 };
  });

  let clock = 0;
  function trigger(id: AbilityId) {
    const a = ABILITIES.find((x) => x.id === id)!, s = st.get(id)!;
    if (!s.unlocked || clock < s.ready || !document.getElementById('shop')?.hidden) return false;
    if (!opts.use(id)) return false;
    const md = abMods(opts.levels());
    s.until = clock + (id === 'magnete' ? md.magDur : a.dur);
    s.ready = clock + (id === 'magnete' ? md.magCd : md.ondaCd);
    for (const el of s.els) {
      el.classList.remove('flash');
      void el.offsetWidth;
      el.classList.add('flash');
    }
    return true;
  }
  return {
    trigger,
    /** Tasto premuto: true se era quello di un'abilità. */
    key(k: string) {
      const a = ABILITIES.find((x) => x.key.toLowerCase() === k);
      if (!a) return false;
      trigger(a.id);
      return true;
    },
    active: (id: AbilityId) => clock < st.get(id)!.until,
    unlocked: (id: AbilityId) => st.get(id)!.unlocked,
    /** Ogni frame: sblocchi dalla forza dell'attrezzo (ritorna le abilità appena sbloccate), ricariche, anelli. */
    update(dt: number, tier: number, at: THREE.Vector3, radius: number, show: boolean): Ability[] {
      clock += dt;
      const fresh: Ability[] = [];
      const lv = opts.levels(), md = abMods(lv);
      for (const a of ABILITIES) {
        const s = st.get(a.id)!;
        const cd = a.id === 'magnete' ? md.magCd : md.ondaCd, rk = rankOf(lv, a.id);
        if (!s.unlocked && tier >= a.tier) {
          s.unlocked = true;
          fresh.push(a);
        }
        const left = Math.max(0, s.ready - clock), on = clock < s.until;
        for (const el of s.els) {
          el.hidden = !s.unlocked || !show;
          el.style.setProperty('--cd', on ? '0' : Math.min(1, left / cd).toFixed(3));
          if (rk > 0 && el.dataset.rk !== String(rk)) {
            el.dataset.rk = String(rk);
            const c = RANKS[rk].color;
            el.style.setProperty('--rk', c === 'rainbow' ? '#ff47d1' : c);
            el.classList.toggle('rainbow', c === 'rainbow');
            const an = el.querySelector('.an') as HTMLElement | null;
            if (an) an.dataset.rn = RANKS[rk].name.toUpperCase();
          }
          el.classList.toggle('ready', left <= 0);
          el.classList.toggle('on', on);
          const sm = el.querySelector('small');
          if (sm) sm.textContent = on ? 'attivo' : left > 0 ? `${Math.ceil(left)} s` : 'pronto';
        }
      }
      // anelli del magnete: si stringono da 1 a 0.2 volte il raggio, in ciclo
      const mOn = clock < st.get('magnete')!.until;
      const mRk = rankOf(lv, 'magnete'), nMag = Math.min(mag.length, 3 + mRk);
      mag.forEach((m, i) => {
        m.visible = mOn && i < nMag;
        if (!m.visible) return;
        const k = (clock * (1.1 + mRk * 0.15) + i / nMag) % 1, r = radius * (1 - k * 0.8);
        m.position.set(at.x, at.y + 0.15 + (mRk >= 4 ? Math.sin(k * Math.PI) * 0.6 : 0), at.z);
        m.scale.setScalar(r);
        const mat = m.material as THREE.MeshBasicMaterial;
        rankColor(mRk, clock + i * 0.12, mat.color);
        mat.opacity = Math.sin(k * Math.PI) * (0.45 + mRk * 0.06);
      });
      const oRk = rankOf(lv, 'onda');
      for (const [i, w] of shock.entries()) {
        rankColor(oRk, clock + i * 0.15, (w.m.material as THREE.MeshBasicMaterial).color);
        if (w.t > 1) {
          w.m.visible = false;
          continue;
        }
        w.t += dt * 2.4;
        const k = Math.max(0, Math.min(1, w.t));
        w.m.scale.setScalar(0.5 + w.r * (1 - (1 - k) * (1 - k)));
        (w.m.material as THREE.MeshBasicMaterial).opacity = w.t < 0 ? 0 : (1 - k) * 0.85;
      }
      return fresh;
    },
    /** Anelli dell'Onda d'urto da (at) fino a r. */
    shockwave(at: THREE.Vector3, r: number) {
      const n = Math.min(shock.length, 2 + Math.floor(rankOf(opts.levels(), 'onda') * 0.7));
      shock.forEach((w, i) => {
        if (i >= n) return;
        w.t = -i * 0.12;
        w.r = r * (i ? 1 - (0.3 * i) / n : 1);
        w.m.visible = true;
        w.m.position.set(at.x, at.y + 0.2, at.z);
        w.m.scale.setScalar(0.5);
      });
    },
  };
}

/** Icona di un potenziamento (calamita a ferro di cavallo o onde), nel colore del rango. */
const icons = new Map<string, string>();
export function abIcon(ab: AbilityId, rank: number) {
  const key = ab + rank;
  const got = icons.get(key);
  if (got) return got;
  const c = document.createElement('canvas');
  c.width = c.height = 112;
  const g = c.getContext('2d')!;
  const col = RANKS[rank].color;
  const grad = g.createLinearGradient(0, 0, 112, 112);
  if (col === 'rainbow') ['#ff47d1', '#ffc24a', '#47e3ff', '#8cff47'].forEach((h, i) => grad.addColorStop(i / 3, h));
  else (grad.addColorStop(0, col), grad.addColorStop(1, col));
  g.fillStyle = '#16120d';
  g.fillRect(0, 0, 112, 112);
  g.strokeStyle = grad;
  g.lineCap = 'round';
  if (ab === 'magnete') {
    g.lineWidth = 16;
    g.beginPath();
    g.arc(56, 50, 26, Math.PI, 0, true);
    g.moveTo(30, 50);
    g.lineTo(30, 84);
    g.moveTo(82, 50);
    g.lineTo(82, 84);
    g.stroke();
    g.strokeStyle = '#f3f0e6';
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(30, 76);
    g.lineTo(30, 90);
    g.moveTo(82, 76);
    g.lineTo(82, 90);
    g.stroke();
  } else {
    for (let i = 0; i < 3; i++) {
      g.lineWidth = 8 - i * 2;
      g.globalAlpha = 1 - i * 0.25;
      g.beginPath();
      g.arc(56, 56, 14 + i * 15, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.fillStyle = grad;
    g.beginPath();
    g.arc(56, 56, 8, 0, Math.PI * 2);
    g.fill();
  }
  const url = c.toDataURL();
  icons.set(key, url);
  return url;
}
