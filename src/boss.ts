// Boss di zona: quando una zona arriva al 30% pulito compare il suo boss, una creatura colossale fatta di rifiuti
// (src/models/bosses.ts). Si aspira a pezzi: ogni pezzo si stacca e vola nel bocchettone con scossoni, polvere e
// suoni; serve un attrezzo forte almeno quanto il boss. Sconfitto = premio grosso, trofeo, banner. Ignorarlo non
// blocca niente: sta lì, nel suo angolo, ad aspettarti. Vita e posto restano nel salvataggio (s.surprise).
import * as THREE from 'three';
import { MAT, STATIONS, STATION_R, TOOLS, TRASH_BY_ID, TRASH, ZONES } from './data';
import { zoneAt, zoneDist } from './field';
import * as G from './game';
import { fmtKg } from './format';
import { sfx } from './audio';
import { groundY } from './terrain';
import { bossKitReady, liteGeometry, makeBoss, type BossModel } from './models/bosses';
import { TOON } from './trashView';
import { trashMaterial } from './models/trash';
import { camAim, type SurpriseCtx } from './events';

/** I sei boss: forza minima dell'attrezzo, vita (kg da aspirare), premio in crediti (prima del riciclo). */
export const BOSSES = [
  { name: 'Il Materassone', tier: 2, hp: 40, reward: 40, blurb: 'Un materasso gigante con le molle per denti. Dorme in piedi, russa e non vuole lasciare il cortile.' },
  { name: 'Re dei Sacchi', tier: 3, hp: 250, reward: 900, blurb: 'Il sovrano della discarica: mille sacchi neri e una corona di lattine Moca Mola.' },
  { name: 'Frigo-Kong', tier: 4, hp: 1500, reward: 30000, blurb: 'Un gorilla di frigoriferi Frigo Smog. Si batte il petto e fa cadere i magneti.' },
  { name: 'Il Ciclope di copertoni', tier: 5, hp: 6000, reward: 110000, blurb: 'Gomme Pirello impilate, un occhio solo e una Fiot Pando come clava.' },
  { name: 'Montagna di Moca Mola', tier: 6, hp: 25000, reward: 450000, blurb: 'Un vulcano di distributori che erutta lattine. Frizzante e arrabbiato.' },
  { name: 'La Balena di plastica', tier: 6, hp: 60000, reward: 1.4e6, blurb: 'Il mare ha restituito tutto: bottiglie, sacchetti, patatine. In forma di balena.' },
];
const ZONE_OF = ['del cortile', 'della discarica', 'della periferia', 'della valle', 'della pianura', 'della costa'];
const ZONE_IN = ['nel cortile', 'nella discarica', 'in periferia', 'nella valle', 'in pianura', 'sulla costa'];
/** Percentuale di pulizia della zona a cui compare il boss. */
export const BOSS_AT = 0.3;
/** Briciole che volano via di continuo mentre lo aspiri (solo effetto): cosa c'è dentro ogni boss. */
const BITS = [
  ['pizza', 'patatine', 'lattina', 'bottiglia'],
  ['lattina', 'pizza', 'patatine', 'lattina2'],
  ['nutolla', 'lattina2', 'bottiglia2', 'prongles'],
  ['scarpa', 'lattina', 'bottiglia', 'cono'],
  ['lattina', 'bottiglia', 'lattina', 'bicchiere'],
  ['bottiglia2', 'bottiglia', 'patatine', 'bicchiere'],
];
/** Quota del premio pagata pezzo per pezzo (il resto alla sconfitta). */
const CHUNK_SHARE = 0.35;

type Chunk = { mesh: THREE.Mesh; t: number; pop: number; dur: number; p0: THREE.Vector3; p1: THREE.Vector3; q0: THREE.Quaternion; spin: THREE.Vector3; s0: THREE.Vector3; out: THREE.Vector3; kind: string; tier: number; value: number; last: boolean; bit?: boolean };
type Live = { zone: number; m: BossModel; x: number; z: number; yaw: number; hp: number; hpMax: number; queue: number[]; suck: number; hurt: number; dead: number; rise: number; hintAt: number; roarAt: number; dustAt: number; test: boolean; shown: number };

