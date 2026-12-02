// Scie del personaggio (stile, src/cosmetics.ts): scintille, bolle di sapone, foglie, arcobaleno.
// Particelle in una InstancedMesh a pool (nessuna allocazione per frame); l'arcobaleno è un nastro che segue il
// percorso. Escono solo quando ci si muove, più fitte più si corre.
import * as THREE from 'three';

type P = { t: number; life: number; p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; w: THREE.Vector3; s: number; floor: number };
const N = 140;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

function leafGeo() {
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.07);
  sh.quadraticCurveTo(0.055, -0.01, 0, 0.07);
  sh.quadraticCurveTo(-0.055, -0.01, 0, -0.07);
  const g = new THREE.ShapeGeometry(sh, 4);
  g.rotateX(-Math.PI / 2);
  return g;
}

export function createTrail(scene: THREE.Scene) {
  let id = '';
  let inst: THREE.InstancedMesh | null = null;
  const ps: P[] = Array.from({ length: N }, () => ({ t: 9, life: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), s: 1, floor: 0 }));
  let pi = 0, acc = 0;
  // ---------- arcobaleno: nastro di M campioni × 7 vertici in larghezza ----------
  const M = 44, W = 7;
  const BANDS = [0xff4a4a, 0xff9a2a, 0xffe03a, 0x4ad05a, 0x3a9aff, 0x8a5aff, 0xff4a4a].map((c) => new THREE.Color(c));
  let ribbon: THREE.Mesh | null = null;
  const smp = Array.from({ length: M }, () => ({ p: new THREE.Vector3(), side: new THREE.Vector3(1, 0, 0), t: -99 }));
  let head = 0;
  const last = new THREE.Vector3(1e9, 0, 0);

  function clear() {
    if (inst) {
      scene.remove(inst);
      inst.geometry.dispose();
      (inst.material as THREE.Material).dispose();
      inst = null;
    }
    if (ribbon) {
      scene.remove(ribbon);
      ribbon.geometry.dispose();
      (ribbon.material as THREE.Material).dispose();
      ribbon = null;
    }
    for (const p of ps) p.t = 9;
  }
  function set(next: string) {
    if (next === id) return;
    id = next;
    clear();
    if (!id) return;
    if (id === 'arcobaleno') {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(M * W * 3), 3));
      const col = new Float32Array(M * W * 4);
      g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      const idx: number[] = [];
      for (let i = 0; i < M - 1; i++)
        for (let j = 0; j < W - 1; j++) {
          const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      g.setIndex(idx);
      ribbon = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      ribbon.frustumCulled = false;
      ribbon.renderOrder = 2;
      scene.add(ribbon);
      for (const s of smp) s.t = -99;
      last.set(1e9, 0, 0);
      return;
    }
    let geo: THREE.BufferGeometry, mat: THREE.Material;
    if (id === 'bolle') {
      geo = new THREE.SphereGeometry(0.09, 12, 8);
      mat = new THREE.MeshStandardMaterial({ color: 0xd8f2ff, transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.2, emissive: 0x6a9ad0, emissiveIntensity: 0.35, depthWrite: false });
    } else if (id === 'foglie') {
      geo = leafGeo();
      mat = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide });
    } else {
      geo = new THREE.OctahedronGeometry(0.1, 0);
      geo.scale(1, 1.5, 1); // stellina allungata
      mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    }
    inst = new THREE.InstancedMesh(geo, mat, N);
    inst.frustumCulled = false;
    const c = new THREE.Color();
    const pal = id === 'foglie' ? [0x5ab83a, 0x7cd04a, 0x3a9a2a, 0x9ad85a, 0xffa0c8] : id === 'bolle' ? [0xffffff, 0xe0f4ff, 0xffe8fa] : [0xffd23a, 0xffffff, 0xff8ad8, 0x6ae0ff, 0xffb02a];
    for (let i = 0; i < N; i++) inst.setColorAt(i, c.setHex(pal[i % pal.length]).multiplyScalar(id === 'scintille' ? 2.2 : 1));
    inst.count = N;
    for (let i = 0; i < N; i++) inst.setMatrixAt(i, _m.makeScale(0, 0, 0));
    scene.add(inst);
  }

  function emit(pos: THREE.Vector3, heading: number) {
    const o = ps[pi++ % N];
    o.t = 0;
    o.floor = pos.y;
    const bx = -Math.sin(heading), bz = -Math.cos(heading); // dietro
    const sx = Math.cos(heading), sz = -Math.sin(heading); // di lato
    const side = (Math.random() - 0.5) * 0.5;
    o.p.set(pos.x + bx * 0.35 + sx * side, pos.y, pos.z + bz * 0.35 + sz * side);
    o.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    o.w.set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    if (id === 'bolle') {
      o.p.y += 0.3 + Math.random() * 0.5;
      o.v.set((Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3);
      o.life = 1.4 + Math.random() * 1.2;
      o.s = 0.6 + Math.random() * 0.9;
    } else if (id === 'foglie') {
      o.p.y += 0.4 + Math.random() * 0.4;
      o.v.set((Math.random() - 0.5) * 0.8, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8);
      o.life = 2.2 + Math.random() * 1.2;
      o.s = 1.3 + Math.random() * 0.8;
    } else {
      o.p.y += 0.15 + Math.random() * 0.6;
      o.v.set((Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.5, (Math.random() - 0.5) * 0.4);
      o.life = 0.8 + Math.random() * 0.7;
      o.s = 0.9 + Math.random() * 1.1;
    }
  }

  function updateRibbon(now: number, pos: THREE.Vector3, heading: number, speed: number) {
    const g = ribbon!.geometry;
    // nuovo campione ogni 12 cm
    if (speed > 0.3 && last.distanceToSquared(pos) > 0.12 * 0.12) {
      const s = smp[head++ % M];
      const bx = -Math.sin(heading), bz = -Math.cos(heading);
      s.p.set(pos.x + bx * 0.3, pos.y + 0.12, pos.z + bz * 0.3);
      s.side.set(Math.cos(heading), 0, -Math.sin(heading));
      s.t = now;
      last.copy(pos);
    }
    const P = g.attributes.position as THREE.BufferAttribute, C = g.attributes.color as THREE.BufferAttribute;
    const LIFE = 1.3, WIDTH = 0.42;
    for (let i = 0; i < M; i++) {
      // dal più vecchio al più nuovo, così il nastro è continuo
      const s = smp[(head + i) % M];
      const age = now - s.t, a = Math.max(0, 1 - age / LIFE);
      const w = WIDTH * (0.35 + 0.65 * a), lift = Math.sin(now * 3 + i * 0.4) * 0.03;
      for (let j = 0; j < W; j++) {
        const u = j / (W - 1) - 0.5, k = i * W + j;
        P.setXYZ(k, s.p.x + s.side.x * u * w, s.p.y + lift + (1 - a) * 0.15, s.p.z + s.side.z * u * w);
        const c = BANDS[j];
        C.setXYZW(k, c.r, c.g, c.b, Math.min(1, a * 1.4) * a * (1 - Math.abs(u) * 0.5));
      }
    }
    P.needsUpdate = true;
    C.needsUpdate = true;
  }

  /** pos = piedi del personaggio (mondo), heading = direzione (0 = +Z), speed in m/s. */
  function update(dt: number, now: number, pos: THREE.Vector3, heading: number, speed: number) {
    if (!id) return;
    if (ribbon) return updateRibbon(now, pos, heading, speed);
    if (!inst) return;
    const moving = speed > 0.6;
    acc += dt * (moving ? Math.min(40, 6 + speed * 3.5) * (id === 'bolle' ? 0.6 : 1) : 0);
    while (acc >= 1) {
      acc--;
      emit(pos, heading);
    }
    for (let i = 0; i < N; i++) {
      const o = ps[i];
      if (o.t >= o.life) {
        inst.setMatrixAt(i, _m.makeScale(0, 0, 0));
        continue;
      }
      o.t += dt;
      const k = o.t / o.life;
      let sc = o.s;
      if (id === 'bolle') {
        o.v.x += Math.sin(now * 3 + i) * dt * 0.4;
        o.p.addScaledVector(o.v, dt);
        sc *= Math.min(1, o.t * 6) * (k > 0.92 ? 1 + (k - 0.92) * 8 : 1); // si gonfia e scoppia
        if (k > 0.97) sc = 0;
      } else if (id === 'foglie') {
        o.v.y -= dt * 2.2;
        o.v.y = Math.max(o.v.y, -0.5); // planano
        o.v.x += Math.sin(now * 2.5 + i) * dt * 1.2;
        o.v.z += Math.cos(now * 2.1 + i * 1.7) * dt * 1.2;
        o.p.addScaledVector(o.v, dt);
        if (o.p.y < o.floor + 0.02) {
          o.p.y = o.floor + 0.02;
          o.v.set(0, 0, 0);
          o.w.multiplyScalar(0.9);
        }
        o.r.addScaledVector(o.w, dt);
        sc *= Math.min(1, o.t * 5) * Math.min(1, (1 - k) * 4);
      } else {
        o.v.multiplyScalar(1 - dt * 1.5);
        o.p.addScaledVector(o.v, dt);
        o.r.addScaledVector(o.w, dt);
        sc *= (1 - k) * (0.7 + 0.5 * Math.sin(o.t * 22 + i)); // luccica
      }
      _q.setFromEuler(_e.set(o.r.x, o.r.y, o.r.z));
      inst.setMatrixAt(i, _m.compose(o.p, _q, _s.setScalar(Math.max(0, sc))));
    }
    inst.instanceMatrix.needsUpdate = true;
  }
  return { set, update, get id() { return id; } };
}
