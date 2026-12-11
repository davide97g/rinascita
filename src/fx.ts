// Effetti 3D: coriandoli, vortice del risucchio, balle che volano nei cassoni, farfalle e uccelli dove il mondo
// è rinato, il rifiuto d'oro. Tutto instanced o a pool: niente allocazioni per frame.
import * as THREE from 'three';
import { baleMaterials } from './tower';
import { groundY } from './terrain';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const PALETTE = [0xff5a4a, 0xffcc33, 0x48c25a, 0x3aa0ff, 0xff7ad9, 0xffffff, 0x9a7aff];

export function createFx(scene: THREE.Scene) {
  // ---------- coriandoli ----------
  const CN = 600;
  const conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), CN);
  conf.frustumCulled = false;
  const cs = Array.from({ length: CN }, () => ({ t: 9, life: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), s: 1 }));
  const col = new THREE.Color();
  for (let i = 0; i < CN; i++) conf.setColorAt(i, col.setHex(PALETTE[i % PALETTE.length]));
  scene.add(conf);
  let ci = 0;
  function confetti(at: THREE.Vector3, n = 120, power = 1) {
    for (let i = 0; i < n; i++) {
      const o = cs[ci++ % CN];
      o.t = 0;
      o.life = 1.6 + Math.random() * 1.4;
      o.p.copy(at);
      const a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 5) * power;
      o.v.set(Math.cos(a) * sp, (5 + Math.random() * 6) * power, Math.sin(a) * sp);
      o.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      o.w.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
      o.s = (0.8 + Math.random() * 0.8) * Math.max(1, power * 0.8);
    }
  }

  // ---------- vortice del risucchio: strisce che spiraleggiano verso il bocchettone ----------
  const SN = 160;
  const swirl = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }), SN);
  swirl.frustumCulled = false;
  const ss = Array.from({ length: SN }, () => ({ t: 9, life: 1, a: 0, r: 1, h: 0, sp: 1 }));
  scene.add(swirl);
  let si = 0;
  const swirlCenter = new THREE.Vector3(), swirlNozzle = new THREE.Vector3();
  let swirlRadius = 2, swirlOn = false, swirlRate = 0, swirlColor = new THREE.Color(0xffffff);
  function setSwirl(on: boolean, center: THREE.Vector3, nozzle: THREE.Vector3, radius: number, frenzy: boolean) {
    swirlOn = on;
    swirlCenter.copy(center);
    swirlNozzle.copy(nozzle);
    swirlRadius = radius;
    swirlColor.setHex(frenzy ? 0xffd040 : 0xffffff);
  }

  // ---------- balle compattate (scarico) ----------
  const BN = 40;
  // le stesse balle delle pile alle isole (src/tower.ts): quella che vola è quella che atterra
  const baleMats = baleMaterials();
  const baleGeo = new THREE.BoxGeometry(1.15, 0.85, 1.15);
  const bales = Array.from({ length: BN }, (_, i) => {
    const m = new THREE.Mesh(baleGeo, baleMats[i % 4]);
    m.castShadow = true;
    m.visible = false;
    scene.add(m);
    return { m, t: 9, dur: 0.6, from: new THREE.Vector3(), to: new THREE.Vector3() };
  });
  let bi = 0;
  function bale(from: THREE.Vector3, to: THREE.Vector3, size: number) {
    const b = bales[bi++ % BN];
    b.t = 0;
    b.dur = 0.5 + Math.random() * 0.3;
    b.from.copy(from);
    b.to.copy(to);
    b.m.scale.setScalar(size);
    b.m.visible = true;
  }

  // ---------- farfalle e uccelli ----------
  const wingGeo = new THREE.PlaneGeometry(0.18, 0.14);
  wingGeo.translate(0.09, 0, 0);
  const flies = Array.from({ length: 26 }, (_, i) => {
    const mat = new THREE.MeshStandardMaterial({ color: PALETTE[i % 5], side: THREE.DoubleSide, roughness: 0.6 });
    const g = new THREE.Group();
    const l = new THREE.Mesh(wingGeo, mat), r = new THREE.Mesh(wingGeo, mat);
    r.scale.x = -1;
    g.add(l, r);
    g.visible = false;
    scene.add(g);
    return { g, l, r, home: new THREE.Vector3(), ph: Math.random() * 10, alive: false };
  });
  const birdGeo = new THREE.PlaneGeometry(0.7, 0.22);
  birdGeo.translate(0.35, 0, 0);
  const birdMat = new THREE.MeshStandardMaterial({ color: 0x3a3a48, side: THREE.DoubleSide });
  const birds = Array.from({ length: 9 }, (_, i) => {
    const g = new THREE.Group();
    const l = new THREE.Mesh(birdGeo, birdMat), r = new THREE.Mesh(birdGeo, birdMat);
    r.scale.x = -1;
    g.add(l, r);
    g.visible = false;
    scene.add(g);
    return { g, l, r, c: new THREE.Vector3(), rad: 20 + i * 3, ph: i * 0.7, alive: false };
  });
  /** Ripopola farfalle/uccelli attorno a (x,z) dove `clean(x,z)` è vero. */
  function life(x: number, z: number, clean: (x: number, z: number) => boolean) {
    for (const f of flies) {
      const d = Math.hypot(f.home.x - x, f.home.z - z);
      if (f.alive && d < 60 && clean(f.home.x, f.home.z)) continue;
      f.alive = false;
      for (let k = 0; k < 4; k++) {
        const a = Math.random() * 6.28, r = 6 + Math.random() * 40;
        const hx = x + Math.cos(a) * r, hz = z + Math.sin(a) * r;
        if (clean(hx, hz)) {
          f.home.set(hx, groundY(hx, hz) + 0.8, hz);
          f.alive = true;
          break;
        }
      }
      f.g.visible = f.alive;
    }
    for (const b of birds) {
      const ok = clean(x + Math.sin(b.ph) * 30, z + Math.cos(b.ph) * 30);
      if (!b.alive && ok) b.c.set(x + (Math.random() - 0.5) * 80, 0, z + (Math.random() - 0.5) * 80);
      b.alive = ok;
      b.g.visible = ok;
    }
  }

  // ---------- rifiuto d'oro ----------
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 1, roughness: 0.25, emissive: 0xffa000, emissiveIntensity: 0.55 });
  const goldBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.2, 120, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd040, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  goldBeam.visible = false;
  scene.add(goldBeam);
  const sparkle = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.08), new THREE.MeshBasicMaterial({ color: 0xfff2b0, toneMapped: false }), 40);
  sparkle.frustumCulled = false;
  scene.add(sparkle);

  let t = 0;
  function update(dt: number) {
    t += dt;
    // coriandoli
    for (let i = 0; i < CN; i++) {
      const o = cs[i];
      if (o.t > o.life) {
        conf.setMatrixAt(i, _m.makeScale(0, 0, 0));
        continue;
      }
      o.t += dt;
      o.v.y -= 9 * dt;
      o.v.multiplyScalar(1 - dt * 1.6);
      if (o.v.y < -2.5) o.v.y = -2.5; // planano
      o.p.addScaledVector(o.v, dt);
      o.r.addScaledVector(o.w, dt);
      const k = Math.min(1, (o.life - o.t) * 3);
      _q.setFromEuler(_e.set(o.r.x, o.r.y, o.r.z));
      conf.setMatrixAt(i, _m.compose(o.p, _q, _s.setScalar(o.s * k)));
    }
    conf.instanceMatrix.needsUpdate = true;
    // vortice
    if (swirlOn) {
      swirlRate += dt * 55;
      while (swirlRate > 1) {
        swirlRate--;
        const o = ss[si++ % SN];
        o.t = 0;
        o.life = 0.5 + Math.random() * 0.3;
        o.a = Math.random() * Math.PI * 2;
        o.r = swirlRadius * (0.5 + Math.random() * 0.6);
        o.h = 0.4 + Math.random() * 1.2;
        o.sp = 3 + Math.random() * 3;
      }
    }
    (swirl.material as THREE.MeshBasicMaterial).color.copy(swirlColor);
    for (let i = 0; i < SN; i++) {
      const o = ss[i];
      if (o.t > o.life) {
        swirl.setMatrixAt(i, _m.makeScale(0, 0, 0));
        continue;
      }
      o.t += dt;
      const k = o.t / o.life, e = k * k;
      const a = o.a + k * o.sp, r = o.r * (1 - e);
      _v.set(swirlCenter.x + Math.cos(a) * r, swirlCenter.y + o.h * (1 - k) + 0.2, swirlCenter.z + Math.sin(a) * r);
      _v.lerp(swirlNozzle, e);
      const sc = (1 - k) * 0.9 + 0.25;
      swirl.setMatrixAt(i, _m.compose(_v, _q.identity(), _s.setScalar(sc)));
    }
    swirl.instanceMatrix.needsUpdate = true;
    // balle
    for (const b of bales) {
      if (b.t > b.dur) {
        b.m.visible = false;
        continue;
      }
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      b.m.position.lerpVectors(b.from, b.to, k);
      b.m.position.y += Math.sin(k * Math.PI) * 2.5;
      b.m.rotation.set(k * 7, k * 5, 0);
    }
    // farfalle
    for (const f of flies) {
      if (!f.alive) continue;
      const p = f.ph + t;
      f.g.position.set(f.home.x + Math.sin(p * 0.7) * 2.5, f.home.y + Math.sin(p * 1.9) * 0.4 + 0.3, f.home.z + Math.cos(p * 0.5) * 2.5);
      f.g.rotation.y = p * 0.7 + Math.PI / 2;
      const flap = Math.sin(p * 22) * 1.1;
      f.l.rotation.z = flap;
      f.r.rotation.z = -flap;
    }
    for (const b of birds) {
      if (!b.alive) continue;
      const a = t * 0.25 + b.ph;
      const x = b.c.x + Math.cos(a) * b.rad, z = b.c.z + Math.sin(a) * b.rad;
      b.g.position.set(x, Math.max(groundY(x, z), 0) + 14 + Math.sin(a * 3) * 2, z);
      b.g.rotation.y = -a;
      const flap = Math.sin(t * 9 + b.ph) * 0.6;
      b.l.rotation.z = flap;
      b.r.rotation.z = -flap;
    }
  }

  /** Disegna il rifiuto d'oro (o lo nasconde) e le sue scintille. */
  function gold(at: THREE.Vector3 | null, k = 1) {
    goldBeam.visible = !!at;
    if (!at) {
      sparkle.count = 0;
      return;
    }
    sparkle.count = 40;
    goldBeam.position.set(at.x, at.y + 60, at.z);
    (goldBeam.material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.15 * Math.sin(t * 5);
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4 + t * (1 + (i % 3) * 0.4), r = 0.6 + (i % 5) * 0.25;
      _v.set(at.x + Math.cos(a) * r, at.y + 0.3 + ((i * 0.37 + t * 0.8) % 2.2), at.z + Math.sin(a) * r);
      const sc = (0.5 + 0.5 * Math.sin(t * 8 + i)) * k;
      sparkle.setMatrixAt(i, _m.compose(_v, _q.setFromEuler(_e.set(t * 3 + i, t * 2, 0)), _s.setScalar(sc)));
    }
    sparkle.instanceMatrix.needsUpdate = true;
  }

  return { confetti, setSwirl, bale, life, update, gold, goldMat };
}
