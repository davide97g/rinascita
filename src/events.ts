// Eventi a sorpresa: ogni 3,5-5 minuti di gioco attivo (dopo i primi minuti) succede qualcosa.
//  - Pioggia d'oro: rifiuti d'oro cadono dal cielo attorno a Bidino, si aspirano per crediti.
//  - Scarico abusivo: un camion arriva, scarica una montagna di sacchi e scatole e scappa.
//  - Ora di punta: crediti ×2 per 45 s (anche lo scarico del cestino).
//  - Tromba d'aria: un vortice gira attorno a Bidino e gli butta nel bocchettone i rifiuti che solleva.
// Sono un regalo, non la rendita: ogni evento vale ~35-40 s del guadagno recente del giocatore (+10-15% in una
// sessione). Qui anche l'HUD degli eventi e del boss (src/boss.ts) e il loro stile (iniettato, niente index.html).
import * as THREE from 'three';
import { MAT, TRASH, TRASH_BY_ID, ZONES } from './data';
import { zoneDist, type Field, type Item } from './field';
import * as G from './game';
import { fmtKg } from './format';
import { sfx } from './audio';
import { groundY } from './terrain';
import { TOON } from './trashView';
import { trashGeometry, trashMaterial } from './models/trash';
import { box, cyl, glass, glow, group, mat, mesh, metal, rbox, PI } from './models/kit';
import { optimizeModel } from './models/optimize';
import { createBosses } from './boss';

/** Quello che main.ts presta agli eventi e ai boss (closure sulle sue variabili). */
export type SurpriseCtx = {
  scene: THREE.Scene;
  field: Field;
  fx: { confetti(at: THREE.Vector3, n?: number, power?: number): void; goldMat: THREE.Material };
  P: { x: number; z: number; h: number; speed: number };
  st: () => G.State;
  /** Statistiche dell'attrezzo (con la frenesia). */
  gear: () => ReturnType<typeof G.gear>;
  sucking: () => boolean;
  nozzle: () => THREE.Vector3;
  toast(text: string): void;
  banner(title: string, sub: string): void;
  bigCard(name: string, kg: number, first: boolean): void;
  sideNote(label: string, name: string, desc: string, icon?: string, cls?: string): void;
  floatAt(x: number, z: number, text: string, big: boolean): void;
  coinFly(at: THREE.Vector3, n: number): void;
  /** Crediti già moltiplicati (riciclo, ora di punta): li aggiunge e dà xp. */
  credit(c: number): void;
  /** Scossone della camera e allargamento del campo visivo. */
  kick(shake: number, fov: number): void;
  hop(): void;
  dust(p: THREE.Vector3, size: number, n: number): void;
  clods(p: THREE.Vector3, n: number, power: number): void;
  /** Lancia un rifiuto del campo nel bocchettone del giocatore (va nel cestino). false se non ci sta. */
  pullItem(it: Item): boolean;
  /** Il gioco è in pausa per l'utente (shop, finestre, recupero offline). */
  paused(): boolean;
  save(): void;
};

/** Camera: main.ts allontana e abbassa l'inquadratura di tanto così (per vedere il boss intero). */
export const camAim = { back: 0, tilt: 0 };

export type EventId = 'pioggia' | 'scarico' | 'punta' | 'tromba';
export const EVENTS: Record<EventId, { name: string; sub: string }> = {
  pioggia: { name: 'PIOGGIA D’ORO!', sub: 'rifiuti d’oro dal cielo: aspirali prima che spariscano' },
  scarico: { name: 'SCARICO ABUSIVO!', sub: 'un camion ha scaricato una montagna di roba: ripulisci!' },
  punta: { name: 'ORA DI PUNTA!', sub: 'crediti ×2 per 45 secondi: scarica adesso!' },
  tromba: { name: 'TROMBA D’ARIA!', sub: 'il vortice ti butta i rifiuti nel bocchettone' },
};
/** Minuti di gioco attivo tra un evento e l'altro (in secondi), e quando arriva il primo. */
const GAP = [210, 300], FIRST = 75;

type Live = { id: EventId; t: number; dur: number; update(dt: number): boolean; chip(): string; end(): void };

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
const fmtS = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;

