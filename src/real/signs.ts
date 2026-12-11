// Cartelli delle vie di un luogo vero: i nomi veri di OpenStreetMap (strade del pacchetto, src/real/place.ts).
// Dove c'è un palazzo sull'angolo la targa sta sul muro, come in Italia; altrimenti su un palo al bordo della strada.
// Targhe e pali sono una mesh sola; le scritte sono un gruppo di piani riusati, solo sui cartelli vicini a Bidino.
import * as THREE from 'three';
import type { PlaceStreet } from './place';

type Sign = { name: string; x: number; z: number; y: number; yaw: number; w: number; wall: boolean };
// mezza larghezza della carreggiata per classe (come nel baker), più il marciapiede
const HW: Record<string, number> = { trunk: 7, primary: 6, secondary: 5, tertiary: 4.5, minor: 3.6, service: 2.6, track: 1.8, path: 1.4, busway: 3.6, raceway: 5, pier: 2.5 };
const PLATE_H = 0.62, POOL = 40, NEAR = 70;

export type SignEnv = {
  groundY: (x: number, z: number) => number;
  /** Muro più vicino entro r: [px, pz, dirx, dirz] o null. */
  wallNear: (x: number, z: number, r: number) => [number, number, number, number] | null;
  open: (x: number, z: number) => boolean;
  keepOut: (x: number, z: number) => boolean;
};

const plateW = (name: string) => Math.min(3.8, Math.max(1.3, 0.55 + name.length * 0.15));

/** Dove vanno i cartelli: ai due capi di ogni via (gli incroci) e ogni ~120 m lungo quelle lunghe. */
export function layoutSigns(streets: PlaceStreet[], env: SignEnv): Sign[] {
  const out: Sign[] = [];
  const G = 24, grid = new Map<number, number[]>();
  const key = (x: number, z: number) => (Math.floor(x / G) + 1000) * 4000 + Math.floor(z / G) + 1000;
  const clash = (x: number, z: number, name: string) => {
    for (let u = -2; u <= 2; u++)
      for (let v = -2; v <= 2; v++)
        for (const i of grid.get(key(x + u * G, z + v * G)) ?? []) {
          const s = out[i], d = Math.hypot(s.x - x, s.z - z);
          if (d < 6 || (s.name === name && d < 45)) return true;
        }
    return false;
  };
  for (const st of streets) {
    const p = st.p.map((v) => v / 10), n = p.length / 2;
    const cum = [0];
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
    const L = cum[n - 1];
    if (L < 12) continue;
    const at: number[] = [Math.min(6, L / 2), Math.max(L - 6, L / 2)];
    for (let t = 120; t < L - 60; t += 120) at.push(t);
    const hw = (HW[st.c] ?? 3) + 0.5;
    for (const t of at) {
      let k = 1;
      while (k < n - 1 && cum[k] < t) k++;
      const ax = p[k * 2 - 2], az = p[k * 2 - 1], bx = p[k * 2], bz = p[k * 2 + 1], sl = cum[k] - cum[k - 1] || 1;
      const f = (t - cum[k - 1]) / sl, dx = (bx - ax) / sl, dz = (bz - az) / sl;
      const px = ax + (bx - ax) * f, pz = az + (bz - az) * f;
      if (Math.hypot(px, pz) > 700) continue;
      let placed: Sign | null = null;
      // prima il muro di un palazzo (lato destro, poi sinistro)
      for (const side of [1, -1]) {
        const nx = -dz * side, nz = dx * side;
        const w = env.wallNear(px + nx * (hw + 1.5), pz + nz * (hw + 1.5), 3.5);
        if (!w) continue;
        const [wx, wz, ux, uz] = w;
        if ((wx - px) * nx + (wz - pz) * nz < hw * 0.6) continue; // il muro dev'essere di lato, non davanti
        if (Math.abs(ux * dx + uz * dz) < 0.7) continue; // muro parallelo alla via
        // la faccia guarda la strada
        let fx = -uz, fz = ux;
        if ((px - wx) * fx + (pz - wz) * fz < 0) (fx = -fx), (fz = -fz);
        const x = wx + fx * 0.07, z = wz + fz * 0.07;
        placed = { name: st.n, x, z, y: env.groundY(x, z) + 3.4, yaw: Math.atan2(fx, fz), w: plateW(st.n), wall: true };
        break;
      }
      if (!placed)
        for (const side of [1, -1]) {
          const nx = -dz * side, nz = dx * side, x = px + nx * hw, z = pz + nz * hw;
          if (!env.open(x, z) || !env.open(x + nx * 0.6, z + nz * 0.6)) continue;
          placed = { name: st.n, x, z, y: env.groundY(x, z), yaw: Math.atan2(nx, nz), w: plateW(st.n), wall: false };
          break;
        }
      if (!placed || env.keepOut(placed.x, placed.z) || clash(placed.x, placed.z, st.n)) continue;
      const kk = key(placed.x, placed.z);
      (grid.get(kk) ?? grid.set(kk, []).get(kk)!).push(out.length);
      out.push(placed);
      if (out.length >= 1800) return out;
    }
  }
  return out;
}

