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
`;

export function createAbilities(opts: { scene: THREE.Scene; dock: HTMLElement; padMid: HTMLElement; use: (id: AbilityId) => boolean }) {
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
  // magnete: tre anelli che si stringono verso Bidino
  const mag = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(ringGeo, ringMat(0));
    m.visible = false;
    m.renderOrder = 4;
    opts.scene.add(m);
    return m;
  });
  // onda: un anello che corre verso fuori + uno più lento
  const shock = Array.from({ length: 2 }, () => {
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
    s.until = clock + a.dur;
    s.ready = clock + a.cd;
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
    /** Ogni frame: sblocchi dalla forza dell'attrezzo (ritorna le abilità appena sbloccate), ricariche, anelli. */
    update(dt: number, tier: number, at: THREE.Vector3, radius: number, show: boolean): Ability[] {
      clock += dt;
      const fresh: Ability[] = [];
      for (const a of ABILITIES) {
        const s = st.get(a.id)!;
        if (!s.unlocked && tier >= a.tier) {
          s.unlocked = true;
          fresh.push(a);
        }
        const left = Math.max(0, s.ready - clock), on = clock < s.until;
        for (const el of s.els) {
          el.hidden = !s.unlocked || !show;
          el.style.setProperty('--cd', on ? '0' : (left / a.cd).toFixed(3));
          el.classList.toggle('ready', left <= 0);
          el.classList.toggle('on', on);
          const sm = el.querySelector('small');
          if (sm) sm.textContent = on ? 'attivo' : left > 0 ? `${Math.ceil(left)} s` : 'pronto';
        }
      }
      // anelli del magnete: si stringono da 1 a 0.2 volte il raggio, in ciclo
      const mOn = clock < st.get('magnete')!.until;
      mag.forEach((m, i) => {
        m.visible = mOn;
        if (!mOn) return;
        const k = (clock * 1.1 + i / 3) % 1, r = radius * (1 - k * 0.8);
        m.position.set(at.x, at.y + 0.15, at.z);
        m.scale.setScalar(r);
        (m.material as THREE.MeshBasicMaterial).opacity = Math.sin(k * Math.PI) * 0.45;
      });
      for (const w of shock) {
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
      shock.forEach((w, i) => {
        w.t = -i * 0.12;
        w.r = r * (i ? 0.7 : 1);
        w.m.visible = true;
        w.m.position.set(at.x, at.y + 0.2, at.z);
        w.m.scale.setScalar(0.5);
      });
    },
  };
}