// ---------- stile e DOM dell'HUD (eventi e boss) ----------
const CSS = `
.surp { position: fixed; z-index: 6; left: 50%; transform: translateX(-50%); bottom: calc(86px + var(--pad, 0px) + env(safe-area-inset-bottom, 0px)); display: grid; gap: 8px; justify-items: center; pointer-events: none; width: min(540px, 92vw); }
.evchip { display: flex; gap: 10px; align-items: center; background: #2b3140; color: #fff; border: 3px solid #ffcc33; border-radius: 14px; box-shadow: 0 4px 0 var(--line, #1f2430); padding: 5px 12px 6px; animation: slin .35s ease-out; }
.evchip .en { font-family: var(--head); font-size: 17px; letter-spacing: .02em; color: #ffcc33; }
.evchip .es { font-size: 12px; font-weight: 900; opacity: .9; font-variant-numeric: tabular-nums; }
.evchip .et { font-family: var(--head); font-size: 17px; background: #ffcc33; color: #1f2430; border-radius: 8px; padding: 0 7px; font-variant-numeric: tabular-nums; }
.evchip.punta { border-color: #48c25a; } .evchip.punta .en { color: #7be36b; } .evchip.punta .et { background: #7be36b; }
.evchip.tromba { border-color: #9fc4ff; } .evchip.tromba .en { color: #bcd6ff; } .evchip.tromba .et { background: #bcd6ff; }
.bossbar { width: 100%; background: #2b3140; color: #fff; border: 3px solid #ff4a8a; border-radius: 16px; box-shadow: 0 4px 0 var(--line, #1f2430); padding: 6px 12px 7px; animation: slin .35s ease-out; }
.bossbar .bbn { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
.bossbar .bbt { font-family: var(--head); font-size: 20px; color: #ff8ab4; -webkit-text-stroke: 0; }
.bossbar .bbf { font-size: 11px; font-weight: 900; letter-spacing: .1em; text-transform: uppercase; color: #7be36b; }
.bossbar.weak .bbf { color: #ff8a7a; }
.bossbar .bbar { position: relative; height: 16px; border-radius: 99px; background: #1a1e28; border: 2px solid #11141b; overflow: hidden; margin: 4px 0 2px; }
.bossbar .bbar i, .bossbar .bbar b { position: absolute; left: 0; top: 0; bottom: 0; width: 100%; display: block; }
.bossbar .bbar b { background: #fff; transition: width .6s ease-in .15s; }
.bossbar .bbar i { background: linear-gradient(#ff8ab4, #e0306a); z-index: 1; transition: width .1s; }
.bossbar .bbk { font-size: 11.5px; font-weight: 900; opacity: .85; font-variant-numeric: tabular-nums; }
.bossbar.hit { animation: bhit .12s linear infinite alternate; }
@keyframes bhit { from { transform: translateX(-2px); } to { transform: translateX(2px) rotate(.3deg); } }
body.rush #cashChip { background: #7be36b; animation: bump .5s ease-in-out infinite alternate; }
body.rush #cashChip .lbl::after { content: " ×2"; color: #1f2430; }
@media (max-width: 640px) { .surp { bottom: calc(10px + var(--pad, 0px) + env(safe-area-inset-bottom, 0px)); } .bossbar .bbt { font-size: 16px; } }
`;
function makeHud() {
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const root = document.createElement('div');
  root.className = 'surp';
  root.innerHTML = `<div class="evchip" hidden><span class="en"></span><span class="es"></span><span class="et"></span></div>
    <div class="bossbar" hidden><div class="bbn"><span class="bbt"></span><span class="bbf"></span></div><div class="bbar"><b></b><i></i></div><div class="bbk"></div></div>`;
  document.body.appendChild(root);
  return { chip: root.querySelector('.evchip') as HTMLElement, bar: root.querySelector('.bossbar') as HTMLElement };
}