const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();

export function createBosses(ctx: SurpriseCtx, ui: { bar: HTMLElement }) {
  let ready = false;
  void bossKitReady.then(() => (ready = true));
  let cur: Live | null = null, lastDead: Live | null = null;
  const chunks: Chunk[] = [];
  let checkAt = 0, now = 0;
  const q = new URLSearchParams(location.search);
  let testBoss = q.get('boss') !== null ? Number(q.get('boss')) : -1;
  const testHp = q.get('bosshp') ? Number(q.get('bosshp')) : 1;

  // faro sopra il boss: si vede da lontano
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 2, 160, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff4a8a, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
  );
  beam.visible = false;
  ctx.scene.add(beam);

  const surp = () => ctx.st().surprise;
  /** Posto per il boss: davanti al giocatore se è nella zona, altrimenti un punto fisso a metà anello. */
  function place(zone: number, r: number, h: number, ahead: boolean): [number, number] {
    const P = ctx.P, open = G.zonesOpen(ctx.field);
    const ok = (x: number, z: number) =>
      (ahead || zoneAt(x, z) === zone) && zoneDist(x, z) < ZONES[open - 1].r - r - 2 && Math.hypot(x, z) < 735 - r && Math.hypot(x, z) > 10 + r &&
      STATIONS.every((st) => Math.hypot(st.x - x, st.z - z) > STATION_R + r + 4);
    if (ahead) {
      const g = ctx.gear(), d0 = Number(new URLSearchParams(location.search).get('bossd')) || Math.min(34, g.radius * 0.5 + r + 7 + h * 0.5);
      for (const d of [d0, d0 + 6, d0 + 14])
        for (let k = 0; k < 16; k++) {
          const a = ctx.P.h + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3;
          const x = P.x + Math.sin(a) * d, z = P.z + Math.cos(a) * d;
          if (ok(x, z)) return [x, z];
        }
    }
    const rr = zone === 0 ? 28 : (ZONES[zone - 1].r + ZONES[zone].r) / 2;
    for (let k = 0; k < 24; k++) {
      const a = zone * 1.9 + 0.5 + k * 0.45;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (ok(x, z)) return [x, z];
    }
    return [Math.cos(zone * 1.9 + 0.5) * rr, Math.sin(zone * 1.9 + 0.5) * rr];
  }

  function spawn(zone: number, test = false) {
    const B = BOSSES[zone];
    const m = makeBoss(zone);
    const sv = surp();
    const inZone = zoneAt(ctx.P.x, ctx.P.z) === zone;
    let at = test ? null : sv.bossAt[zone];
    const fresh = !at;
    if (!at) {
      at = place(zone, m.radius, m.height, test || inZone);
      if (!test) sv.bossAt[zone] = at;
    }
    const [x, z] = at;
    // pezzi in ordine di distacco: prima la roba appiccicata, per ultimo il corpo
    const queue = m.parts.map((_, i) => i).sort((a, b) => m.parts[a].order - m.parts[b].order);
    const hpMax = B.hp;
    const frac = test ? testHp : Math.min(1, sv.bossHp[zone] ?? 1);
    cur = { zone, m, x, z, yaw: Math.atan2(ctx.P.x - x, ctx.P.z - z), hp: hpMax * frac, hpMax, queue, suck: 0, hurt: 0, dead: -1, rise: fresh ? 0 : 1, hintAt: -99, roarAt: 0, dustAt: 0, test, shown: 1 };
    // vita già persa: quei pezzi non ci sono più
    const keep = Math.ceil(frac * queue.length);
    while (cur.queue.length > keep) m.hide(cur.queue.shift()!);
    m.group.position.set(x, groundY(x, z) - (fresh ? m.height * 1.1 : 0), z);
    m.group.rotation.y = cur.yaw;
    ctx.scene.add(m.group);
    if (fresh) {
      ctx.banner(B.name.toUpperCase() + '!', `il boss ${ZONE_OF[zone]} · aspiralo a pezzi · serve forza ${B.tier}`);
      ctx.toast(inZone || test ? B.blurb : `${B.name} è comparso ${ZONE_IN[zone]}: segui il faro rosa.`);
      sfx.bigOne();
      sfx.treasureAppear();
      ctx.kick(0.5, 4);
    } else ctx.toast(`${B.name} ti aspetta ${ZONE_IN[zone]} (${Math.round((cur.hp / hpMax) * 100)}% di vita)`);
    (window as any).tmBoss = { tris: m.tris, parts: m.parts.length, zone };
  }

  /** Stacca un pezzo: lo nasconde nel boss e lo fa volare (prima uno strappo verso fuori, poi nel bocchettone). */
  function detach(b: Live, i: number, value: number, last = false, delay = 0) {
    const p = b.m.parts[i];
    b.m.partWorld(i, _m);
    const mesh = new THREE.Mesh(p.im.geometry, trashMaterial);
    mesh.castShadow = true;
    _m.decompose(mesh.position, mesh.quaternion, mesh.scale);
    b.m.hide(i);
    ctx.scene.add(mesh);
    const ctr = _v.set(b.x, groundY(b.x, b.z) + b.m.height * 0.45, b.z);
    const out = mesh.position.clone().sub(ctr).setY(0).normalize().multiplyScalar(3 + Math.random() * 3);
    out.y = 4 + Math.random() * 4;
    const kind = p.kind, tier = TRASH[TRASH_BY_ID[kind]]?.tier ?? 3;
    chunks.push({
      mesh, t: -delay, pop: 0.28 + Math.random() * 0.12, dur: 0.45 + Math.min(0.5, mesh.position.distanceTo(ctx.nozzle()) * 0.02), p0: mesh.position.clone(), p1: new THREE.Vector3(),
      q0: mesh.quaternion.clone(), spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(10), s0: mesh.scale.clone(), out, kind, tier, value, last,
    });
    if (delay <= 0) {
      const gp = _v2.copy(mesh.position);
      gp.y = Math.max(groundY(gp.x, gp.z) + 0.2, gp.y);
      ctx.dust(gp, 0.6 + p.size * 0.15, 3);
      ctx.clods(_v2.set(gp.x, groundY(gp.x, gp.z) + 0.1, gp.z), 4, 1.2);
      sfx.rip(MAT[kind] || 'soft', Math.min(6, tier + 2));
      b.hurt = 1;
      ctx.kick(0.12 + Math.min(0.2, p.size * 0.02), 0.8);
    }
  }

  /** Briciola: un rifiuto piccolo strappato dalla superficie del boss dalla parte del giocatore. */
  function bit(b: Live, ax: number, az: number) {
    const list = BITS[b.zone], kind = list[Math.floor(Math.random() * list.length)];
    const mesh = new THREE.Mesh(liteGeometry(kind, 90), trashMaterial);
    const a = Math.atan2(ax - b.x, az - b.z) + (Math.random() - 0.5) * 1.4;
    const gy = groundY(b.x, b.z);
    mesh.position.set(b.x + Math.sin(a) * b.m.radius * 0.9, gy + 0.5 + Math.random() * b.m.height * 0.7, b.z + Math.cos(a) * b.m.radius * 0.9);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    mesh.scale.setScalar(TOON[TRASH[TRASH_BY_ID[kind]].tier] * 1.3);
    ctx.scene.add(mesh);
    const out = new THREE.Vector3(Math.sin(a), 0.8, Math.cos(a)).multiplyScalar(2 + Math.random() * 2);
    chunks.push({
      mesh, t: 0, pop: 0.12, dur: 0.3 + Math.random() * 0.15, p0: mesh.position.clone(), p1: new THREE.Vector3(), q0: mesh.quaternion.clone(),
      spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16), s0: mesh.scale.clone(), out, kind, tier: 1, value: 0, last: false, bit: true,
    });
  }

  function defeat(b: Live) {
    b.dead = 0;
    lastDead = b; // il premio lo paga l'ultimo pezzo che arriva nel bocchettone
    const B = BOSSES[b.zone];
    const sv = surp();
    if (!b.test) {
      if (!sv.bossDone.includes(b.zone)) sv.bossDone.push(b.zone);
      delete sv.bossHp[b.zone];
      delete sv.bossAt[b.zone];
    }
    sfx.bigOne();
    ctx.kick(0.6, 3);
    ctx.banner('BOSS SCONFITTO!', `${B.name} · arriva il premio…`);
  }
  /** Fine dello scoppio: premio, coriandoli, salvataggio. */
  function payout(b: Live) {
    const B = BOSSES[b.zone];
    const c = B.reward * (1 - CHUNK_SHARE) * G.creditMult(ctx.st());
    ctx.credit(c);
    ctx.bigCard(`${B.name} sconfitto!`, c, false);
    ctx.sideNote('Boss sconfitto', B.name, `+${fmtKg(c)} crediti · ${surp().bossDone.length}/6 boss`, '👑', 'gold');
    const at = new THREE.Vector3(b.x, groundY(b.x, b.z) + b.m.height * 0.5, b.z);
    ctx.fx.confetti(at, 420, 1.8);
    ctx.fx.confetti(new THREE.Vector3(ctx.P.x, groundY(ctx.P.x, ctx.P.z) + 1.5, ctx.P.z), 200, 1.2);
    ctx.coinFly(at, 16);
    sfx.reborn();
    sfx.treasure();
    ctx.kick(1, 10);
    ctx.hop();
    ctx.save();
  }

  function update(dt: number) {
    now += dt;
    if (ready && now - checkAt > 1) {
      checkAt = now;
      if (testBoss >= 0 && now > 1.5) {
        if (cur) remove(cur);
        spawn(Math.min(5, testBoss), true);
        testBoss = -1;
      } else if (!cur) {
        const sv = surp(), open = G.zonesOpen(ctx.field);
        for (let z = 0; z < open; z++)
          if (!sv.bossDone.includes(z) && ctx.field.zonePct(z) >= BOSS_AT) {
            spawn(z);
            break;
          }
      }
    }
    updateChunks(dt);
    // camera: col boss vicino si allontana e si abbassa, così si vede tutto
    const near = cur && cur.dead < 0 ? Math.max(0, Math.min(1, (55 + cur.m.height * 2 - Math.hypot(ctx.P.x - cur.x, ctx.P.z - cur.z)) / 25)) : 0;
    const big = cur ? Math.min(1.4, cur.m.height / 9) : 0;
    const close = cur ? Math.max(0, Math.min(1, 1 - (Math.hypot(ctx.P.x - cur.x, ctx.P.z - cur.z) - cur.m.radius) / 25)) : 0;
    camAim.back += (near * (0.45 + close * 0.5) * big - camAim.back) * Math.min(1, dt * 2);
    camAim.tilt += (near * (0.16 + close * 0.16) * Math.max(1, big) - camAim.tilt) * Math.min(1, dt * 2);
    if (!cur) {
      ui.bar.hidden = true;
      beam.visible = false;
      return;
    }
    const b = cur, P = ctx.P, B = BOSSES[b.zone];
    const gy = groundY(b.x, b.z);
    // entrata: sale da terra tra polvere e scossoni
    if (b.rise < 1) {
      b.rise = Math.min(1, b.rise + dt / 1.6);
      const e = 1 - Math.pow(1 - b.rise, 3);
      b.m.group.position.y = gy - b.m.height * 1.1 * (1 - e);
      if (Math.random() < 0.5) ctx.dust(_v.set(b.x + (Math.random() - 0.5) * b.m.radius * 2, gy + 0.3, b.z + (Math.random() - 0.5) * b.m.radius * 2), 1.2, 2);
      if (Math.random() < 0.3) ctx.clods(_v.set(b.x + (Math.random() - 0.5) * b.m.radius * 2, gy + 0.1, b.z + (Math.random() - 0.5) * b.m.radius * 2), 3, 1.5);
      ctx.kick(dt * 0.8, 0);
    } else b.m.group.position.y = gy;
    const dP = Math.hypot(P.x - b.x, P.z - b.z);
    // non si attraversa
    const rc = b.m.radius * 0.85 + 0.5;
    if (b.dead < 0 && dP < rc && dP > 1e-3) {
      P.x = b.x + ((P.x - b.x) / dP) * rc;
      P.z = b.z + ((P.z - b.z) / dP) * rc;
    }
    // si gira lentamente verso il giocatore
    if (b.dead < 0) {
      let dy = Math.atan2(P.x - b.x, P.z - b.z) - b.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      b.yaw += dy * Math.min(1, dt * 0.8);
      b.m.group.rotation.y = b.yaw;
    }
    // risucchio
    const g = ctx.gear(), on = ctx.sucking();
    const cx = P.x + Math.sin(P.h) * g.radius * 0.45, cz = P.z + Math.cos(P.h) * g.radius * 0.45;
    const edge = Math.hypot(cx - b.x, cz - b.z) - b.m.radius;
    const inRange = on && b.dead < 0 && b.rise >= 1 && edge < g.radius * 0.9 + 1;
    const strong = g.tier >= B.tier;
    b.suck += ((inRange && strong ? 1 : 0) - b.suck) * Math.min(1, dt * 5);
    b.hurt *= Math.exp(-dt * 6);
    if (inRange && !strong) {
      if (now - b.hintAt > 5) {
        b.hintAt = now;
        const need = TOOLS.find((t) => t.tier >= B.tier);
        ctx.toast(`${B.name} ride di te: serve forza ${B.tier}${need ? ` (${need.name})` : ''}.`);
        sfx.cantAfford();
        b.hurt = 0.6; // sghignazza
      }
    } else if (inRange) {
      const dmg = Math.min(g.pull, b.hpMax / 8) * dt;
      b.hp = Math.max(0, b.hp - dmg);
      const value = (B.reward * CHUNK_SHARE * G.creditMult(ctx.st())) / b.m.parts.length;
      const keep = Math.ceil((b.hp / b.hpMax) * b.m.parts.length);
      if (b.hp > 0) while (b.queue.length > Math.max(1, keep)) detach(b, b.queue.shift()!, value);
      if (!b.test) surp().bossHp[b.zone] = b.hp / b.hpMax;
      // polvere e briciole dove il risucchio morde
      if (now - b.dustAt > 0.1) {
        b.dustAt = now;
        if (chunks.length < 40) bit(b, cx, cz);
        const a = Math.atan2(cx - b.x, cz - b.z) + (Math.random() - 0.5) * 1.2;
        ctx.dust(_v.set(b.x + Math.sin(a) * b.m.radius, gy + 0.5 + Math.random() * b.m.height * 0.6, b.z + Math.cos(a) * b.m.radius), 0.5, 1);
      }
      if (now - b.roarAt > 2.5) {
        b.roarAt = now;
        sfx.strain(6, 1);
        sfx.rip('soft', 4);
      }
      if (b.hp <= 0) {
        // ultimo pezzo + scoppio: tutto vola via
        const rest = b.queue.splice(0);
        rest.forEach((i, k) => detach(b, i, value, k === rest.length - 1, k * 0.06));
        defeat(b);
        if (!rest.length) payout(b);
      }
    }
    // dopo la sconfitta: trema, poi sparisce; il premio arriva con l'ultimo pezzo
    if (b.dead >= 0) {
      b.dead += dt;
      b.hurt = Math.max(b.hurt, 0.8);
      b.m.group.scale.setScalar(Math.max(0.01, 1 - Math.max(0, b.dead - 0.4) * 1.6));
      if (b.dead > 1.2) remove(b);
    }
    b.m.anim(now, dt, { suck: Math.max(b.suck, b.dead >= 0 ? 1 : 0), hurt: b.hurt, hp: b.hp / b.hpMax, dead: Math.max(0, b.dead) });
    // faro e barra della vita
    beam.visible = b.dead < 0 && dP > 30;
    if (beam.visible) {
      beam.position.set(b.x, gy + 80 + b.m.height, b.z);
      (beam.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(now * 4) * 0.08;
    }
    showBar(b, dP, strong, inRange);
  }

  let barSig = '';
  function showBar(b: Live, d: number, strong: boolean, inRange: boolean) {
    const B = BOSSES[b.zone];
    const vis = b.dead < 0 && (d < 110 || zoneAt(ctx.P.x, ctx.P.z) === b.zone);
    ui.bar.hidden = !vis;
    if (!vis) return;
    const k = b.hp / b.hpMax;
    const sig = `${B.name}|${Math.ceil(b.hp)}|${strong}|${inRange}`;
    if (sig === barSig) return;
    barSig = sig;
    (ui.bar.querySelector('.bbt') as HTMLElement).textContent = B.name;
    (ui.bar.querySelector('.bbf') as HTMLElement).textContent = strong ? `forza ${B.tier} ✓` : `serve forza ${B.tier}`;
    ui.bar.classList.toggle('weak', !strong);
    ui.bar.classList.toggle('hit', inRange && strong);
    (ui.bar.querySelector('.bbar i') as HTMLElement).style.width = (k * 100).toFixed(1) + '%';
    (ui.bar.querySelector('.bbar b') as HTMLElement).style.width = (k * 100).toFixed(1) + '%';
    (ui.bar.querySelector('.bbk') as HTMLElement).textContent = `${fmtKg(b.hp)} / ${fmtKg(b.hpMax)} · ${b.queue.length} pezzi${!strong ? ' · troppo grosso per il tuo attrezzo' : inRange ? ' · ASPIRA!' : ''}`;
  }

  function updateChunks(dt: number) {
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i];
      c.t += dt;
      if (c.t < 0) continue;
      const m = c.mesh;
      if (c.t < c.pop) {
        // strappo: vola in fuori e in alto girando
        const k = c.t / c.pop;
        m.position.copy(c.p0).addScaledVector(c.out, k * c.pop * (1 - k * 0.5));
        _q.setFromEuler(_e.set(c.spin.x * c.t * 0.3, c.spin.y * c.t * 0.3, c.spin.z * c.t * 0.3));
        m.quaternion.copy(c.q0).multiply(_q);
        c.p1.copy(m.position);
        continue;
      }
      const k = Math.min(1, (c.t - c.pop) / c.dur);
      const e = k * k * k * 0.85 + k * 0.15;
      const to = ctx.nozzle();
      m.position.lerpVectors(c.p1, to, e);
      m.position.y += Math.sin(k * Math.PI) * (1 + c.p1.distanceTo(to) * 0.12);
      const ft = c.t;
      _q.setFromEuler(_e.set(c.spin.x * ft, c.spin.y * ft, c.spin.z * ft));
      m.quaternion.copy(c.q0).multiply(_q);
      const sq = Math.max(0.02, 1 - Math.pow(k, 2) * 0.97);
      m.scale.copy(c.s0).multiplyScalar(sq);
      if (k >= 1) {
        ctx.scene.remove(m);
        chunks.splice(i, 1);
        if (c.bit) {
          sfx.pop(2);
          continue;
        }
        ctx.credit(c.value);
        ctx.floatAt(to.x, to.z, '+' + fmtKg(c.value), c.value > 50 || c.last);
        sfx.hit(MAT[c.kind] || 'soft', Math.min(6, c.tier + 1), 0);
        sfx.pop(Math.min(6, c.tier + 1));
        ctx.dust(to, 0.6, 2);
        ctx.kick(0.08, 0.6);
        if (c.last) payout(lastDead!);
      }
    }
  }
  function remove(b: Live) {
    ctx.scene.remove(b.m.group);
    if (cur === b) cur = null;
    ui.bar.hidden = true;
    beam.visible = false;
  }

  return {
    update,
    /** Boss in campo (per non sovrapporre eventi a sorpresa a un combattimento). */
    fighting: () => !!cur && cur.suck > 0.2,
    near: (x: number, z: number, r: number) => !!cur && Math.hypot(cur.x - x, cur.z - z) < r,
    spawn: (z: number) => {
      if (cur) remove(cur);
      spawn(z, true);
    },
    get cur() {
      return cur;
    },
  };
}