function plateTexture(name: string, w: number) {
  const c = document.createElement('canvas');
  c.height = 96;
  c.width = Math.round((96 * w) / PLATE_H / 4) * 4;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f3f0e6';
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#1c1c1c';
  g.lineWidth = 5;
  g.strokeRect(9, 9, c.width - 18, c.height - 18);
  g.fillStyle = '#161616';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let fs = 50;
  g.font = `600 ${fs}px Georgia, 'Times New Roman', serif`;
  const max = c.width - 44;
  const tw = g.measureText(name).width;
  if (tw > max) {
    fs = Math.floor((fs * max) / tw);
    g.font = `600 ${fs}px Georgia, 'Times New Roman', serif`;
  }
  g.fillText(name, c.width / 2, c.height / 2 + 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createSigns(signs: Sign[]) {
  const root = new THREE.Group();
  root.name = 'cartelli';
  // pali e targhe bianche: una mesh sola
  const geos: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const pole = new THREE.CylinderGeometry(0.05, 0.05, 1, 6).toNonIndexed();
  for (const s of signs) {
    q.setFromAxisAngle(up, s.yaw);
    const plateY = s.wall ? s.y : s.y + 2.75;
    const plate = new THREE.BoxGeometry(s.w + 0.08, PLATE_H + 0.08, 0.05).toNonIndexed();
    plate.applyMatrix4(m.compose(new THREE.Vector3(s.x, plateY, s.z), q, new THREE.Vector3(1, 1, 1)));
    geos.push(plate);
    if (!s.wall) {
      const g = pole.clone();
      g.applyMatrix4(m.compose(new THREE.Vector3(s.x, s.y + 1.6, s.z), q, new THREE.Vector3(1, 3.2, 1)));
      geos.push(g);
    }
  }
  if (geos.length) {
    let n = 0;
    for (const g of geos) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    let o = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array as Float32Array, o * 3);
      nor.set(g.attributes.normal.array as Float32Array, o * 3);
      o += g.attributes.position.count;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x8c8f93, roughness: 0.55, metalness: 0.3 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  // scritte: piani riusati sui cartelli più vicini (fronte e retro per quelli sul palo)
  const cache = new Map<string, THREE.CanvasTexture>();
  const tex = (s: Sign) => {
    let t = cache.get(s.name);
    if (t) {
      cache.delete(s.name);
      cache.set(s.name, t);
      return t;
    }
    t = plateTexture(s.name, s.w);
    cache.set(s.name, t);
    if (cache.size > 120) {
      const [k, old] = cache.entries().next().value as [string, THREE.CanvasTexture];
      cache.delete(k);
      old.dispose();
    }
    return t;
  };
  const plane = new THREE.PlaneGeometry(1, 1);
  const pool = Array.from({ length: POOL }, () => {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
    const g = new THREE.Group();
    const front = new THREE.Mesh(plane, mat), back = new THREE.Mesh(plane, mat);
    front.position.z = 0.027;
    back.position.z = -0.027;
    back.rotation.y = Math.PI;
    g.add(front, back);
    g.visible = false;
    root.add(g);
    return { g, back, mat, sign: null as Sign | null };
  });
  const G = 32, grid = new Map<number, number[]>();
  const key = (u: number, v: number) => (u + 1000) * 4000 + v + 1000;
  signs.forEach((s, i) => {
    const k = key(Math.floor(s.x / G), Math.floor(s.z / G));
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
  });
  let t = 0;
  return {
    root,
    count: signs.length,
    list: signs,
    update(px: number, pz: number, dt: number) {
      t -= dt;
      if (t > 0) return;
      t = 0.25;
      const u0 = Math.floor(px / G), v0 = Math.floor(pz / G), R = Math.ceil(NEAR / G);
      const near: { s: Sign; d: number }[] = [];
      for (let u = u0 - R; u <= u0 + R; u++)
        for (let v = v0 - R; v <= v0 + R; v++)
          for (const i of grid.get(key(u, v)) ?? []) {
            const s = signs[i], d = Math.hypot(s.x - px, s.z - pz);
            if (d < NEAR) near.push({ s, d });
          }
      near.sort((a, b) => a.d - b.d);
      const want = new Set(near.slice(0, POOL).map((n) => n.s));
      for (const p of pool) if (p.sign && !want.has(p.sign)) (p.sign = null), (p.g.visible = false);
      for (const s of want) {
        if (pool.some((p) => p.sign === s)) continue;
        const p = pool.find((p) => !p.sign);
        if (!p) break;
        p.sign = s;
        p.mat.map = tex(s);
        p.mat.needsUpdate = true;
        p.g.position.set(s.x, s.wall ? s.y : s.y + 2.75, s.z);
        p.g.rotation.y = s.yaw;
        p.g.scale.set(s.w, PLATE_H, 1);
        p.back.visible = !s.wall;
        p.g.visible = true;
      }
    },
  };
}