export function createSurprises(ctx: SurpriseCtx) {
  const ui = makeHud();
  const boss = createBosses(ctx, ui);
  const q = new URLSearchParams(location.search);
  let now = 0, lastActive = -99, next = -1, live: Live | null = null, lastId = '';
  const forced = q.get('event') as EventId | null;
  if (forced) next = 2;
  const fast = q.has('evfast');

  // ---------- guadagno recente (crediti/s, senza l'ora di punta): misura il valore degli eventi ----------
  let rate = 0, rateAt = 0, rateTotal = -1, rateN = 0;
  function trackRate() {
    const s = ctx.st();
    if (now - rateAt < 2) return;
    const dt = now - rateAt;
    rateAt = now;
    if (rateTotal < 0 || ctx.paused()) {
      rateTotal = s.total;
      return;
    }
    const r = ((s.total - rateTotal) / dt) * (G.creditMult(s) / G.boost.credits);
    rateTotal = s.total;
    // finestra di ~2 minuti; i primi campioni pesano di più per partire subito
    const a = Math.max(1 / 60, 1 / ++rateN);
    rate += (r - rate) * a;
  }
  /** Valore di un evento: tanti secondi di guadagno recente (minimo: un mezzo cestino). */
  const worth = (sec: number) => {
    const s = ctx.st();
    return Math.max(rate * sec, G.gear(s).bin * 0.5 * G.creditMult(s) / G.boost.credits);
  };

  // ---------- suction center del giocatore ----------
  const suction = () => {
    const g = ctx.gear(), P = ctx.P;
    return { g, on: ctx.sucking(), cx: P.x + Math.sin(P.h) * g.radius * 0.45, cz: P.z + Math.cos(P.h) * g.radius * 0.45 };
  };
  /** Punto libero attorno al giocatore (dentro le zone aperte). */
  function spot(rMin: number, rMax: number, a0 = Math.random() * PI * 2) {
    const P = ctx.P, open = G.zonesOpen(ctx.field);
    if (q.has('evnear')) (rMin *= 0.4), (rMax *= 0.4); // test: tutto a portata di bocchettone
    for (let k = 0; k < 20; k++) {
      const a = a0 + k * 0.9, r = rMin + Math.random() * (rMax - rMin);
      const x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
      if (zoneDist(x, z) < ZONES[open - 1].r - 3 && Math.hypot(x, z) < 735 && !boss.near(x, z, 12)) return [x, z] as [number, number];
    }
    return [P.x, P.z] as [number, number];
  }

  // =====================================================================================
  // Pioggia d'oro
  // =====================================================================================
  const beamGeo = new THREE.CylinderGeometry(0.12, 0.45, 26, 8, 1, true);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd040, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  function pioggia(): Live {
    const s = suction();
    const kinds = TRASH.map((t, i) => ({ t, i })).filter((k) => k.t.tier <= Math.min(4, s.g.tier));
    const N = 7, total = worth(42), each = total / N;
    type Piece = { mesh: THREE.Mesh; beam: THREE.Mesh; x: number; z: number; y: number; vy: number; delay: number; landed: boolean; fly: number; from: THREE.Vector3; sc: number; spin: number };
    const pieces: Piece[] = [];
    for (let i = 0; i < N; i++) {
      const k = kinds[Math.floor(Math.random() * kinds.length)];
      // a ventaglio davanti a Bidino (dove guarda la camera), qualcuno di lato
      const [x, z] = spot(4 + s.g.radius * 0.3, 10 + s.g.radius * 0.9, ctx.P.h + (i / (N - 1) - 0.5) * 2.8 + (Math.random() - 0.5) * 0.3);
      const m = new THREE.Mesh(trashGeometry(k.t.id), ctx.fx.goldMat);
      const sc = TOON[k.t.tier] * 1.5 * Math.max(1, Math.min(3, s.g.radius / 6));
      m.scale.setScalar(sc);
      m.castShadow = true;
      m.visible = false;
      const bm = new THREE.Mesh(beamGeo, beamMat);
      bm.visible = false;
      ctx.scene.add(m, bm);
      pieces.push({ mesh: m, beam: bm, x, z, y: groundY(x, z) + 28 + Math.random() * 6, vy: -4, delay: 0.3 + i * 0.35, landed: false, fly: -1, from: new THREE.Vector3(), sc, spin: (Math.random() - 0.5) * 8 });
    }
    let got = 0, gotC = 0;
    const left = () => pieces.filter((p) => p.fly < 1).length;
    return {
      id: 'pioggia', t: 0, dur: 35,
      chip: () => `${left()} da prendere`,
      update(dt) {
        const S = suction();
        for (const p of pieces) {
          if (p.fly >= 1) continue;
          if (p.delay > 0) {
            p.delay -= dt;
            if (p.delay <= 0) {
              p.mesh.visible = p.beam.visible = true;
              sfx.treasureAppear();
            }
            continue;
          }
          const gy = groundY(p.x, p.z);
          if (p.fly >= 0) {
            p.fly = Math.min(1, p.fly + dt / 0.6);
            const k = p.fly, to = ctx.nozzle();
            p.mesh.position.lerpVectors(p.from, to, k * k);
            p.mesh.position.y += Math.sin(k * PI) * 1.6;
            p.mesh.rotation.y += dt * 22;
            p.mesh.scale.setScalar(p.sc * (1 - k * 0.85));
            if (k >= 1) {
              ctx.scene.remove(p.mesh, p.beam);
              got++;
              gotC += each;
              ctx.credit(each);
              ctx.floatAt(to.x, to.z, '+' + fmtKg(each), true);
              ctx.fx.confetti(to, 50, 0.8);
              sfx.collect(true);
              sfx.bigOne();
              ctx.kick(0.1, 1.5);
              if (got === N) {
                ctx.bigCard('Pioggia d’oro: tutto preso!', gotC, false);
                ctx.coinFly(to, 12);
                sfx.treasure();
              }
            }
            continue;
          }
          if (!p.landed) {
            p.vy -= 22 * dt;
            p.y += p.vy * dt;
            p.mesh.rotation.y += p.spin * dt;
            p.mesh.rotation.x += p.spin * 0.5 * dt;
            if (p.y <= gy + 0.5) {
              p.y = gy + 0.5;
              if (p.vy < -6) {
                p.vy = -p.vy * 0.3;
                _v.set(p.x, gy + 0.1, p.z);
                ctx.dust(_v, 0.8, 4);
                ctx.clods(_v, 6, 1);
                ctx.fx.confetti(_v.setY(gy + 0.6), 14, 0.5);
                sfx.pop(4);
                ctx.kick(0.05, 0);
              } else p.landed = true;
            }
          } else {
            p.y = gy + 0.5 + Math.sin(now * 2.5 + p.x) * 0.2;
            p.mesh.rotation.y += dt * 1.8;
            p.mesh.rotation.x *= 0.9;
          }
          p.mesh.position.set(p.x, p.y, p.z);
          p.beam.position.set(p.x, p.y + 13, p.z);
          const fade = Math.min(1, (this.dur - this.t) / 3);
          p.mesh.scale.setScalar(p.sc * fade);
          beamMat.opacity = 0.2 + 0.1 * Math.sin(now * 5);
          if (S.on && Math.hypot(p.x - S.cx, p.z - S.cz) < S.g.radius + 1 && p.y < gy + 3) {
            p.fly = 0;
            p.from.copy(p.mesh.position);
            p.beam.visible = false;
          }
        }
        return got < N;
      },
      end() {
        for (const p of pieces) ctx.scene.remove(p.mesh, p.beam);
      },
    };
  }

  // =====================================================================================
  // Scarico abusivo: camion "Smaltimenti Furbetti", roba vera da aspirare
  // =====================================================================================
  let truck: ReturnType<typeof makeTruck> | null = null;
  const insts = new Map<number, THREE.InstancedMesh>();
  function inst(kind: number) {
    let im = insts.get(kind);
    if (!im) {
      im = new THREE.InstancedMesh(trashGeometry(TRASH[kind].id), trashMaterial, 48);
      im.castShadow = true;
      im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      ctx.scene.add(im);
      insts.set(kind, im);
    }
    return im;
  }
  function scarico(): Live {
    const s = suction();
    if (!truck) truck = makeTruck();
    const T = truck;
    // dove scarica: davanti/di lato a Bidino; il camion arriva da lontano e riparte
    const [dx, dz] = spot(9 + s.g.radius * 0.4, 13 + s.g.radius * 0.6, ctx.P.h + (Math.random() - 0.5) * 1.6);
    const ang = Math.random() * PI * 2; // direzione di marcia
    const fx = Math.sin(ang), fz = Math.cos(ang);
    const stopX = dx + fx * 4.2, stopZ = dz + fz * 4.2; // il cassone (dietro) sopra il punto di scarico
    let tx = stopX - fx * 60, tz = stopZ - fz * 60;
    T.group.visible = true;
    ctx.scene.add(T.group);
    const pool = TRASH.map((t, i) => ({ t, i })).filter((k) => k.t.tier >= 2 && k.t.tier <= Math.min(4, s.g.tier) && k.t.size < 1);
    const small = TRASH.map((t, i) => ({ t, i })).filter((k) => k.t.tier === 1);
    const N = 38, total = worth(36);
    type It = { kind: number; p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; w: THREE.Vector3; state: number; t: number; from: THREE.Vector3; sc: number; value: number };
    const items: It[] = [];
    let phase = 0, pt = 0, spawned = 0, got = 0, gotC = 0, hitN = 0;
    // una montagna di sacchi e scatole, qua e là qualche ingombrante
    const W8: Record<string, number> = { sacco: 9, pacco: 7, pizza: 4, scarpa: 1.5, prongles: 1.5 };
    const weights = (k: { t: (typeof TRASH)[number] }) => W8[k.t.id] ?? (k.t.tier >= 4 ? 0.35 : 0.6);
    const pick = () => {
      if (Math.random() < 0.25 || !pool.length) return small[Math.floor(Math.random() * small.length)].i;
      let tot = 0;
      for (const k of pool) tot += weights(k);
      let r = Math.random() * tot;
      for (const k of pool) if ((r -= weights(k)) <= 0) return k.i;
      return pool[0].i;
    };
    const left = () => items.filter((it) => it.state < 3).length + (N - spawned);
    return {
      id: 'scarico', t: 0, dur: 70,
      chip: () => (phase === 0 ? 'arriva il camion…' : `${left()} da aspirare`),
      update(dt) {
        pt += dt;
        // ----- camion -----
        if (phase === 0) {
          const d = Math.hypot(stopX - tx, stopZ - tz);
          const sp = Math.min(16, 2 + d * 0.7);
          tx += fx * sp * dt;
          tz += fz * sp * dt;
          T.anim(sp, 0, dt);
          if (d < 0.3) {
            phase = 1;
            pt = 0;
            T.horn();
          }
        } else if (phase === 1) {
          // ribalta il cassone e la roba rotola giù
          const k = Math.min(1, pt / 0.9);
          T.anim(0, k, dt);
          if (pt > 0.5 && spawned < N) {
            const want = Math.min(N, Math.floor((pt - 0.5) * 26));
            while (spawned < want) {
              const kind = pick();
              const t = TRASH[kind];
              const side = (Math.random() - 0.5) * 2;
              const p = new THREE.Vector3(stopX - fx * 3.6 + fz * side * 0.9, groundY(stopX, stopZ) + 2.2 + Math.random() * 0.8, stopZ - fz * 3.6 - fx * side * 0.9);
              const v = new THREE.Vector3(-fx * (3 + Math.random() * 4) + fz * side * 2.2, 1 + Math.random() * 3, -fz * (3 + Math.random() * 4) - fx * side * 2.2);
              items.push({
                kind, p, v, q: new THREE.Quaternion().setFromEuler(_e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)), w: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9),
                state: 0, t: 0, from: new THREE.Vector3(), sc: TOON[t.tier] * (0.9 + Math.random() * 0.25), value: total / N,
              });
              spawned++;
              if (spawned % 4 === 0) sfx.rip(MAT[t.id], t.tier);
            }
          }
          if (spawned >= N && pt > 2.3) {
            phase = 2;
            pt = 0;
          }
        } else if (phase === 2) {
          const k = Math.max(0, 1 - pt / 0.7);
          const sp = Math.min(18, pt * 9);
          tx += fx * sp * dt;
          tz += fz * sp * dt;
          T.anim(sp, k, dt);
          if (pt > 6) {
            phase = 3;
            T.group.visible = false;
          }
        }
        if (phase < 3) {
          T.group.position.set(tx, groundY(tx, tz), tz);
          T.group.rotation.y = ang;
          if (phase !== 1 && Math.random() < 0.3) ctx.dust(_v.set(tx - fx * 3, groundY(tx, tz) + 0.2, tz - fz * 3), 0.6, 1);
        }
        // ----- roba scaricata -----
        const S = suction();
        let flying = 0;
        for (const it of items) if (it.state === 2) flying++;
        for (const it of items) {
          if (it.state === 3) continue;
          const t = TRASH[it.kind];
          if (it.state <= 1) {
            if (it.state === 0) {
              it.v.y -= 18 * dt;
              it.p.addScaledVector(it.v, dt);
              _q.setFromEuler(_e.set(it.w.x * dt, it.w.y * dt, it.w.z * dt));
              it.q.multiply(_q);
              const gy = groundY(it.p.x, it.p.z) + 0.05;
              if (it.p.y < gy) {
                it.p.y = gy;
                if (Math.abs(it.v.y) > 2.5) {
                  it.v.set(it.v.x * 0.55, -it.v.y * 0.3, it.v.z * 0.55);
                  it.w.multiplyScalar(0.6);
                  if (Math.random() < 0.3) ctx.dust(it.p, 0.4 + t.size, 1);
                } else {
                  it.state = 1;
                  // si appoggia: tiene l'imbardata, toglie quasi tutta l'inclinazione
                  _e.setFromQuaternion(it.q, 'YXZ');
                  it.q.setFromEuler(_e.set(_e.x * 0.25, _e.y, _e.z * 0.25, 'YXZ'));
                }
              }
            }
            const d = Math.hypot(it.p.x - S.cx, it.p.z - S.cz);
            if (S.on && flying < S.g.flow + 4 && d < S.g.radius + t.size * 0.5 && phase >= 1) {
              it.state = 2;
              it.t = 0;
              it.from.copy(it.p);
              flying++;
              if (t.tier >= 2) sfx.rip(MAT[t.id], t.tier);
            }
          } else {
            it.t += dt;
            const k = Math.min(1, it.t / (0.35 + t.tier * 0.06 + it.from.distanceTo(ctx.nozzle()) * 0.015));
            const e = k * k * k * 0.85 + k * 0.15, to = ctx.nozzle();
            it.p.lerpVectors(it.from, to, e);
            it.p.y += Math.sin(k * PI) * (0.6 + it.from.distanceTo(to) * 0.12);
            _q.setFromEuler(_e.set(dt * 9, dt * 7, dt * 5));
            it.q.multiply(_q);
            if (k >= 1) {
              it.state = 3;
              got++;
              gotC += it.value;
              ctx.credit(it.value);
              sfx.hit(MAT[t.id], t.tier, 3 + Math.min(30, hitN++));
              ctx.dust(to, 0.25 + t.tier * 0.1, 1);
              if (hitN % 6 === 0) ctx.floatAt(to.x, to.z, '+' + fmtKg(it.value * 6), false);
              if (got === N) {
                ctx.bigCard('Scarico ripulito!', gotC, false);
                ctx.fx.confetti(to, 120, 1);
                ctx.coinFly(to, 10);
                sfx.treasure();
              }
            }
          }
        }
        draw(items, this.t > this.dur - 3 ? Math.max(0, (this.dur - this.t) / 3) : 1);
        return phase < 3 || got < N;
      },
      end() {
        T.group.visible = false;
        draw([], 1);
      },
    };
  }
  function draw(items: { kind: number; p: THREE.Vector3; q: THREE.Quaternion; state: number; t: number; sc: number }[], fade: number) {
    for (const im of insts.values()) im.count = 0;
    for (const it of items) {
      if (it.state === 3) continue;
      const im = inst(it.kind);
      if (im.count >= 48) continue;
      const sq = it.state === 2 ? Math.max(0.1, 1 - Math.pow(Math.min(1, it.t / 0.6), 4) * 0.9) : 1;
      im.setMatrixAt(im.count++, _m.compose(it.p, it.q, _s.setScalar(it.sc * sq * fade)));
    }
    for (const im of insts.values()) {
      im.visible = im.count > 0;
      if (im.count) im.instanceMatrix.needsUpdate = true;
    }
  }

  // =====================================================================================
  // Ora di punta: crediti ×2
  // =====================================================================================
  function punta(): Live {
    G.boost.credits = 2;
    document.body.classList.add('rush');
    const s = ctx.st();
    if (s.bin > 0) setTimeout(() => ctx.toast('Il cestino vale doppio: corri a scaricarlo!'), 1800);
    return {
      id: 'punta', t: 0, dur: 45,
      chip: () => 'crediti ×2',
      update: () => true,
      end() {
        G.boost.credits = 1;
        document.body.classList.remove('rush');
        ctx.toast('Fine dell’ora di punta');
      },
    };
  }

  // =====================================================================================
  // Tromba d'aria: vortice di polvere e rifiuti che gira attorno a Bidino
  // =====================================================================================
  let twister: { puffs: THREE.InstancedMesh; debris: THREE.InstancedMesh[] } | null = null;
  function tromba(): Live {
    if (!twister) {
      const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: 0xcfc2a8, roughness: 1, transparent: true, opacity: 0.6, depthWrite: false }), 110);
      puffs.frustumCulled = false;
      const debris = ['sacco', 'pizza', 'lattina', 'patatine', 'pacco'].map((id) => {
        const im = new THREE.InstancedMesh(trashGeometry(id), trashMaterial, 4);
        im.frustumCulled = false;
        im.castShadow = true;
        return im;
      });
      twister = { puffs, debris };
    }
    const W = twister;
    ctx.scene.add(W.puffs, ...W.debris);
    W.puffs.visible = true;
    for (const d of W.debris) d.visible = true;
    const [x0, z0] = spot(14, 18);
    const c = new THREE.Vector3(x0, 0, z0);
    let orbit = 0, pullAt = 0, fullHint = false, pulled = 0;
    const H = 16;
    return {
      id: 'tromba', t: 0, dur: 28,
      chip: () => `${pulled} rifiuti lanciati`,
      update(dt) {
        const P = ctx.P, g = ctx.gear();
        const grow = Math.min(1, this.t / 1.5) * Math.min(1, (this.dur - this.t) / 1.5);
        // gira attorno a Bidino, a distanza giusta per la portata
        // gira davanti a Bidino, da un lato all'altro: si vede e gli butta la roba davanti
        orbit = P.h + Math.sin(this.t * 0.45) * 1.2;
        const R = 7 + g.radius * 0.6;
        const wx = P.x + Math.sin(orbit) * R, wz = P.z + Math.cos(orbit) * R;
        c.x += (wx - c.x) * Math.min(1, dt * 0.9);
        c.z += (wz - c.z) * Math.min(1, dt * 0.9);
        const gy = groundY(c.x, c.z);
        const w = 1 + g.radius * 0.04; // più grosso con attrezzi grossi
        for (let i = 0; i < 110; i++) {
          const h = (i / 110) * H * w;
          const a = i * 0.71 + now * (6 - (i / 110) * 3);
          const r = (0.5 + Math.pow(h / (H * w), 1.6) * 5 * w) * (0.85 + 0.15 * Math.sin(i * 1.7 + now * 3));
          _v.set(c.x + Math.cos(a) * r, gy + h, c.z + Math.sin(a) * r);
          W.puffs.setMatrixAt(i, _m.compose(_v, _q.identity(), _s.setScalar((0.6 + h * 0.08 * w) * grow * (0.8 + 0.4 * ((i * 7) % 5) / 5))));
        }
        W.puffs.instanceMatrix.needsUpdate = true;
        W.debris.forEach((im, j) => {
          for (let i = 0; i < 4; i++) {
            const k = j * 4 + i, h = (1 + ((k * 2.3) % 12)) * w;
            const a = k * 1.9 + now * (3.2 - h * 0.08);
            const r = (0.8 + Math.pow(h / (H * w), 1.6) * 5 * w) * 1.1;
            _v.set(c.x + Math.cos(a) * r, gy + h, c.z + Math.sin(a) * r);
            _q.setFromEuler(_e.set(now * 3 + k, now * 4 + k * 2, 0));
            im.setMatrixAt(i, _m.compose(_v, _q, _s.setScalar(TOON[TRASH[TRASH_BY_ID[['sacco', 'pizza', 'lattina', 'patatine', 'pacco'][j]]].tier] * grow)));
          }
          im.instanceMatrix.needsUpdate = true;
        });
        if (Math.random() < dt * 14) ctx.dust(_v.set(c.x + (Math.random() - 0.5) * 3, gy + 0.2, c.z + (Math.random() - 0.5) * 3), 1, 1);
        // solleva i rifiuti sotto di sé e li butta nel bocchettone
        pullAt -= dt;
        if (pullAt <= 0 && this.t > 1 && this.t < this.dur - 1) {
          pullAt = 0.11;
          let best: Item | null = null, bd = 1e9;
          const RR = 4 + g.radius * 0.25;
          ctx.field.near(c.x, c.z, RR, (it) => {
            if (TRASH[it.kind].tier > g.tier) return;
            const d = Math.hypot(it.x - c.x, it.z - c.z);
            if (d < RR && d < bd) {
              bd = d;
              best = { ...it };
            }
          });
          if (best) {
            if (ctx.pullItem(best)) {
              pulled++;
              if (pulled % 3 === 0) sfx.rip(MAT[TRASH[(best as Item).kind].id], 2);
            } else if (!fullHint) {
              fullHint = true;
              ctx.toast('Cestino pieno: la tromba d’aria non sa dove buttare la roba!');
            }
          }
        }
        return true;
      },
      end() {
        ctx.scene.remove(W.puffs, ...W.debris);
      },
    };
  }

  const MAKERS: Record<EventId, () => Live> = { pioggia, scarico, punta, tromba };
  function start(id: EventId) {
    if (live) stop();
    const s = ctx.st();
    live = MAKERS[id]();
    lastId = id;
    s.surprise.events++;
    s.surprise.kinds[id] = (s.surprise.kinds[id] || 0) + 1;
    ctx.banner(EVENTS[id].name, EVENTS[id].sub);
    sfx.treasureAppear();
    sfx.upgrade();
    ctx.kick(0.25, 3);
    ui.chip.className = 'evchip ' + id;
    ui.chip.hidden = false;
    (ui.chip.querySelector('.en') as HTMLElement).textContent = EVENTS[id].name.replace('!', '');
  }
  function stop() {
    if (!live) return;
    live.end();
    live = null;
    ui.chip.hidden = true;
  }

  // ?sdebug: stato in chiaro per i test headless
  const dbg = q.has('sdebug') ? document.body.appendChild(Object.assign(document.createElement('pre'), { id: 'sdebug', className: 'perf' })) : null;
  if (dbg) dbg.style.cssText = 'left:auto;right:8px;bottom:120px';
  let dbgAt = 0;
  function debug() {
    if (!dbg || now - dbgAt < 0.5) return;
    dbgAt = now;
    const b = boss.cur;
    dbg.textContent = JSON.stringify({ P: [+ctx.P.x.toFixed(1), +ctx.P.z.toFixed(1), +ctx.P.h.toFixed(2)], next: +next.toFixed(1), live: live?.id, rate: +rate.toFixed(3), boss: b && { z: b.zone, x: +b.x.toFixed(1), zz: +b.z.toFixed(1), hp: +b.hp.toFixed(1), tris: b.m.tris, tp: b.m.group.userData.trisParts, td: b.m.group.userData.trisDeco, parts: b.m.parts.length, left: b.queue.length }, kg: +ctx.st().kg.toFixed(1), sur: ctx.st().surprise }, null, 1);
  }

  function update(dt: number) {
    now += dt;
    debug();
    const s = ctx.st();
    if (ctx.P.speed > 0.5 || ctx.sucking()) lastActive = now;
    const active = now - lastActive < 15 && !ctx.paused() && document.visibilityState === 'visible';
    if (active) trackRate();
    boss.update(dt);
    // calendario: solo dopo i primi minuti (2° attrezzo o 5 minuti di gioco), solo giocando davvero
    if (!live) {
      if (next < 0 && ((s.tools.length >= 3 && s.tut >= G.TUT_DONE) || s.play >= 420)) next = fast ? 10 : FIRST;
      if (next > 0 && active) next = Math.max(0, next - dt);
      if (next === 0 && !boss.fighting()) {
        const ids = (Object.keys(MAKERS) as EventId[]).filter((x) => x !== lastId);
        start(forced && !s.surprise.events ? forced : ids[Math.floor(Math.random() * ids.length)]);
        next = fast ? 30 : GAP[0] + Math.random() * (GAP[1] - GAP[0]);
      }
      return;
    }
    if (!ctx.paused()) live.t += dt; // nello shop il tempo dell'evento si ferma
    const going = live.update(dt);
    debug();
    const el = ui.chip;
    (el.querySelector('.es') as HTMLElement).textContent = live.chip();
    (el.querySelector('.et') as HTMLElement).textContent = fmtS(live.dur - live.t);
    if (!going || live.t >= live.dur) stop();
  }

  return {
    update,
    boss,
    start,
    stop,
    get live() {
      return live?.id || null;
    },
    get next() {
      return next;
    },
    get rate() {
      return rate;
    },
  };
}

// ---------- camion dello scarico abusivo ----------
function makeTruck() {
  // cabina arancione, cassone ribaltabile grigio con la scritta, sei ruote
  const label = (() => {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 128;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#e8e2d2';
    c.fillRect(0, 0, 512, 128);
    c.fillStyle = '#c0392b';
    c.font = '800 50px Barlow, Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText('SMALTIMENTI', 256, 58);
    c.fillStyle = '#1f2430';
    c.font = '800 38px Barlow, Arial, sans-serif';
    c.fillText('FURBETTI srl', 256, 104);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const orange = mat(0xff8a1a, { rough: 0.45 }), dark = mat(0x2b2f38, { rough: 0.7 }), tyre = mat(0x1d1e22, { rough: 0.9 });
  const chassis = mesh(box(2.2, 0.35, 7.4), dark, { p: [0, 0.75, 0] });
  const cab = group([
    mesh(rbox(2.4, 2.1, 2, 0.25), orange, { p: [0, 1.95, 0] }),
    mesh(rbox(2.2, 0.9, 0.1, 0.05), glass(0x9fd0f0, 0.7), { p: [0, 2.35, 1.0] }),
    mesh(box(2.42, 0.3, 0.5), metal(0xd8dde4), { p: [0, 1.05, 1.05] }),
    mesh(cyl(0.16, 0.16, 0.08, 12), glow(0xfff2b0, 1.8), { p: [-0.85, 1.25, 1.02], r: [PI / 2, 0, 0] }),
    mesh(cyl(0.16, 0.16, 0.08, 12), glow(0xfff2b0, 1.8), { p: [0.85, 1.25, 1.02], r: [PI / 2, 0, 0] }),
    mesh(box(1.6, 0.18, 0.18), glow(0xffaa00, 1.4), { p: [0, 3.08, 0.2] }),
  ], { p: [0, 0, 2.55] });
  const bed = new THREE.Group();
  bed.position.set(0, 1.0, -3.6); // cerniera in fondo al telaio
  const bedM = mat(0x7d8590, { rough: 0.6, metal: 0.3 });
  bed.add(
    mesh(box(2.5, 0.2, 5.2), bedM, { p: [0, 0.1, 2.6] }),
    mesh(box(0.16, 1.4, 5.2), bedM, { p: [-1.17, 0.9, 2.6] }),
    mesh(box(0.16, 1.4, 5.2), bedM, { p: [1.17, 0.9, 2.6] }),
    mesh(box(2.5, 1.4, 0.16), bedM, { p: [0, 0.9, 5.15] }),
    mesh(new THREE.PlaneGeometry(3.6, 0.9), mat(0xffffff, { map: label, rough: 0.6 }), { p: [1.26, 0.9, 2.6], r: [0, PI / 2, 0] }),
    mesh(new THREE.PlaneGeometry(3.6, 0.9), mat(0xffffff, { map: label, rough: 0.6 }), { p: [-1.26, 0.9, 2.6], r: [0, -PI / 2, 0] }),
  );
  // la roba nel cassone (si vede finché non ribalta)
  const load = new THREE.Group();
  ['sacco', 'pacco', 'sacco', 'pizza', 'sacco', 'pacco'].forEach((id, i) => {
    const m = new THREE.Mesh(trashGeometry(id), trashMaterial);
    m.position.set(-0.6 + (i % 3) * 0.6, 0.25, 1.2 + Math.floor(i / 3) * 1.8);
    m.rotation.y = i;
    m.scale.setScalar(1.6);
    load.add(m);
  });
  bed.add(load);
  const wheels: THREE.Object3D[] = [];
  for (const [z, sx] of [[2.6, -1], [2.6, 1], [-1.6, -1], [-1.6, 1], [-3, -1], [-3, 1]] as const) {
    const w = mesh(cyl(0.55, 0.55, 0.45, 16), tyre, { p: [sx * 1.15, 0.55, z], r: [0, 0, PI / 2] });
    w.add(mesh(cyl(0.3, 0.3, 0.47, 10), metal(0xc0c6ce), {}));
    wheels.push(w);
  }
  const g = group([chassis, cab, bed, ...wheels]);
  let roll = 0, tilt = 0, hornAt = -9, clock = 0;
  const anim = (speed: number, k: number, dt: number) => {
    clock += dt;
    roll += speed * dt / 0.55;
    for (const w of wheels) w.rotation.x = roll;
    tilt = k;
    bed.rotation.x = -tilt * 0.85;
    load.visible = tilt < 0.4;
    cab.position.y = Math.sin(clock * 30) * 0.02 * Math.min(1, speed / 5);
  };
  optimizeModel(g, () => {
    for (let i = 0; i < 6; i++) anim(i * 3, (i % 3) / 2, 0.1);
  }, [bed, load, cab, ...wheels]);
  anim(0, 0, 0);
  return {
    group: g,
    anim,
    horn() {
      if (clock - hornAt < 2) return;
      hornAt = clock;
      sfx.cantAfford();
      setTimeout(() => sfx.cantAfford(), 160);
    },
  };
}
