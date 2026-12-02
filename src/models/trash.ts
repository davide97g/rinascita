// Rifiuti instanziati: una BufferGeometry fusa per tipo (colori per vertice + uv nell'atlante delle etichette),
// già nella posa in cui il rifiuto giace a terra. Il gioco aggiunge solo l'imbardata casuale.
// Origine: centro della base, appoggiata a y = 0. Unità: metri.
import * as THREE from 'three';
import { PI, part, bake, rbox, box, cyl, sphere, torus, lathe, xf, type Xf } from './kit';
import { atlas, uvOf } from './brands';
import { TRASH } from '../data';

type G = THREE.BufferGeometry;
type Parts = G[];
const V3 = THREE.Vector3;

// ---------------------------------------------------------------- utilità
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash3(x: number, y: number, z: number, s: number) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) + Math.imul(s, 144665)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const sm = (t: number) => t * t * (3 - 2 * t);
/** Value noise 3D in [0,1]. */
function noise3(x: number, y: number, z: number, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = sm(x - xi), fy = sm(y - yi), fz = sm(z - zi);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const h = (i: number, j: number, k: number) => hash3(xi + i, yi + j, zi + k, s);
  return L(
    L(L(h(0, 0, 0), h(1, 0, 0), fx), L(h(0, 1, 0), h(1, 1, 0), fx), fy),
    L(L(h(0, 0, 1), h(1, 0, 1), fx), L(h(0, 1, 1), h(1, 1, 1), fx), fy),
    fz,
  );
}
const smoothstep = (a: number, b: number, x: number) => sm(Math.min(1, Math.max(0, (x - a) / (b - a))));

/** Normali morbide ma con spigoli: media tra vertici coincidenti solo sotto l'angolo deg. Ritorna non indicizzata. */
function crease(geo: G, deg = 40): G {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('normal');
  g.computeVertexNormals(); // non indicizzata: normali di faccia
  const pos = g.attributes.position, nor = g.attributes.normal as THREE.BufferAttribute;
  const n = pos.count;
  const groups = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`;
    let a = groups.get(k);
    if (!a) groups.set(k, (a = []));
    a.push(i);
  }
  const src = Float32Array.from(nor.array as Float32Array);
  const out = nor.array as Float32Array;
  const cos = Math.cos((deg * PI) / 180);
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    for (const i of ids) {
      let x = 0, y = 0, z = 0;
      for (const j of ids) {
        const d = src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2];
        if (d >= cos) (x += src[j * 3]), (y += src[j * 3 + 1]), (z += src[j * 3 + 2]);
      }
      const l = Math.hypot(x, y, z) || 1;
      out[i * 3] = x / l;
      out[i * 3 + 1] = y / l;
      out[i * 3 + 2] = z / l;
    }
  }
  nor.needsUpdate = true;
  return g;
}
/** Copia deformata (posizioni) con normali ricalcolate. */
function warp(geo: G, f: (p: THREE.Vector3) => void, deg = 40): G {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = g.attributes.position, v = new V3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    f(v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  return crease(g, deg);
}
/** Deforma parti già colorate (in posto). */
function warpParts(parts: Parts, f: (p: THREE.Vector3) => void, deg = 40): Parts {
  for (const g of parts) {
    const pos = g.attributes.position, v = new V3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      f(v);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    crease(g, deg);
  }
  return parts;
}
/** Applica una trasformazione a un gruppo di parti (in posto). */
function T(parts: Parts, t: Xf): Parts {
  const o = xf(new THREE.Object3D(), t);
  o.updateMatrix();
  for (const g of parts) g.applyMatrix4(o.matrix);
  return parts;
}
/** Colore per vertice in funzione della posizione (sovrascrive). */
function paint(g: G, f: (p: THREE.Vector3) => number): G {
  const pos = g.attributes.position, col = g.attributes.color as THREE.BufferAttribute, v = new V3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.setHex(f(v));
    col.setXYZ(i, c.r, c.g, c.b);
  }
  return g;
}
/** Etichetta piana (PlaneGeometry: u verso +x, v verso +y, faccia +z). */
const decal = (key: string, w: number, h: number, t: Xf, color = 0xffffff, sx = 1, sy = 1) =>
  part(new THREE.PlaneGeometry(w, h, sx, sy), color, t, uvOf(key));
/** Macchia irregolare piatta (ruggine, unto, muffa), faccia +z. */
function spot(r: number, seed: number, color: number, t: Xf): G {
  const R = rng(seed);
  const g = new THREE.CircleGeometry(r, 11);
  const pos = g.attributes.position;
  for (let i = 1; i < pos.count; i++) {
    const k = 0.6 + R() * 0.6;
    pos.setXY(i, pos.getX(i) * k, pos.getY(i) * (0.6 + R() * 0.6));
  }
  return part(g, color, t);
}
/** Ruggine a due toni (alone scuro + centro arancio), faccia +z. */
function rust(r: number, seed: number, t: Xf): Parts {
  const inner = { ...t, p: t.p } as Xf;
  const a = spot(r, seed, 0x8a5a3c, t);
  const b = spot(r * 0.55, seed + 1, 0xa8653a, inner);
  // spinge il centro un filo più fuori lungo la normale della macchia
  const n = new V3(0, 0, 1).applyEuler(new THREE.Euler(...(t.r ?? [0, 0, 0])));
  b.translate(n.x * 0.0008, n.y * 0.0008, n.z * 0.0008);
  return [a, b];
}
/** Gonfia una scatola (cuscini, sacchi): le facce si bombano verso fuori. */
function puff(geo: G, w: number, h: number, d: number, k: number, deg = 60): G {
  return warp(
    geo,
    (p) => {
      const nx = (2 * p.x) / w, ny = (2 * p.y) / h, nz = (2 * p.z) / d;
      const fx = Math.max(0, 1 - ny * ny) * Math.max(0, 1 - nz * nz);
      const fy = Math.max(0, 1 - nx * nx) * Math.max(0, 1 - nz * nz);
      const fz = Math.max(0, 1 - nx * nx) * Math.max(0, 1 - ny * ny);
      p.x += Math.sign(p.x) * k * fx * w;
      p.y += Math.sign(p.y) * k * fy * h;
      p.z += Math.sign(p.z) * k * fz * d;
    },
    deg,
  );
}
/** Sporco e occlusione finta per vertice: scurisce vicino a terra e a chiazze di rumore. */
function weather(g: G, seed: number, o: { dirt?: number; ao?: number; freq?: number; tint?: number } = {}) {
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const h = Math.max(0.01, bb.max.y - bb.min.y);
  const size = Math.max(bb.max.x - bb.min.x, h, bb.max.z - bb.min.z);
  const freq = (o.freq ?? 3) / size;
  const dirt = o.dirt ?? 0.3, ao = o.ao ?? 0.3;
  const tint = new THREE.Color(o.tint ?? 0x5a4630);
  const pos = g.attributes.position, col = g.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = noise3(x * freq, y * freq, z * freq, seed) * 0.7 + noise3(x * freq * 3.1, y * freq * 3.1, z * freq * 3.1, seed + 7) * 0.3;
    const d = dirt * smoothstep(0.42, 0.8, n);
    const a = 1 - ao * (1 - smoothstep(0, Math.min(h * 0.5, 0.6), y - bb.min.y));
    col.setXYZ(
      i,
      (col.getX(i) * (1 - d) + tint.r * d) * a,
      (col.getY(i) * (1 - d) + tint.g * d) * a,
      (col.getZ(i) * (1 - d) + tint.b * d) * a,
    );
  }
}
/** Fonde, appoggia a terra (min y = 0) e centra in xz. */
function finish(parts: Parts, seed: number, w: Parameters<typeof weather>[2] = {}): G {
  const g = bake(parts);
  const bb = g.boundingBox!;
  g.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  weather(g, seed, w);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
/** Profilo di rotazione da una funzione r(y) campionata nei punti ys. */
const prof = (ys: number[], r: (y: number) => number): [number, number][] => ys.map((y) => [r(y), y]);
const range = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
const L = (pts: [number, number][], seg: number) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(x, 1e-4), y)), seg);

// ---------------------------------------------------------------- colori ricorrenti
const ALU = 0xc9ced5, ALU_D = 0x9da4ad, CHROME = 0xdfe4ea, RUBBER = 0x2a2b2f, CARD = 0xc79a62, GLASS_D = 0x2f4656;

// ---------------------------------------------------------------- tier 1
type CanOpts = { R: number; H: number; key: string; seed: number; crush?: number; dent?: number; seg?: number };
/** Lattina in piedi, asse y. */
function can(o: CanOpts): Parts {
  const { R, H } = o;
  const seg = o.seg ?? 24, R0 = rng(o.seed);
  const b0 = 0.011, b1 = H - 0.016;
  const crush = o.crush ?? 0, dent = o.dent ?? 0;
  const th0 = R0() * PI * 2, y0 = b0 + (b1 - b0) * (0.35 + R0() * 0.3);
  const body = warp(L(range(b0, b1, 11).map((y) => [R, y] as [number, number]), seg), (p) => {
    const t = (p.y - b0) / (b1 - b0);
    const th = Math.atan2(p.x, p.z);
    let dth = th - th0;
    dth = Math.atan2(Math.sin(dth), Math.cos(dth));
    let r = R;
    r -= dent * Math.exp(-(dth * dth) / 0.18 - ((p.y - y0) * (p.y - y0)) / 0.0006);
    r *= 1 + crush * 0.16 * Math.sin(6 * th + t * 9) * Math.sin(PI * t);
    p.x *= r / R;
    p.z *= r / R;
  }, 70);
  const bottom = crease(L([[0, 0.007], [R * 0.62, 0.0025], [R * 0.8, 0], [R * 0.9, 0.0015], [R * 0.985, 0.006], [R, b0]], seg), 50);
  const top = crease(
    L([[R, b1], [R * 0.93, H - 0.009], [R * 0.85, H - 0.0025], [R * 0.86, H - 0.0003], [R * 0.84, H + 0.0006], [R * 0.815, H - 0.0006], [R * 0.8, H - 0.004], [0, H - 0.004]], seg),
    50,
  );
  const lid = H - 0.0035;
  const parts: Parts = [
    part(body, 0xffffff, {}, uvOf(o.key)),
    part(bottom, ALU_D),
    part(top, ALU),
    // linguetta: anello + piastrina + rivetto, appena sollevata
    part(torus(0.0042, 0.0012, 4, 12), ALU, { p: [0, lid + 0.0012, -0.007], r: [PI / 2 + 0.15, 0, 0], s: [1, 1.2, 0.5] }),
    part(rbox(0.009, 0.0012, 0.01, 0.0005, 1), ALU, { p: [0, lid + 0.0008, -0.001] }),
    part(cyl(0.0018, 0.0018, 0.0015, 6), ALU_D, { p: [0, lid + 0.0006, 0] }),
    // apertura (scura)
    part(cyl(0.0065, 0.0065, 0.0006, 10), 0x1e1a18, { p: [0, lid + 0.0003, 0.0115], s: [1.25, 1, 1] }),
  ];
  if (crush) {
    // schiacciata: il corpo si accorcia, la parte alta scende e si inclina
    warpParts(parts, (p) => {
      const t = Math.min(1, Math.max(0, (p.y - b0) / (b1 - b0)));
      const dy = -crush * 0.45 * (Math.min(p.y, b1) - b0) * (p.y > b0 ? 1 : 0);
      p.y += dy;
      p.x += crush * 0.012 * Math.sin(PI * t) + (p.y > b1 * (1 - crush * 0.45) ? crush * 0.004 : 0);
    }, 70);
  }
  return parts;
}

type BottleOpts = { H: number; R: number; key: string; labelY: [number, number]; seed: number; pet: number; cap: number; ribs?: number; waist?: number; crush?: number; neck?: number };
function bottle(o: BottleOpts): Parts {
  const { H, R } = o;
  const seg = 24;
  const neckR = o.neck ?? 0.0125;
  const shoulder0 = H * 0.64, shoulder1 = H * 0.88;
  const r = (y: number) => {
    if (y < 0.02) return R * (0.8 + 0.2 * sm(Math.min(1, y / 0.02)));
    if (y < shoulder0) {
      let k = R;
      if (o.waist && y < o.labelY[0]) k *= 1 - o.waist * Math.sin((PI * (y - 0.02)) / (o.labelY[0] - 0.02));
      if (o.ribs && (y < o.labelY[0] || y > o.labelY[1])) k *= 1 - 0.035 * (Math.sin(y * o.ribs) > 0.3 ? 1 : 0);
      return k;
    }
    if (y < shoulder1) return neckR + (R - neckR) * (0.5 + 0.5 * Math.cos((PI * (y - shoulder0)) / (shoulder1 - shoulder0)));
    return neckR;
  };
  const lower = range(0.02, o.labelY[0], o.ribs ? 6 : 5);
  const upper = range(o.labelY[1], shoulder1, o.ribs ? 9 : 8);
  const R0 = rng(o.seed);
  const pet = (p: THREE.Vector3) => {
    // fondo petaloide a 5 piedi
    if (p.y < 0.02) {
      const th = Math.atan2(p.x, p.z);
      const k = 1 - 0.14 * Math.max(0, -Math.cos(5 * th)) * (1 - p.y / 0.02);
      p.x *= k;
      p.z *= k;
      p.y += 0.004 * Math.max(0, -Math.cos(5 * th)) * (1 - p.y / 0.02);
    }
  };
  const bot = warp(L([[0, 0.006], [R * 0.35, 0.001], [R * 0.7, 0], [R * 0.8, 0.004], ...prof(lower, r)], seg), pet, 55);
  const band = crease(L(range(o.labelY[0], o.labelY[1], 6).map((y) => [r(y) + 0.0006, y] as [number, number]), seg), 60);
  const neckTop = H - 0.022;
  const up = crease(L([...prof(upper, r), [neckR, neckTop - 0.006], [neckR + 0.0045, neckTop - 0.005], [neckR + 0.0045, neckTop - 0.003], [neckR, neckTop - 0.002], [neckR, neckTop]], seg), 50);
  const cap = warp(new THREE.CylinderGeometry(neckR + 0.0025, neckR + 0.0025, 0.018, 28, 1, false), (p) => {
    const th = Math.atan2(p.x, p.z);
    if (Math.abs(p.y) < 0.0089) {
      const k = 1 + 0.06 * Math.cos(14 * th);
      p.x *= k;
      p.z *= k;
    }
  }, 50);
  const parts: Parts = [
    part(bot, o.pet),
    part(band, 0xffffff, {}, uvOf(o.key)),
    part(up, o.pet),
    part(cap, o.cap, { p: [0, neckTop + 0.007, 0] }),
    part(cyl(neckR + 0.003, neckR + 0.003, 0.003, 16), o.cap, { p: [0, neckTop - 0.001, 0] }), // anello di garanzia
  ];
  if (o.crush) {
    const c = o.crush, yc = (o.labelY[0] + o.labelY[1]) / 2 + R0() * 0.02;
    warpParts(parts, (p) => {
      const b = Math.exp(-((p.y - yc) * (p.y - yc)) / 0.0035);
      p.z *= 1 - c * 0.55 * b;
      p.x *= 1 + c * 0.25 * b + c * 0.05 * Math.sin(p.y * 260) * b;
      p.y -= c * 0.01 * b;
    }, 70);
  }
  return parts;
}

const lyingX = (parts: Parts, roll = 0) => T(parts, { r: [roll, 0, PI / 2] });

function mLattina(): G {
  return finish(lyingX(can({ R: 0.033, H: 0.122, key: 'moca_can', seed: 1, dent: 0.007 }), 0.4), 1, { dirt: 0.2, ao: 0.15 });
}
function mLattina2(): G {
  return finish(lyingX(can({ R: 0.0265, H: 0.134, key: 'redbue_can', seed: 2, crush: 0.6, dent: 0.004 }), -0.3), 2, { dirt: 0.25, ao: 0.15 });
}
function mBottiglia(): G {
  const p = bottle({ H: 0.21, R: 0.033, key: 'moca_bottle', labelY: [0.065, 0.115], seed: 3, pet: 0xc4e0dc, cap: 0xd8262d, waist: 0.1, crush: 0.5 });
  return finish(lyingX(p, 0.6), 3, { dirt: 0.25, ao: 0.15 });
}
function mBottiglia2(): G {
  const p = bottle({ H: 0.235, R: 0.031, key: 'santanza', labelY: [0.1, 0.145], seed: 4, pet: 0xb7dcef, cap: 0x5fb6ea, ribs: 420, crush: 0.7, neck: 0.012 });
  return finish(lyingX(p, -0.9), 4, { dirt: 0.2, ao: 0.15 });
}

function mPatatine(): G {
  const W = 0.18, Lh = 0.26, puffH = 0.032;
  const sx = 10, sy = 14;
  const R0 = rng(5);
  const bulge = (x: number, y: number) => {
    const u = (2 * x) / W, v = (2 * y) / (Lh - 0.03);
    return Math.max(0, 1 - u * u) ** 0.6 * Math.max(0, 1 - v ** 4);
  };
  const crinkle = (x: number, y: number, s: number) => (noise3(x * 70, y * 70, s) - 0.5) * 0.007 + Math.sin(y * 140 + x * 30) * 0.0012;
  const face = (sign: number, key: string | null, color: number) => {
    const g = new THREE.PlaneGeometry(W, Lh - 0.03, sx, sy);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      // i lati si stringono un po' dove la busta è gonfia
      const pinch = 1 - 0.06 * Math.max(0, 1 - ((2 * y) / Lh) ** 2);
      pos.setXYZ(i, x * pinch, y, puffH * bulge(x, y) + crinkle(x, y, sign > 0 ? 1 : 2));
    }
    const c = crease(g, 55);
    return key ? part(c, color, { r: [0, sign > 0 ? 0 : PI, 0] }, uvOf(key)) : part(c, color, { r: [0, sign > 0 ? 0 : PI, 0] });
  };
  // saldature dentellate in alto e in basso
  const seal = (y: number) => {
    const g = new THREE.PlaneGeometry(W * 0.95, 0.018, 24, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, (i % 2 ? 1 : -1) * 0.0012);
    const a = crease(g, 80);
    return [part(a, 0xe0a812, { p: [0, y, 0.0005] }), part(a, 0xe0a812, { p: [0, y, -0.0005], r: [0, PI, 0] })];
  };
  const parts: Parts = [face(1, 'loys', 0xffffff), face(-1, null, 0xf4bd1c), ...seal(Lh / 2 - 0.012), ...seal(-Lh / 2 + 0.012)];
  // busta piegata: l'estremo alto si ripiega
  warpParts(parts, (p) => {
    if (p.y > Lh * 0.28) {
      const a = (p.y - Lh * 0.28) * 4.5;
      const y0 = Lh * 0.28;
      const r = p.y - y0;
      p.y = y0 + Math.sin(a) * (r * 0.9);
      p.z += (1 - Math.cos(a)) * r * 0.8;
    }
    p.z += Math.sin(p.x * 18) * 0.004;
  }, 55);
  // patatine cadute fuori dalla busta
  for (let i = 0; i < 4; i++) {
    const chip = warp(new THREE.CircleGeometry(0.02, 8), (p) => {
      p.z = 0.004 * ((p.x * p.x - p.y * p.y) / 0.0004);
    }, 80);
    const back = chip.clone().rotateY(PI);
    const t: Xf = { p: [-0.05 + i * 0.035 + R0() * 0.01, -Lh / 2 - 0.04 - R0() * 0.05, -0.02], r: [R0() * 0.4, R0() * 0.4, R0() * 3], s: [1, 0.75, 1] };
    parts.push(part(chip, 0xf2c14e, t), part(back, 0xe6ad3a, t));
  }
  return finish(T(parts, { r: [-PI / 2, 0, 0] }), 5, { dirt: 0.15, ao: 0.2 });
}

function mBicchiere(): G {
  const H = 0.165, rb = 0.03, rt = 0.045, seg = 24;
  const R0 = rng(6);
  const body = warp(L(range(0.004, H - 0.004, 6).map((y) => [rb + ((rt - rb) * y) / H, y] as [number, number]), seg), (p) => {
    // schiacciato vicino al bordo
    const t = p.y / H;
    p.z *= 1 - 0.18 * t * t;
    p.x *= 1 + 0.08 * t * t;
  }, 60);
  const bottom = crease(L([[0, 0.006], [rb - 0.004, 0.006], [rb - 0.002, 0], [rb, 0.004]], seg), 50);
  const lid = warp(
    L([[rt + 0.0015, H - 0.008], [rt + 0.0035, H - 0.002], [rt + 0.0025, H + 0.004], [0.039, H + 0.005], [0.035, H + 0.011], [0.022, H + 0.013], [0, H + 0.013]], seg),
    (p) => {
      const t = Math.min(1, Math.max(0, (p.y - H + 0.01) / 0.02));
      p.z *= 1 - 0.16 * (1 - t * 0.5);
      p.x *= 1 + 0.07;
    },
    50,
  );
  const straw = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([new V3(0.008, H - 0.05, 0), new V3(0.01, H + 0.02, 0), new V3(0.012, H + 0.07, 0.004), new V3(0.03, H + 0.1, 0.012)]),
    16, 0.0035, 6, false,
  );
  const parts: Parts = [
    part(body, 0xffffff, {}, uvOf('mcd_cup')),
    part(bottom, 0xf2efe8),
    part(lid, 0xf6f5f0),
    part(straw, 0xd8362e),
  ];
  lyingX(parts, 0.2);
  // cubetti di ghiaccio sciolti a metà e una pozza di bibita
  for (let i = 0; i < 2; i++)
    parts.push(part(rbox(0.016, 0.014, 0.016, 0.005, 1), 0xdff2ff, { p: [-0.13 - i * 0.025, 0, 0.03 + R0() * 0.03], r: [R0(), R0(), R0()] }));
  parts.push(spot(0.035, 61, 0x7a4a2c, { p: [-0.14, -0.0425, 0.02], r: [-PI / 2, 0, 0], s: [1.3, 1, 1] }));
  return finish(parts, 6, { dirt: 0.2, ao: 0.15 });
}

// ---------------------------------------------------------------- tier 2
function mPizza(): G {
  const S = 0.33, Hh = 0.042, t = 0.003;
  const R0 = rng(7);
  const parts: Parts = [
    part(box(S, t, S), CARD, { p: [0, t / 2, 0] }),
    part(box(S, Hh, t), CARD, { p: [0, Hh / 2, S / 2 - t / 2] }),
    part(box(S, Hh, t), CARD, { p: [0, Hh / 2, -S / 2 + t / 2] }),
    part(box(t, Hh, S), CARD, { p: [S / 2 - t / 2, Hh / 2, 0] }),
    part(box(t, Hh, S), CARD, { p: [-S / 2 + t / 2, Hh / 2, 0] }),
    // interno più chiaro
    part(new THREE.PlaneGeometry(S - 2 * t, S - 2 * t), 0xe2c08c, { p: [0, t + 0.0003, 0], r: [-PI / 2, 0, 0] }),
  ];
  // unto
  for (let i = 0; i < 4; i++) parts.push(spot(0.03 + R0() * 0.03, 70 + i, 0xb8874c, { p: [(R0() - 0.5) * 0.22, t + 0.0006, (R0() - 0.5) * 0.22], r: [-PI / 2, 0, R0() * 3] }));
  // due fette avanzate + "ossa" di cornicione
  const slice = new THREE.Shape();
  slice.moveTo(0, 0);
  slice.lineTo(0.11, -0.045);
  slice.quadraticCurveTo(0.125, 0, 0.11, 0.045);
  slice.closePath();
  const sg = new THREE.ExtrudeGeometry(slice, { depth: 0.006, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1, curveSegments: 6 });
  const addSlice = (x: number, z: number, a: number) => {
    const base: Xf = { p: [x, t + 0.002, z], r: [-PI / 2, 0, a] };
    parts.push(part(sg, 0xf1c65a, base));
    const o = xf(new THREE.Object3D(), base);
    o.updateMatrix();
    const crust = part(torus(0.115, 0.007, 5, 8, 0.75), 0xd4924a, { p: [0, 0, 0.004], r: [0, 0, -0.375] });
    crust.applyMatrix4(o.matrix);
    parts.push(crust);
    for (let k = 0; k < 3; k++) {
      const pep = part(cyl(0.011, 0.011, 0.003, 9), 0xb5352a, { p: [0.03 + k * 0.025, (k - 1) * 0.015 * (1 - k * 0.2), 0.0095], r: [PI / 2, 0, 0] });
      pep.applyMatrix4(o.matrix);
      parts.push(pep);
    }
    const basil = part(new THREE.CircleGeometry(0.008, 5), 0x3f8a3a, { p: [0.06, 0.012, 0.0105], s: [1.6, 1, 1] });
    basil.applyMatrix4(o.matrix);
    parts.push(basil);
  };
  addSlice(-0.12, 0.05, -0.25);
  addSlice(0.02, -0.11, 1.9);
  for (let i = 0; i < 2; i++) parts.push(part(torus(0.06, 0.008, 5, 8, 0.9), 0xd18c45, { p: [0.05 + i * 0.05, t + 0.008, 0.06 + i * 0.03], r: [-PI / 2, 0, 1.2 + i * 1.3] }));
  // coperchio aperto di ~28°, cerniera dietro
  const lid: Parts = [
    part(box(S + 0.004, t, S + 0.004), CARD, { p: [0, 0, S / 2] }),
    decal('pizza', S - 0.01, S - 0.01, { p: [0, t / 2 + 0.0004, S / 2], r: [-PI / 2, 0, 0] }),
    part(box(S + 0.004, Hh * 0.9, t), CARD, { p: [0, -Hh * 0.45, S + 0.002] }),
    part(box(S * 0.5, t, 0.02), 0xb98a52, { p: [0, -0.002, S - 0.03] }), // linguetta di chiusura
  ];
  warpParts(lid, (p) => {
    p.y -= 0.01 * Math.sin((PI * (p.x + S / 2)) / S) * Math.sin((PI * p.z) / S); // coperchio imbarcato
  }, 60);
  T(lid, { p: [0, Hh, -S / 2], r: [-0.5, 0, 0] });
  parts.push(...lid);
  return finish(T(parts, { r: [0, 0, 0.02] }), 7, { dirt: 0.25, ao: 0.2 });
}

function mProngles(): G {
  const R = 0.037, H = 0.24, seg = 24;
  const R0 = rng(8);
  const tubeG = warp(new THREE.CylinderGeometry(R, R, H - 0.01, seg, 5, true), (p) => {
    const th = Math.atan2(p.x, p.z);
    const k = 1 - 0.1 * Math.exp(-((th - 1) ** 2) / 0.3 - ((p.y + 0.03) ** 2) / 0.003);
    p.x *= k;
    p.z *= k;
  }, 70);
  const parts: Parts = [
    part(tubeG, 0xffffff, { p: [0, H / 2, 0] }, uvOf('prongles')),
    part(crease(L([[0, 0.002], [R * 0.9, 0.002], [R + 0.0015, 0], [R + 0.002, 0.006], [R, 0.008]], seg), 50), ALU_D),
    part(crease(L([[R, H - 0.006], [R + 0.0025, H - 0.004], [R + 0.0025, H], [R - 0.001, H + 0.001], [R - 0.002, H - 0.003]], seg), 50), 0xf2f2f2),
    part(new THREE.CircleGeometry(R - 0.002, 16), 0xb9bec4, { p: [0, H - 0.012, 0], r: [-PI / 2, 0, 0] }), // foglio dentro
  ];
  // pila di patatine che scivola fuori
  const chipG = warp(new THREE.CircleGeometry(0.026, 10), (p) => {
    p.z = 0.0055 * ((p.x * p.x - p.y * p.y) / 0.0006);
  }, 80);
  const chipB = chipG.clone().rotateY(PI);
  for (let i = 0; i < 6; i++) {
    const t: Xf = { p: [i < 3 ? 0 : 0.004 * i, H - 0.01 + i * 0.012, i < 3 ? 0 : 0.01 * (i - 2)], r: [-PI / 2 + (i > 2 ? 0.4 : 0), 0, i * 0.3], s: [1, 0.7, 1] };
    parts.push(part(chipG, 0xf0c25c, t), part(chipB, 0xd9a542, t));
  }
  lyingX(parts, 0.3);
  // tappo trasparente caduto lì vicino
  parts.push(
    part(crease(L([[0, 0], [R + 0.002, 0], [R + 0.004, 0.003], [R + 0.004, 0.014], [R + 0.002, 0.016]], seg), 50), 0xe9e4cf, {
      p: [-0.12, 0.016 - R, 0.08],
      r: [PI, 0, 0],
    }),
  );
  void R0;
  return finish(parts, 8, { dirt: 0.2, ao: 0.15 });
}

function mNutolla(): G {
  const R = 0.039, H = 0.108, seg = 20;
  const r = (y: number) => (y < 0.012 ? R * (0.88 + 0.12 * sm(y / 0.012)) : y < 0.082 ? R : y < 0.094 ? R - (R - 0.033) * sm((y - 0.082) / 0.012) : 0.033);
  const glass = crease(
    L([[0, 0.003], [R * 0.7, 0.001], [R * 0.86, 0.003], ...prof([0.012, 0.022], r), ...prof([0.082, 0.086, 0.09, 0.094, 0.1], r), [0.034, 0.1], [0.034, 0.104], [0.033, H], [0.03, H], [0.03, 0.09], [0, 0.06]], seg),
    45,
  );
  const label = crease(L(range(0.022, 0.082, 4).map((y) => [R + 0.0005, y] as [number, number]), seg), 60);
  const parts: Parts = [part(glass, 0x6b3b1d), part(label, 0xffffff, {}, uvOf('nutolla'))];
  // vetro pulito sopra la crema: tinta per altezza
  paint(parts[0], (p) => (p.y > 0.09 || Math.hypot(p.x, p.z) < 0.031 ? (p.y > 0.085 ? 0xd2e3df : 0x4e2a14) : 0x6b3b1d));
  lyingX(parts, 0.2);
  // coperchio bianco capovolto accanto, cucchiaino, sbaffo di crema
  const lidG = crease(L([[0, 0.0], [0.04, 0], [0.042, 0.002], [0.042, 0.016], [0.04, 0.018], [0.036, 0.017], [0.036, 0.003], [0, 0.003]], seg), 50);
  const lidW = warp(lidG, (p) => {
    const th = Math.atan2(p.x, p.z), rr = Math.hypot(p.x, p.z);
    if (rr > 0.041) {
      const k = 1 + 0.025 * Math.max(0, Math.cos(24 * th));
      p.x *= k;
      p.z *= k;
    }
  }, 50);
  parts.push(part(lidW, 0xf6f6f2, { p: [-0.11, 0.018 - R, -0.05], r: [PI, 0, 0] }));
  parts.push(part(new THREE.CircleGeometry(0.034, 16), 0xd7b46a, { p: [-0.11, 0.0035 - R + 0.0005, -0.05], r: [PI / 2, 0, 0] })); // guarnizione dorata (vista da sopra? no: dentro)
  parts.push(part(sphere(0.03, 12, 6), 0x5a2f16, { p: [0.03, -R, 0.07], s: [1.5, 0.12, 0.8] }));
  parts.push(part(sphere(0.012, 10, 6), CHROME, { p: [0.08, -R + 0.004, 0.08], s: [1, 0.35, 1.4] }));
  parts.push(part(rbox(0.008, 0.003, 0.1, 0.0014, 1), CHROME, { p: [0.08, -R + 0.006, 0.145], r: [0.06, 0, 0] }));
  return finish(parts, 9, { dirt: 0.15, ao: 0.15 });
}

function mPacco(): G {
  const W = 0.42, H = 0.26, D = 0.3;
  const parts: Parts = [
    part(rbox(W, H, D, 0.01, 3), CARD),
    decal('amazzone', W * 0.7, W * 0.35, { p: [0, -0.01, D / 2 + 0.002] }, 0xffffff, 10, 5),
    decal('amazzone', W * 0.7, W * 0.35, { p: [0, -0.01, -D / 2 - 0.002], r: [0, PI, 0] }, 0xffffff, 10, 5),
    // nastro: sopra lungo x e giù sui fianchi corti
    decal('amz_tape', W + 0.002, 0.06, { p: [0, H / 2 + 0.0012, 0], r: [-PI / 2, 0, 0] }, 0xffffff, 8, 1),
    decal('amz_tape', 0.08, 0.06, { p: [W / 2 + 0.0012, H / 2 - 0.04, 0], r: [0, PI / 2, PI / 2] }),
    decal('amz_tape', 0.08, 0.06, { p: [-W / 2 - 0.0012, H / 2 - 0.04, 0], r: [0, -PI / 2, -PI / 2] }),
    decal('ship_label', 0.1, 0.133, { p: [0.12, H / 2 + 0.0015, 0.07], r: [-PI / 2, 0, 0.15] }),
    // linea dei lembi
    part(box(W - 0.02, 0.001, 0.003), 0x8e6a3e, { p: [0, H / 2 + 0.0004, D * 0.22] }),
    part(box(W - 0.02, 0.001, 0.003), 0x8e6a3e, { p: [0, H / 2 + 0.0004, -D * 0.22] }),
  ];
  // angolo strappato che si solleva
  const flap = new THREE.Shape();
  flap.moveTo(0, 0);
  flap.lineTo(0.09, 0);
  flap.lineTo(0.0, 0.07);
  flap.closePath();
  parts.push(part(new THREE.ExtrudeGeometry(flap, { depth: 0.003, bevelEnabled: false }), 0xb88a52, { p: [-W / 2 + 0.01, H / 2, D / 2 - 0.005], r: [-PI / 2 + 0.6, 0, 0] }));
  // botte: un angolo schiacciato e il coperchio infossato
  warpParts(parts, (p) => {
    const cx = W / 2, cy = H / 2, cz = -D / 2;
    const d = Math.hypot(p.x - cx, p.y - cy, p.z - cz);
    const k = Math.max(0, 1 - d / 0.12);
    p.x -= 0.025 * k * k;
    p.y -= 0.03 * k * k;
    p.z += 0.015 * k * k;
    if (p.y > 0) p.y -= 0.018 * Math.max(0, 1 - ((2 * p.x) / W) ** 2) * Math.max(0, 1 - ((2 * p.z) / D) ** 2) * (p.y / (H / 2));
  }, 35);
  return finish(T(parts, { r: [0, 0, 0.03] }), 10, { dirt: 0.3, ao: 0.25 });
}

/** Sacco nero gonfio e bitorzoluto con il nodo in cima. */
function bag(seed: number, rad = 0.26): Parts {
  const g = warp(sphere(1, 24, 16), (p) => {
    const th = Math.atan2(p.x, p.z);
    const y = p.y;
    let r = 1 + (noise3(p.x * 2.2, p.y * 2.2, p.z * 2.2, seed) - 0.5) * 0.35;
    // collo che si stringe verso il nodo con le pieghe a raggiera
    if (y > 0.4) {
      const t = (y - 0.4) / 0.6;
      r *= 1 - 0.82 * sm(t);
      r *= 1 + 0.12 * Math.sin(th * 9) * t;
    }
    p.x *= r * rad;
    p.z *= r * rad * 0.92;
    p.y = (y < -0.3 ? -0.3 - (y + 0.3) * 0.35 : y) * rad * 1.05;
  }, 70);
  const top = rad * 1.05;
  return [
    part(g, 0x26292e),
    part(sphere(0.035 * rad * 4, 8, 6), 0x1f2226, { p: [0, top + 0.01, 0], s: [1, 0.8, 1] }),
    part(sphere(0.05 * rad * 4, 8, 6), 0x2b2f35, { p: [0.05 * rad * 4, top + 0.04, 0], s: [1.2, 0.5, 0.45], r: [0, 0, 0.7] }),
    part(sphere(0.05 * rad * 4, 8, 6), 0x2b2f35, { p: [-0.045 * rad * 4, top + 0.035, 0.01], s: [1.1, 0.5, 0.45], r: [0, 0.3, -0.8] }),
  ];
}
function mSacco(): G {
  const parts = bag(11);
  // da uno strappo spunta una lattina
  const c = T([
    part(new THREE.CylinderGeometry(0.033, 0.033, 0.09, 10, 1, true), 0xffffff, {}, uvOf('moca_can')),
    part(new THREE.CircleGeometry(0.033, 10), ALU, { p: [0, 0.045, 0], r: [-PI / 2, 0, 0] }),
  ], { p: [0.19, 0.03, 0.14], r: [0.6, 0.5, 1.2] });
  parts.push(...c, part(new THREE.CircleGeometry(0.06, 9), 0x111316, { p: [0.19, 0.02, 0.15], r: [0.4, 0.8, 0], s: [1, 0.7, 1] }));
  return finish(T(parts, { r: [0.15, 0, 0.12] }), 11, { dirt: 0.1, ao: 0.25, tint: 0x4a4a40 });
}

function mScarpa(): G {
  const Lh = 0.29, Wd = 0.1;
  const half = Lh / 2;
  // pianta: larga sull'avampiede, stretta all'arco
  const w = (z: number) => {
    const t = (z + half) / Lh; // 0 tallone → 1 punta
    const base = t < 0.15 ? 0.36 + 0.64 * Math.sqrt(Math.max(0, t / 0.15)) * 0.62 : t < 0.5 ? 0.76 - 0.06 * Math.sin(((t - 0.15) / 0.35) * PI) : t < 0.85 ? 0.78 + 0.22 * Math.sin(((t - 0.5) / 0.35) * PI * 0.5) : Math.sqrt(Math.max(0, 1 - ((t - 0.85) / 0.15) ** 2));
    return (Wd / 2) * Math.max(0.05, base);
  };
  const outline = new THREE.Shape();
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const z = -half + (Lh * i) / N;
    const x = w(z);
    i === 0 ? outline.moveTo(x, z) : outline.lineTo(x, z);
  }
  for (let i = N; i >= 0; i--) outline.lineTo(-w(-half + (Lh * i) / N), -half + (Lh * i) / N);
  const solePart = (depth: number, color: number, y: number, grow: number) =>
    part(crease(new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.002, bevelSegments: 1, curveSegments: 4 }), 55), color, {
      p: [0, y, 0],
      r: [PI / 2, 0, 0],
      s: [grow, grow, 1],
    });
  // tomaia: mezza sfera adattata alla pianta, alta al tallone e bassa in punta
  const hgt = (z: number) => {
    const t = (z + half) / Lh;
    return 0.042 + 0.05 * Math.max(0, 1 - t * 1.25) + 0.016 * Math.sin(t * PI);
  };
  const shape = (p: THREE.Vector3, inflate = 1) => {
    const z = p.z * half * 0.97;
    const ww = w(z) * 0.98 * inflate;
    p.x *= ww;
    p.y = 0.028 + p.y * hgt(z) * inflate;
    p.z = z;
  };
  const upper = warp(new THREE.SphereGeometry(1, 18, 9, 0, PI * 2, 0, PI / 2), (p) => shape(p), 70);
  // tick laterale sul lato +x: patch della stessa sfera, appena gonfiata
  const tick = warp(new THREE.SphereGeometry(1, 8, 4, PI * 0.72, PI * 0.56, PI * 0.18, PI * 0.28), (p) => shape(p, 1.02), 80);
  const parts: Parts = [
    solePart(0.01, 0xb98144, 0.01, 1.02), // suola para
    solePart(0.018, 0xf3f1ea, 0.028, 1.0), // intersuola
    part(upper, 0xf6f6f2),
    part(tick, 0xffffff, {}, uvOf('naik')),
    part(warp(new THREE.SphereGeometry(1, 8, 4, -PI * 0.28, PI * 0.56, PI * 0.18, PI * 0.28), (p) => shape(p, 1.02), 80), 0xffffff, {}, uvOf('naik')),
    // puntale di gomma
    part(warp(new THREE.SphereGeometry(1, 12, 4, 0, PI * 2, PI * 0.38, PI * 0.12), (p) => { shape(p, 1.03); if (p.z < 0.06) p.y = Math.min(p.y, 0.03); }, 60), 0xece9df),
    // collare scuro, linguetta, tallone rosso, lacci
    part(sphere(1, 10, 5), 0x2b2b2e, { p: [0, 0.028 + hgt(-0.075) - 0.001, -0.075], s: [0.032, 0.008, 0.045] }),
    part(rbox(0.042, 0.008, 0.06, 0.004, 1), 0xe8e6de, { p: [0, 0.028 + hgt(-0.03) + 0.004, -0.03], r: [0.35, 0, 0] }),
    part(rbox(0.026, 0.03, 0.01, 0.004, 1), 0xd8352b, { p: [0, 0.028 + hgt(-half) - 0.03, -half + 0.012], r: [-0.25, 0, 0] }),
  ];
  for (let i = 0; i < 5; i++) {
    const z = -0.03 + i * 0.022;
    parts.push(part(box(0.046 - i * 0.003, 0.004, 0.006), 0xfafafa, { p: [0, 0.028 + hgt(z) + 0.002, z], r: [-0.25, 0, (i % 2 ? 1 : -1) * 0.08] }));
  }
  // laccio slacciato che striscia a terra
  parts.push(
    part(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0.01, 0.028 + hgt(0.06) + 0.003, 0.06), new V3(0.05, 0.05, 0.09), new V3(0.08, 0.004, 0.12), new V3(0.06, 0.003, 0.18), new V3(0.1, 0.003, 0.2)]), 18, 0.0025, 5),
      0xfafafa,
    ),
  );
  // dritta ma un po' rovesciata sul fianco interno: il tick si vede
  return finish(T(parts, { r: [0, 0.3, 0.22] }), 13, { dirt: 0.35, ao: 0.2 });
}

// ---------------------------------------------------------------- tier 3
function mGomma(): G {
  const seg = 40;
  const Ro = 0.322, Ri = 0.2, Wd = 0.2;
  const sec: [number, number][] = [
    [0.212, 0.03], [0.24, 0.012], [0.28, 0.004], [0.305, 0.012], [0.318, 0.035], [Ro, 0.06], [Ro, 0.14], [0.318, 0.165], [0.305, 0.188],
    [0.28, 0.196], [0.24, 0.188], [0.212, 0.17], [Ri, 0.16], [0.203, 0.1], [Ri, 0.04], [0.212, 0.03],
  ];
  const tyre = warp(L(sec, seg), (p) => {
    p.z *= 0.975;
  }, 40);
  const parts: Parts = [part(tyre, RUBBER)];
  // battistrada: due file sfalsate di tasselli a V
  const nb = 34;
  for (let i = 0; i < nb; i++) {
    for (let row = 0; row < 2; row++) {
      const a = ((i + row * 0.5) / nb) * PI * 2;
      const y = row ? 0.128 : 0.072;
      parts.push(part(box(0.036, 0.052, 0.014), 0x303136, { p: [Math.sin(a) * (Ro - 0.002), y, Math.cos(a) * (Ro - 0.002) * 0.975], r: [0, a, row ? 0.4 : -0.4] }));
    }
  }
  // scritta sul fianco in alto: anello che segue la spalla
  const ring = warp(new THREE.RingGeometry(0.21, 0.305, 48, 3), (p) => {
    const rr = Math.hypot(p.x, p.y);
    const y = rr < 0.24 ? 0.17 + ((rr - 0.212) / 0.028) * 0.018 : rr < 0.28 ? 0.188 + ((rr - 0.24) / 0.04) * 0.008 : 0.196 - ((rr - 0.28) / 0.025) * 0.008;
    p.z = y + 0.0015;
    p.y *= 0.975;
  }, 60);
  parts.push(part(ring, 0xffffff, { r: [-PI / 2, 0, 0] }, uvOf('pirello')));
  // cerchione d'acciaio arrugginito dentro
  const rim = crease(L([[0.0001, 0.105], [0.06, 0.105], [0.075, 0.11], [0.12, 0.11], [0.16, 0.085], [0.19, 0.085], [0.198, 0.06], [0.198, 0.15], [0.205, 0.158], [0.205, 0.165], [0.19, 0.16]], 32), 40);
  parts.push(part(rim, 0x8f6b55));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2;
    parts.push(part(cyl(0.012, 0.012, 0.004, 8), 0x2a1f18, { p: [Math.sin(a) * 0.045, 0.111, Math.cos(a) * 0.045] }));
    parts.push(part(rbox(0.05, 0.004, 0.025, 0.002, 1), 0x3a2a20, { p: [Math.sin(a + 0.6) * 0.14, 0.1, Math.cos(a + 0.6) * 0.14], r: [0, a + 0.6, 0] }));
  }
  parts.push(part(cyl(0.03, 0.03, 0.004, 12), 0x241c16, { p: [0, 0.108, 0] }));
  parts.push(...rust(0.05, 14, { p: [0.1, 0.112, 0.05], r: [-PI / 2, 0, 0] }), ...rust(0.04, 16, { p: [-0.09, 0.112, -0.07], r: [-PI / 2, 0, 1] }));
  return finish(T(parts, { r: [0.05, 0, 0.03] }), 14, { dirt: 0.3, ao: 0.2, tint: 0x6e5a3e });
}

function mCassa(): G {
  const W = 0.4, D = 0.3, H = 0.22;
  const blue = 0x2a56a8, dark = 0x22468a;
  const parts: Parts = [part(box(W - 0.02, 0.012, D - 0.02), dark, { p: [0, 0.006, 0] })];
  // montanti
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(rbox(0.032, H, 0.032, 0.008, 1), blue, { p: [sx * (W / 2 - 0.016), H / 2, sz * (D / 2 - 0.016)] }));
  // bordo alto, traverse, listelli
  for (const sz of [-1, 1]) {
    parts.push(part(rbox(W, 0.026, 0.02, 0.008, 1), blue, { p: [0, H - 0.013, sz * (D / 2 - 0.01)] }));
    parts.push(part(box(W - 0.03, 0.016, 0.014), blue, { p: [0, 0.02, sz * (D / 2 - 0.008)] }));
    parts.push(part(box(W - 0.03, 0.014, 0.014), blue, { p: [0, H * 0.48, sz * (D / 2 - 0.008)] }));
    for (let i = 0; i < 7; i++) parts.push(part(box(0.012, H - 0.04, 0.012), blue, { p: [-W / 2 + 0.05 + i * 0.05, H / 2, sz * (D / 2 - 0.008)] }));
    // targa Perone sul fianco lungo
    parts.push(part(rbox(0.26, 0.07, 0.01, 0.004, 1), 0x1d3f8f, { p: [0, H * 0.66, sz * (D / 2 - 0.004)] }));
    parts.push(decal('perone', 0.25, 0.0625, { p: [0, H * 0.66, sz * (D / 2 + 0.0015)], r: [0, sz > 0 ? 0 : PI, 0] }));
  }
  for (const sx of [-1, 1]) {
    // lato corto con la maniglia
    parts.push(part(rbox(0.024, 0.06, D, 0.008, 1), blue, { p: [sx * (W / 2 - 0.012), H - 0.03, 0] }));
    parts.push(part(rbox(0.026, 0.026, 0.13, 0.01, 1), 0x0d1a33, { p: [sx * (W / 2 - 0.012), H - 0.034, 0] }));
    parts.push(part(box(0.014, 0.014, D - 0.03), blue, { p: [sx * (W / 2 - 0.008), 0.02, 0] }));
    parts.push(part(box(0.014, 0.014, D - 0.03), blue, { p: [sx * (W / 2 - 0.008), H * 0.48, 0] }));
    for (let i = 0; i < 4; i++) parts.push(part(box(0.012, H * 0.6, 0.012), blue, { p: [sx * (W / 2 - 0.008), H * 0.32, -D / 2 + 0.06 + i * 0.06] }));
  }
  // divisori interni 4×3
  for (let i = 1; i < 4; i++) parts.push(part(box(0.006, H * 0.7, D - 0.03), dark, { p: [-W / 2 + (i * W) / 4, H * 0.35 + 0.01, 0] }));
  for (let i = 1; i < 3; i++) parts.push(part(box(W - 0.03, H * 0.7, 0.006), dark, { p: [0, H * 0.35 + 0.01, -D / 2 + (i * D) / 3] }));
  // bottiglie di birra marrone (alcune mancano, una è sdraiata sopra)
  const bh = 0.23, br = 0.029;
  const bprof: [number, number][] = [[0, 0.002], [br * 0.85, 0], [br, 0.008], [br, 0.13], [br * 0.95, 0.15], [0.016, 0.18], [0.012, 0.21], [0.0135, 0.213], [0.0135, bh - 0.002], [0.01, bh]];
  const bottleG = crease(L(bprof, 10), 45);
  const blabel = crease(L([[br + 0.0005, 0.05], [br + 0.0005, 0.11]], 10), 60);
  const missing = new Set([2, 7, 9]);
  const R0 = rng(18);
  const one = (t: Xf, cap = true): Parts => {
    const g: Parts = [part(bottleG, 0x6e3a12), part(blabel, 0xffffff, {}, uvOf('perone_bottle'))];
    if (cap) g.push(part(cyl(0.0145, 0.0145, 0.006, 8, true), 0xd9b23a, { p: [0, bh + 0.002, 0] }), part(new THREE.CircleGeometry(0.0145, 8), 0xe8c24a, { p: [0, bh + 0.005, 0], r: [-PI / 2, 0, 0] }));
    return T(g, t);
  };
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      const k = i * 3 + j;
      if (missing.has(k)) continue;
      parts.push(...one({ p: [-W / 2 + W / 8 + (i * W) / 4, 0.012, -D / 2 + D / 6 + (j * D) / 3], r: [(R0() - 0.5) * 0.06, R0() * 6, (R0() - 0.5) * 0.06] }, R0() > 0.3));
    }
  parts.push(...one({ p: [-0.1, H + 0.044, 0.08], r: [0.1, 0.7, PI / 2] }, false));
  return finish(T(parts, { r: [0, 0, 0.015] }), 18, { dirt: 0.35, ao: 0.3 });
}

function mSedia(): G {
  const white = 0xf3f0e6;
  const seatY = 0.43;
  // seduta: rettangolo arrotondato, concava, bordo anteriore che scende
  const rr = (w: number, h: number, r: number) => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2);
    s.lineTo(w / 2 - r, -h / 2);
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r);
    s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    s.lineTo(-w / 2 + r, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    s.lineTo(-w / 2, -h / 2 + r);
    s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return s;
  };
  const ext = (s: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 4 });
  const seatG = warp(new THREE.ExtrudeGeometry(rr(0.46, 0.43, 0.07), { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 1, curveSegments: 4, steps: 1 }), (p) => p, 40);
  const seat = warp(part(seatG, white, { r: [-PI / 2, 0, 0] }), (p) => {
    // ora y è lo spessore, z la profondità (verso -z il retro: dopo la rotazione y→-z)
    const nx = p.x / 0.23, nz = p.z / 0.215;
    p.y -= 0.018 * Math.max(0, 1 - nx * nx) * Math.max(0, 1 - nz * nz);
    if (p.z > 0.15) p.y -= ((p.z - 0.15) / 0.07) ** 2 * 0.03;
  }, 40);
  // schienale con 4 feritoie, curvo e inclinato
  const back = rr(0.42, 0.4, 0.12);
  for (let i = 0; i < 4; i++) {
    const h = new THREE.Path();
    const x = -0.105 + i * 0.07;
    h.moveTo(x - 0.014, -0.08);
    h.lineTo(x + 0.014, -0.08);
    h.lineTo(x + 0.014, 0.1);
    h.quadraticCurveTo(x, 0.12, x - 0.014, 0.1);
    h.closePath();
    back.holes.push(h);
  }
  const backG = warp(ext(back, 0.014), (p) => {
    p.z -= (p.x * p.x) * 0.7;
  }, 40);
  const parts: Parts = [
    part(seat, white, { p: [0, seatY, 0] }),
    part(backG, white, { p: [0, seatY + 0.215, -0.2], r: [-0.22, 0, 0] }),
  ];
  // gambe svasate
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const lx = sx * 0.2, lz = sz * 0.17;
      parts.push(part(cyl(0.024, 0.017, seatY, 10), white, { p: [lx + sx * 0.02, seatY / 2, lz + sz * 0.02], r: [-sz * 0.1, 0, sx * 0.1] }));
      parts.push(part(cyl(0.02, 0.02, 0.008, 8), 0xd8d3c4, { p: [lx + sx * 0.042, 0.004, lz + sz * 0.042] }));
    }
  // braccioli
  for (const sx of [-1, 1]) {
    const arm = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([new V3(sx * 0.2, seatY + 0.34, -0.25), new V3(sx * 0.235, seatY + 0.2, -0.12), new V3(sx * 0.24, seatY + 0.19, 0.06), new V3(sx * 0.225, seatY + 0.1, 0.17), new V3(sx * 0.215, seatY, 0.19)]),
      20, 0.016, 7,
    );
    parts.push(part(arm, white));
    // pannello sotto il bracciolo
    parts.push(part(rbox(0.012, 0.15, 0.28, 0.005, 1), white, { p: [sx * 0.228, seatY + 0.08, -0.04] }));
  }
  // muffa / sporco verdognolo
  const R0 = rng(19);
  for (let i = 0; i < 6; i++) parts.push(spot(0.02 + R0() * 0.03, 190 + i, 0xa9a88a, { p: [(R0() - 0.5) * 0.3, seatY + 0.007, (R0() - 0.5) * 0.25], r: [-PI / 2, 0, R0() * 3] }));
  // una gamba spezzata: la sedia pende in avanti a destra
  return finish(T(parts, { r: [0.05, 0, -0.04] }), 19, { dirt: 0.35, ao: 0.2, tint: 0x7d7a5c });
}

function mMicroonde(): G {
  const W = 0.48, H = 0.28, D = 0.36;
  const R0 = rng(20);
  const parts: Parts = [
    part(rbox(W, H, D, 0.02, 2), 0xe6e8ea, { p: [0, H / 2 + 0.012, 0] }),
    // cavità scura dietro la porta socchiusa
    part(new THREE.PlaneGeometry(0.33, 0.22), 0x1a1d20, { p: [-0.06, H / 2 + 0.012, D / 2 + 0.0008] }),
    // pannello comandi
    part(rbox(0.11, 0.25, 0.012, 0.004, 1), 0x2a2f35, { p: [W / 2 - 0.065, H / 2 + 0.012, D / 2 + 0.002] }),
    decal('micro_panel', 0.1, 0.2, { p: [W / 2 - 0.065, H / 2 + 0.012, D / 2 + 0.0085] }),
    part(cyl(0.018, 0.02, 0.016, 14), 0xcfd5da, { p: [W / 2 - 0.065, 0.05, D / 2 + 0.01], r: [PI / 2, 0, 0] }),
  ];
  // porta socchiusa (cerniera a sinistra)
  const door: Parts = [
    part(rbox(0.35, 0.25, 0.02, 0.008, 1), 0xd5d9dd, { p: [0.175, 0, 0.01] }),
    decal('micro_door', 0.345, 0.23, { p: [0.175, 0, 0.0205] }),
    part(rbox(0.018, 0.17, 0.02, 0.006, 1), 0xbfc5cb, { p: [0.335, 0, 0.032] }),
  ];
  T(door, { p: [-W / 2 + 0.01, H / 2 + 0.012, D / 2], r: [0, -0.32, 0] });
  parts.push(...door);
  // piedini, griglie di aerazione, cavo con spina
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(cyl(0.015, 0.018, 0.012, 8), 0x2b2b2b, { p: [sx * (W / 2 - 0.04), 0.006, sz * (D / 2 - 0.04)] }));
  for (let i = 0; i < 9; i++) parts.push(part(box(0.002, 0.012, 0.12), 0x3a3f45, { p: [W / 2 + 0.0006, 0.08 + i * 0.018, -0.05] }));
  for (let i = 0; i < 6; i++) parts.push(part(box(0.2, 0.002, 0.01), 0x3a3f45, { p: [0, H + 0.0125, -0.1 + i * 0.022] }));
  parts.push(
    part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0.12, 0.1, -D / 2), new V3(0.14, 0.03, -D / 2 - 0.08), new V3(0.05, 0.006, -D / 2 - 0.2), new V3(-0.12, 0.006, -D / 2 - 0.22)]), 24, 0.004, 6), 0x2b2b2b),
    part(rbox(0.035, 0.022, 0.04, 0.005, 1), 0x2b2b2b, { p: [-0.14, 0.011, -D / 2 - 0.22], r: [0, 0.3, 0] }),
  );
  // ruggine e macchie
  for (let i = 0; i < 4; i++) parts.push(...rust(0.02 + R0() * 0.03, 200 + i, { p: [(R0() - 0.5) * 0.36, H + 0.0125, (R0() - 0.5) * 0.24], r: [-PI / 2, 0, R0() * 3] }));
  for (let i = 0; i < 3; i++) parts.push(...rust(0.02 + R0() * 0.02, 210 + i, { p: [-W / 2 - 0.0005, 0.05 + R0() * 0.15, (R0() - 0.5) * 0.25], r: [0, -PI / 2, R0() * 3] }));
  // tetto ammaccato
  warpParts(parts, (p) => {
    const e = Math.exp(-((p.x + 0.08) ** 2) / 0.006 - ((p.z - 0.02) ** 2) / 0.01);
    if (p.y > H * 0.7) p.y -= 0.022 * e;
  }, 35);
  return finish(T(parts, { r: [0, 0, 0.04] }), 20, { dirt: 0.3, ao: 0.3 });
}

function mCono(): G {
  const seg = 28;
  const H = 0.5, rb = 0.13, rt = 0.024, y0 = 0.035;
  const rAt = (y: number) => rb + ((rt - rb) * (y - y0)) / (H - y0);
  const band = (a: number, b: number, color: number, raise = 0): G => part(crease(L([[rAt(a) + raise, a], [rAt(b) + raise, b]], seg), 60), color);
  const parts: Parts = [
    band(y0, 0.16, 0xff6a1a),
    band(0.16, 0.24, 0xf4f4f0, 0.002),
    band(0.24, 0.3, 0xff6a1a),
    band(0.3, 0.36, 0xf4f4f0, 0.002),
    part(crease(L([[rAt(0.36), 0.36], [rt, H], [rt * 0.7, H + 0.004], [rt * 0.55, H - 0.01]], seg), 50), 0xff6a1a),
    // interno cavo (visto dal fondo)
    part(crease(L([[rt * 0.5, H - 0.03], [rb - 0.012, y0 + 0.005], [rb + 0.01, y0 + 0.003]], seg), 50), 0xc4480f),
    // base quadrata nera con angoli tondi
    part(rbox(0.36, 0.03, 0.36, 0.04, 1), 0x24262a, { p: [0, 0.015, 0] }),
  ];
  // bande sporche/graffiate
  parts.push(spot(0.03, 22, 0x8a6a4a, { p: [0, 0.2, rAt(0.2) + 0.003], r: [-0.22, 0, 0] }));
  // sdraiato: il bordo della base e la punta toccano terra
  return finish(T(parts, { r: [0, 0.4, PI / 2 - 0.2] }), 22, { dirt: 0.3, ao: 0.25 });
}

function mMonopattino(): G {
  const green = 0x1fbf5b, dark = 0x2c3136;
  const R0 = rng(23);
  const wheel = (z: number): Parts => [
    part(torus(0.085, 0.024, 8, 22), RUBBER, { p: [0, 0.1, z], r: [0, PI / 2, 0] }),
    part(cyl(0.064, 0.064, 0.04, 16), 0x9aa1a8, { p: [0, 0.1, z], r: [0, 0, PI / 2] }),
    part(cyl(0.022, 0.022, 0.05, 10), 0x50565d, { p: [0, 0.1, z], r: [0, 0, PI / 2] }),
  ];
  const parts: Parts = [
    // pedana
    part(rbox(0.16, 0.05, 0.74, 0.02, 2), dark, { p: [0, 0.1, -0.03] }),
    part(new THREE.PlaneGeometry(0.13, 0.66), 0x17191c, { p: [0, 0.1255, -0.03], r: [-PI / 2, 0, 0] }),
    part(box(0.006, 0.03, 0.72), green, { p: [0.081, 0.1, -0.03] }),
    part(box(0.006, 0.03, 0.72), green, { p: [-0.081, 0.1, -0.03] }),
    decal('lame', 0.2, 0.05, { p: [0.0845, 0.1, -0.05], r: [0, PI / 2, 0] }),
    decal('lame', 0.2, 0.05, { p: [-0.0845, 0.1, -0.05], r: [0, -PI / 2, 0] }),
    ...wheel(-0.5),
    ...wheel(0.47),
    // parafango posteriore con fanalino
    part(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 12, 1, true, -0.2, PI * 0.75), green, { p: [0, 0.1, -0.5], r: [0, 0, PI / 2] }),
    part(rbox(0.04, 0.015, 0.02, 0.005, 1), 0xff3030, { p: [0, 0.2, -0.6] }),
    // forcella
    part(box(0.012, 0.18, 0.02), 0x50565d, { p: [0.035, 0.18, 0.46], r: [0.2, 0, 0] }),
    part(box(0.012, 0.18, 0.02), 0x50565d, { p: [-0.035, 0.18, 0.46], r: [0.2, 0, 0] }),
    part(rbox(0.08, 0.05, 0.06, 0.015, 1), dark, { p: [0, 0.14, 0.38] }), // snodo di chiusura
  ];
  // piantone, manubrio, display, faro, campanello, QR
  const stem: Parts = [
    part(cyl(0.024, 0.026, 0.95, 14), green, { p: [0, 0.475, 0] }),
    decal('lame', 0.36, 0.09, { p: [0, 0.5, 0.0262], r: [0, 0, PI / 2] }),
    decal('lame_qr', 0.045, 0.045, { p: [0, 0.78, 0.0255] }),
    part(cyl(0.017, 0.017, 0.48, 10), dark, { p: [0, 0.96, 0], r: [0, 0, PI / 2] }),
    part(cyl(0.021, 0.021, 0.11, 10), RUBBER, { p: [0.19, 0.96, 0], r: [0, 0, PI / 2] }),
    part(cyl(0.021, 0.021, 0.11, 10), RUBBER, { p: [-0.19, 0.96, 0], r: [0, 0, PI / 2] }),
    part(rbox(0.1, 0.025, 0.065, 0.01, 1), 0x1b1e22, { p: [0, 0.975, 0.01] }),
    part(new THREE.PlaneGeometry(0.06, 0.035), 0x5fffa0, { p: [0, 0.9885, 0.012], r: [-PI / 2, 0, 0] }),
    part(cyl(0.028, 0.024, 0.03, 12), 0xfff4c4, { p: [0, 0.88, 0.035], r: [PI / 2, 0, 0] }),
    part(sphere(0.015, 10, 6), CHROME, { p: [-0.1, 0.985, 0], s: [1, 0.6, 1] }),
    part(box(0.09, 0.008, 0.012), 0x9aa1a8, { p: [0.15, 0.95, 0.035], r: [0, -0.1, 0] }),
  ];
  T(stem, { p: [0, 0.16, 0.42], r: [-0.12, 0, 0] });
  parts.push(...stem);
  parts.push(part(box(0.01, 0.008, 0.16), 0x50565d, { p: [-0.09, 0.07, -0.1], r: [0, 0.25, 0.3] })); // cavalletto
  parts.push(...rust(0.02, 231, { p: [0.0846, 0.11, 0.2], r: [0, PI / 2, 0] }));
  void R0;
  // caduto sul fianco
  return finish(T(parts, { r: [0, 0, PI / 2 - 0.22] }), 23, { dirt: 0.3, ao: 0.2 });
}

// ---------------------------------------------------------------- tier 4
function mFrigo(): G {
  const W = 0.6, H = 1.52, D = 0.6;
  const mint = 0x9fd8c4, mintD = 0x8ccab5;
  const R0 = rng(24);
  const parts: Parts = [
    part(rbox(W, H, D, 0.09, 3), mint, { p: [0, H / 2 + 0.06, 0] }),
    // fronte scuro (cavità + fughe tra le porte)
    part(new THREE.PlaneGeometry(W - 0.06, H - 0.08), 0x22282c, { p: [0, H / 2 + 0.06, D / 2 + 0.001] }),
    // zoccolo con griglia
    part(rbox(W - 0.04, 0.07, 0.04, 0.012, 1), 0x3a4046, { p: [0, 0.095, D / 2 + 0.02] }),
  ];
  for (let i = 0; i < 4; i++) parts.push(part(box(W - 0.12, 0.006, 0.006), 0x22282c, { p: [0, 0.075 + i * 0.013, D / 2 + 0.041] }));
  // piedini cromati
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(cyl(0.025, 0.03, 0.06, 10), CHROME, { p: [sx * (W / 2 - 0.07), 0.03, sz * (D / 2 - 0.07)] }));
  // porta del freezer
  const fz: Parts = [
    part(rbox(W - 0.01, 0.36, 0.07, 0.05, 2), mint, { p: [0, 0, 0.035] }),
    part(rbox(0.21, 0.08, 0.012, 0.01, 1), CHROME, { p: [0, -0.02, 0.07] }),
    decal('smog', 0.19, 0.071, { p: [0, -0.02, 0.0765] }),
    part(rbox(0.035, 0.03, 0.03, 0.01, 1), CHROME, { p: [-W / 2 + 0.06, -0.14, 0.08] }),
    part(rbox(0.035, 0.03, 0.03, 0.01, 1), CHROME, { p: [-W / 2 + 0.06, 0.1, 0.08] }),
    part(rbox(0.03, 0.27, 0.025, 0.012, 1), CHROME, { p: [-W / 2 + 0.06, -0.02, 0.1] }),
  ];
  T(fz, { p: [0, H - 0.13, D / 2] });
  // porta grande, socchiusa (cerniera a destra), con un'ammaccatura
  const main: Parts = [
    part(rbox(W - 0.01, 1.08, 0.07, 0.05, 3), mint, { p: [-(W - 0.01) / 2, 0, 0.035] }),
    // fascia cromata in basso e ruggine che sale dal bordo
    part(rbox(W - 0.08, 0.03, 0.01, 0.008, 1), CHROME, { p: [-(W - 0.01) / 2, -0.47, 0.073] }),
    ...rust(0.04, 247, { p: [-0.12, -0.4, 0.0712], r: [0, 0, 0.3] }),
    ...rust(0.025, 248, { p: [-0.48, -0.3, 0.0712], r: [0, 0, 1.3] }),
    ...rust(0.02, 249, { p: [-0.3, 0.33, 0.0712], r: [0, 0, 2.3] }),
    part(rbox(0.035, 0.03, 0.03, 0.01, 1), CHROME, { p: [-W + 0.065, 0.42, 0.08] }),
    part(rbox(0.035, 0.03, 0.03, 0.01, 1), CHROME, { p: [-W + 0.065, 0.06, 0.08] }),
    part(rbox(0.03, 0.42, 0.025, 0.012, 1), CHROME, { p: [-W + 0.065, 0.24, 0.1] }),
    // calamita a forma di fragola e post-it
    part(sphere(0.025, 10, 8), 0xe0352d, { p: [-0.22, -0.05, 0.075], s: [1, 1.2, 0.6] }),
    part(new THREE.PlaneGeometry(0.08, 0.08), 0xfff27a, { p: [-0.35, 0.18, 0.0715], r: [0, 0, 0.12] }),
  ];
  warpParts(main, (p) => {
    const e = Math.exp(-((p.x + 0.35) ** 2) / 0.012 - ((p.y + 0.15) ** 2) / 0.015);
    if (p.z > 0.05) p.z -= 0.035 * e;
  }, 40);
  T(main, { p: [W / 2 - 0.005, 0.67, D / 2], r: [0, 0.14, 0] });
  parts.push(...fz, ...main);
  // cerniere
  for (const y of [0.13, 1.21, 1.57]) parts.push(part(rbox(0.04, 0.05, 0.05, 0.01, 1), CHROME, { p: [W / 2 - 0.02, y, D / 2 + 0.03] }));
  // guarnizione visibile nello spiraglio
  parts.push(part(box(0.012, 1.0, 0.01), 0xd9dcd8, { p: [-W / 2 + 0.04, 0.67, D / 2 + 0.008] }));
  // serpentina sul retro
  for (let i = 0; i < 6; i++) parts.push(part(cyl(0.005, 0.005, 1.1, 5), 0x2b2b2b, { p: [-0.2 + i * 0.08, 0.75, -D / 2 - 0.03] }));
  for (let i = 0; i < 8; i++) parts.push(part(cyl(0.004, 0.004, 0.44, 5), 0x2b2b2b, { p: [0, 0.25 + i * 0.14, -D / 2 - 0.035], r: [0, 0, PI / 2] }));
  // ruggine: in basso di più
  for (let i = 0; i < 9; i++) {
    const y = 0.15 + Math.pow(R0(), 2) * 1.2;
    const side = R0();
    if (side < 0.45) parts.push(...rust(0.015 + R0() * 0.03, 240 + i, { p: [W / 2 + 0.0015, y, (R0() - 0.5) * (D - 0.2)], r: [0, PI / 2, R0() * 3] }));
    else if (side < 0.8) parts.push(...rust(0.015 + R0() * 0.03, 240 + i, { p: [-W / 2 - 0.0015, y, (R0() - 0.5) * (D - 0.2)], r: [0, -PI / 2, R0() * 3] }));
    else parts.push(...rust(0.015 + R0() * 0.03, 240 + i, { p: [(R0() - 0.5) * 0.3, H + 0.0615, (R0() - 0.5) * 0.3], r: [-PI / 2, 0, R0() * 3] }));
  }
  void mintD;
  return finish(T(parts, { r: [0, 0, 0.035] }), 24, { dirt: 0.3, ao: 0.3 });
}

function mLavatrice(): G {
  const W = 0.6, H = 0.85, D = 0.56;
  const R0 = rng(25);
  const cy = 0.42;
  const parts: Parts = [
    part(rbox(W, H, D, 0.03, 2), 0xf3f4f5, { p: [0, H / 2, 0] }),
    part(box(W - 0.01, 0.01, D - 0.01), 0xe2e4e7, { p: [0, H + 0.001, 0] }),
    // pannello comandi + cassetto detersivo
    decal('candi_panel', 0.4, 0.1, { p: [0.09, H - 0.065, D / 2 + 0.0012] }),
    part(rbox(0.16, 0.08, 0.02, 0.01, 1), 0xe9ebee, { p: [-0.2, H - 0.065, D / 2 + 0.005] }),
    part(box(0.08, 0.012, 0.01), 0xc5cad0, { p: [-0.2, H - 0.085, D / 2 + 0.016] }),
    part(cyl(0.035, 0.038, 0.03, 18), 0xdfe3e8, { p: [0.09 - 0.2 + 0.72 * 0.4, H - 0.065, D / 2 + 0.015], r: [PI / 2, 0, 0] }),
    part(box(0.008, 0.04, 0.006), 0x1f5fb4, { p: [0.09 - 0.2 + 0.72 * 0.4, H - 0.055, D / 2 + 0.031] }),
    part(box(W - 0.06, 0.004, 0.004), 0xc8ccd2, { p: [0, H - 0.125, D / 2 + 0.001] }),
    // oblò aperto: si vede il cestello
    part(torus(0.19, 0.03, 8, 28), 0x3b4148, { p: [0, cy, D / 2], s: [1, 1, 0.6] }),
    part(new THREE.CircleGeometry(0.18, 24), 0xffffff, { p: [0, cy, D / 2 - 0.01] }, uvOf('drum')),
    part(rbox(W - 0.06, 0.06, 0.02, 0.008, 1), 0xd5d9de, { p: [0, 0.045, D / 2 + 0.002] }),
  ];
  const door: Parts = [
    part(torus(0.2, 0.035, 8, 28), 0xd4dae0, { p: [0.21, 0, 0.03], s: [1, 1, 0.8] }),
    part(new THREE.SphereGeometry(0.3, 18, 4, 0, PI * 2, 0, 0.62), 0x50687a, { p: [0.21, 0, -0.2], r: [PI / 2, 0, 0] }),
    part(rbox(0.05, 0.09, 0.03, 0.012, 1), 0xbfc6cd, { p: [0.42, 0, 0.04] }),
    part(rbox(0.05, 0.08, 0.03, 0.012, 1), 0xa8b0b8, { p: [0, 0.1, 0.0] }),
  ];
  T(door, { p: [-0.21, cy, D / 2 + 0.02], r: [0, -0.9, 0] });
  parts.push(...door);
  // calzino rosso che pende dall'oblò
  parts.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0.02, cy - 0.12, D / 2 - 0.02), new V3(0.05, cy - 0.17, D / 2 + 0.04), new V3(0.06, cy - 0.27, D / 2 + 0.06), new V3(0.09, cy - 0.3, D / 2 + 0.07)]), 14, 0.018, 7), 0xe0584a));
  // piedini, tubo di scarico
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(cyl(0.022, 0.026, 0.02, 8), 0x2b2b2b, { p: [sx * (W / 2 - 0.05), -0.01, sz * (D / 2 - 0.05)] }));
  parts.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0.2, 0.6, -D / 2), new V3(0.25, 0.4, -D / 2 - 0.1), new V3(0.15, 0.05, -D / 2 - 0.2), new V3(-0.2, 0.015, -D / 2 - 0.3)]), 24, 0.014, 7), 0x8a9097));
  // ruggine lungo il fondo
  for (let i = 0; i < 7; i++) {
    const s = R0();
    if (s < 0.5) parts.push(...rust(0.03 + R0() * 0.04, 250 + i, { p: [(R0() - 0.5) * 0.5, 0.05 + R0() * 0.12, D / 2 + 0.0015], r: [0, 0, R0() * 3] }));
    else parts.push(...rust(0.03 + R0() * 0.04, 250 + i, { p: [W / 2 + 0.0015, 0.06 + R0() * 0.3, (R0() - 0.5) * 0.4], r: [0, PI / 2, R0() * 3] }));
  }
  warpParts(parts, (p) => {
    const e = Math.exp(-((p.y - 0.6) ** 2) / 0.02 - ((p.z + 0.05) ** 2) / 0.02);
    if (p.x > 0.25) p.x -= 0.03 * e;
  }, 35);
  return finish(T(parts, { p: [0, 0.02, 0], r: [0.03, 0, -0.025] }), 25, { dirt: 0.3, ao: 0.3 });
}

function mTv(): G {
  const W = 1.23, H = 0.71;
  const parts: Parts = [
    part(rbox(W, H, 0.035, 0.008, 1), 0x1b1d20),
    decal('tv_screen', W - 0.03, H - 0.04, { p: [0, 0.006, 0.0178] }),
    decal('tv_logo', 0.12, 0.015, { p: [0, -H / 2 + 0.0075, 0.0177] }),
    part(rbox(0.9, 0.46, 0.05, 0.02, 2), 0x2d3035, { p: [0, -0.04, -0.035] }),
  ];
  for (let i = 0; i < 8; i++) parts.push(part(box(0.16, 0.008, 0.004), 0x15171a, { p: [-0.3 + (i % 2) * 0.6, 0.06 + Math.floor(i / 2) * 0.025, -0.061] }));
  for (let i = 0; i < 4; i++) parts.push(part(box(0.03, 0.012, 0.01), 0x0f1012, { p: [0.3 + i * 0.04, -0.2, -0.062] }));
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) parts.push(part(cyl(0.008, 0.008, 0.004, 8), 0x0f1012, { p: [sx * 0.1, -0.04 + sy * 0.1, -0.061], r: [PI / 2, 0, 0] }));
  // cavo che scappa via
  parts.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(0.35, -0.18, -0.06), new V3(0.5, -0.3, -0.1), new V3(0.75, -0.42, -0.08), new V3(0.95, -0.38, -0.06)]), 20, 0.006, 6), 0x15171a));
  // giace a faccia in su, appoggiato sul retro
  T(parts, { r: [-PI / 2, 0, 0] });
  // piede staccato, lì accanto
  const foot: Parts = [
    part(rbox(0.04, 0.02, 0.3, 0.008, 1), 0x9aa1a8, { r: [0, 0.4, 0] }),
    part(rbox(0.04, 0.02, 0.3, 0.008, 1), 0x9aa1a8, { r: [0, -0.4, 0] }),
    part(rbox(0.06, 0.12, 0.04, 0.01, 1), 0x9aa1a8, { p: [0, 0.06, -0.12] }),
  ];
  T(foot, { p: [0.72, -0.07, -0.25], r: [0, 0.8, 0] });
  parts.push(...foot);
  return finish(T(parts, { r: [0, 0, 0.025] }), 26, { dirt: 0.2, ao: 0.15 });
}

function mDivano(): G {
  const fab = 0xd9773a, fabD = 0xb8602b;
  const R0 = rng(27);
  const parts: Parts = [
    part(puff(rbox(1.96, 0.24, 0.86, 0.06, 2), 1.96, 0.24, 0.86, 0.02), fabD, { p: [0, 0.2, 0] }),
    part(puff(rbox(1.6, 0.52, 0.2, 0.08, 2), 1.6, 0.52, 0.2, 0.05), fabD, { p: [0, 0.5, -0.33] }),
  ];
  for (const sx of [-1, 1]) parts.push(part(puff(rbox(0.2, 0.46, 0.86, 0.08, 2), 0.2, 0.46, 0.86, 0.06), fab, { p: [sx * 0.88, 0.43, 0] }));
  for (let i = 0; i < 3; i++) {
    const x = -0.52 + i * 0.52;
    parts.push(part(puff(rbox(0.5, 0.42, 0.17, 0.08, 2), 0.5, 0.42, 0.17, 0.08), fab, { p: [x, 0.66, -0.22], r: [-0.15, 0, (R0() - 0.5) * 0.06] }));
    if (i !== 2) parts.push(part(puff(rbox(0.5, 0.15, 0.6, 0.06, 2), 0.5, 0.15, 0.6, 0.06), fab, { p: [x, 0.39, 0.08], r: [0, (R0() - 0.5) * 0.06, 0] }));
  }
  // il terzo cuscino è caduto per terra davanti
  parts.push(part(puff(rbox(0.5, 0.15, 0.6, 0.06, 2), 0.5, 0.15, 0.6, 0.06), fab, { p: [0.75, 0.075, 0.75], r: [0.05, 0.6, 0.12] }));
  // nel posto vuoto: molla che salta fuori e gommapiuma
  const helix: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = i * 0.6;
    helix.push(new V3(0.52 + Math.cos(a) * 0.04 + i * 0.002, 0.32 + i * 0.0055, 0.05 + Math.sin(a) * 0.04));
  }
  parts.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 60, 0.005, 5), 0xb9c0c7));
  parts.push(part(sphere(0.12, 10, 6), 0xf2d27a, { p: [0.45, 0.31, 0.15], s: [1.4, 0.25, 1] }));
  // strappo sul bracciolo con la gommapiuma
  parts.push(part(sphere(0.06, 8, 6), 0xf2d27a, { p: [0.99, 0.5, 0.15], s: [0.3, 1, 1.4] }));
  // macchie
  for (let i = 0; i < 4; i++) parts.push(spot(0.05 + R0() * 0.05, 270 + i, 0x7a4320, { p: [-0.6 + R0() * 0.7, 0.475, 0.0 + R0() * 0.25], r: [-PI / 2, 0, R0() * 3] }));
  // gambe di legno
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(cyl(0.03, 0.022, 0.08, 10), 0x8a5a32, { p: [sx * 0.9, 0.04, sz * 0.36] }));
  // cartellino IKAE
  parts.push(decal('ikae', 0.06, 0.09, { p: [-0.75, 0.05, 0.442], r: [0, 0, 0.25] }));
  return finish(T(parts, { r: [0, 0, 0.02] }), 27, { dirt: 0.3, ao: 0.3 });
}

function mDistributore(): G {
  const W = 0.9, H = 1.8, D = 0.78;
  const red = 0xd8202a;
  const R0 = rng(28);
  const gx0 = -0.42, gx1 = 0.17, gy0 = 0.42, gy1 = 1.6;
  const fd = 0.14; // profondità della vetrina
  const fz = D / 2 - fd / 2;
  const parts: Parts = [
    // corpo arretrato + cornici davanti: la vetrina è un vano vero
    part(rbox(W, H, D - fd, 0.04, 2), red, { p: [0, H / 2 + 0.05, -fd / 2] }),
    part(rbox(0.45 - gx1, H, fd, 0.02, 1), red, { p: [(gx1 + 0.45) / 2, H / 2 + 0.05, fz] }),
    part(box(0.035, H - 0.02, fd), red, { p: [-W / 2 + 0.0175, H / 2 + 0.05, fz] }),
    part(box(gx1 + 0.45, H + 0.05 - gy1 - 0.0, fd), red, { p: [(gx1 - 0.45) / 2, (gy1 + H + 0.05) / 2, fz] }),
    part(box(gx1 + 0.45, gy0 - 0.05, fd), red, { p: [(gx1 - 0.45) / 2, (gy0 + 0.05) / 2, fz] }),
    part(rbox(W - 0.06, 0.05, D - 0.06, 0.01, 1), 0x2a2d31, { p: [0, 0.025, 0] }),
    decal('vend_head', 0.84, 0.21, { p: [0, H - 0.07, D / 2 + 0.0012] }),
    decal('vend_side', D - 0.1, (D - 0.1) * 2, { p: [W / 2 + 0.0012, H / 2 + 0.12, 0], r: [0, PI / 2, 0] }),
    decal('vend_side', D - 0.1, (D - 0.1) * 2, { p: [-W / 2 - 0.0012, H / 2 + 0.12, 0], r: [0, -PI / 2, 0] }),
    decal('vend_front', 0.23, 0.92, { p: [0.31, 1.06, D / 2 + 0.0012] }),
  ];
  // vetrina: fondo illuminato, ripiani, bottiglie
  const gw = gx1 - gx0, gh = gy1 - gy0, gcx = (gx0 + gx1) / 2, gcy = (gy0 + gy1) / 2;
  parts.push(part(new THREE.PlaneGeometry(gw + 0.04, gh + 0.04, 1, 4), 0xfff0d6, { p: [gcx, gcy, D / 2 - fd + 0.002] }));
  paint(parts[parts.length - 1], (p) => (p.y > gy1 - 0.1 ? 0xffffff : p.y < gy0 + 0.2 ? 0xf0c8a0 : 0xffeacc));
  const bprof: [number, number][] = [[0, 0], [0.028, 0.002], [0.03, 0.02], [0.027, 0.06], [0.03, 0.1], [0.03, 0.13], [0.013, 0.19], [0.013, 0.21], [0.0001, 0.215]];
  const bottleG = L(bprof, 8);
  const rows = 4, cols = 5;
  for (let rI = 0; rI < rows; rI++) {
    const y = gy0 + 0.04 + rI * (gh / rows);
    parts.push(part(box(gw, 0.012, 0.11), 0xb8c0c8, { p: [gcx, y - 0.006, D / 2 - 0.065] }));
    for (let c = 0; c < cols; c++) {
      if ((rI === 1 && c === 3) || (rI === 3 && c === 0)) continue;
      const b = part(bottleG, 0x3b1a12, { p: [gx0 + 0.06 + c * (gw - 0.12) / (cols - 1), y, D / 2 - 0.07], r: [0, R0(), 0] });
      paint(b, (p) => {
        const ly = p.y - y;
        return ly > 0.2 ? 0xe01b24 : ly > 0.07 && ly < 0.12 ? (rI % 2 ? 0xe01b24 : 0xf2f2f2) : 0x3b1a12;
      });
      parts.push(b);
    }
  }
  // vetro: cornice + riflessi
  parts.push(part(rbox(gw + 0.06, 0.04, 0.03, 0.01, 1), 0x30343a, { p: [gcx, gy1 + 0.02, D / 2] }));
  parts.push(part(rbox(gw + 0.06, 0.04, 0.03, 0.01, 1), 0x30343a, { p: [gcx, gy0 - 0.02, D / 2] }));
  parts.push(part(rbox(0.04, gh, 0.03, 0.01, 1), 0x30343a, { p: [gx0 - 0.01, gcy, D / 2] }));
  parts.push(part(rbox(0.04, gh, 0.03, 0.01, 1), 0x30343a, { p: [gx1 + 0.01, gcy, D / 2] }));
  for (const [x, w] of [[-0.25, 0.025], [-0.19, 0.01]] as const)
    parts.push(part(new THREE.PlaneGeometry(w, gh * 0.85), 0xdcebf5, { p: [x, gcy, D / 2 + 0.002], r: [0, 0, -0.3] }));
  // fessura monete, banconote, leva resto, vano di ritiro
  parts.push(part(rbox(0.07, 0.1, 0.03, 0.008, 1), 0xc9ced4, { p: [0.31, 0.5, D / 2 + 0.012] }));
  parts.push(part(box(0.006, 0.04, 0.01), 0x111111, { p: [0.31, 0.51, D / 2 + 0.026] }));
  parts.push(part(rbox(0.14, 0.035, 0.03, 0.008, 1), 0x30343a, { p: [0.31, 0.4, D / 2 + 0.01] }));
  parts.push(part(box(0.1, 0.006, 0.01), 0x111111, { p: [0.31, 0.4, D / 2 + 0.025] }));
  parts.push(part(rbox(0.03, 0.05, 0.03, 0.01, 1), CHROME, { p: [0.31, 0.3, D / 2 + 0.012] }));
  parts.push(part(rbox(0.52, 0.22, 0.04, 0.02, 1), 0x2a2d31, { p: [-0.12, 0.2, D / 2] }));
  parts.push(part(rbox(0.46, 0.16, 0.02, 0.01, 1), 0x15171a, { p: [-0.12, 0.2, D / 2 + 0.018], r: [-0.25, 0, 0] }));
  // un'ammaccatura da calcio sul fianco
  warpParts(parts, (p) => {
    const e = Math.exp(-((p.y - 0.5) ** 2) / 0.02 - ((p.z - 0.1) ** 2) / 0.02);
    if (p.x > 0.35) p.x -= 0.05 * e;
  }, 35);
  return finish(T(parts, { r: [-0.03, 0, 0.03] }), 28, { dirt: 0.3, ao: 0.3 });
}

// ---------------------------------------------------------------- tier 5
function mCassonetto(): G {
  const W = 1.5, H = 1.15, D = 0.98;
  const green = 0x2f7a3f, greenD = 0x255f31;
  const R0 = rng(29);
  const body = warp(rbox(W, H, D, 0.06, 2), (p) => {
    const t = (p.y + H / 2) / H;
    const k = 0.9 + 0.1 * t;
    p.x *= k;
    p.z *= k;
  }, 40);
  const parts: Parts = [
    part(body, green, { p: [0, H / 2 + 0.16, 0] }),
    part(rbox(W + 0.06, 0.07, D + 0.06, 0.02, 1), greenD, { p: [0, H + 0.13, 0] }),
    decal('cassonetto', 1.15, 0.36, { p: [0, 0.82, D / 2 + 0.0015], r: [-Math.atan(0.05 * D / H), 0, 0] }, 0xffffff, 4, 2),
    // catarifrangenti
    part(new THREE.PlaneGeometry(0.1, 0.05), 0xf5f5f5, { p: [-W / 2 + 0.12, 1.2, D / 2 + 0.002] }),
    part(new THREE.PlaneGeometry(0.1, 0.05), 0xe23b30, { p: [W / 2 - 0.12, 1.2, D / 2 + 0.002] }),
    // pedale
    part(rbox(0.4, 0.04, 0.12, 0.01, 1), 0x3a3f44, { p: [0, 0.2, D / 2 + 0.1] }),
    part(box(0.03, 0.03, 0.12), 0x3a3f44, { p: [-0.18, 0.2, D / 2 + 0.03] }),
    part(box(0.03, 0.03, 0.12), 0x3a3f44, { p: [0.18, 0.2, D / 2 + 0.03] }),
  ];
  // perni di aggancio per il camion e maniglioni sui fianchi
  for (const sx of [-1, 1]) {
    parts.push(part(cyl(0.05, 0.05, 0.1, 12), 0x3a3f44, { p: [sx * (W / 2 + 0.03), 1.0, 0], r: [0, 0, PI / 2] }));
    parts.push(part(cyl(0.07, 0.07, 0.03, 12), 0x3a3f44, { p: [sx * (W / 2 + 0.085), 1.0, 0], r: [0, 0, PI / 2] }));
    parts.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(sx * (W / 2 - 0.02), 0.8, -0.3), new V3(sx * (W / 2 + 0.06), 0.8, -0.25), new V3(sx * (W / 2 + 0.06), 0.8, 0.25), new V3(sx * (W / 2 - 0.02), 0.8, 0.3)]), 12, 0.018, 6), 0x3a3f44));
  }
  // ruote piroettanti
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const p: [number, number, number] = [sx * (W / 2 - 0.15), 0.07, sz * (D / 2 - 0.15)];
      parts.push(part(cyl(0.07, 0.07, 0.05, 14), RUBBER, { p, r: [0, 0, PI / 2] }));
      parts.push(part(cyl(0.035, 0.035, 0.056, 10), 0x9aa1a8, { p, r: [0, 0, PI / 2] }));
      parts.push(part(rbox(0.09, 0.08, 0.09, 0.01, 1), 0x3a3f44, { p: [p[0], 0.14, p[2]] }));
    }
  // coperchio bombato, sollevato da un sacco che spunta
  const lidG = warp(rbox(W + 0.08, 0.06, D + 0.08, 0.025, 2), (p) => {
    const nz = (2 * p.z) / (D + 0.08);
    if (p.y > 0) p.y += 0.1 * (1 - nz * nz);
  }, 40);
  const lid: Parts = [part(lidG, greenD, { p: [0, 0.03, (D + 0.08) / 2] }), part(rbox(0.5, 0.05, 0.06, 0.02, 1), 0x3a3f44, { p: [0, 0.02, D + 0.1] })];
  T(lid, { p: [0, H + 0.165, -(D + 0.08) / 2], r: [-0.3, 0, 0] });
  parts.push(...lid);
  parts.push(...T(bag(31, 0.3), { p: [0.15, H - 0.05, 0.2], r: [0.6, 0, 0.3] }));
  // sacchi e lattine abbandonati per terra accanto
  parts.push(...T(bag(32, 0.28), { p: [-0.95, 0, 0.45], r: [0, 0, 0.25] }));
  parts.push(...T(bag(33, 0.24), { p: [0.95, 0, 0.55], r: [0.2, 0.5, -0.2] }));
  parts.push(...T(can({ R: 0.033, H: 0.122, key: 'moca_can', seed: 34, dent: 0.006, seg: 12 }), { p: [0.3, 0.033, 0.85], r: [0, 0.4, PI / 2] }));
  parts.push(...T(can({ R: 0.0265, H: 0.134, key: 'redbue_can', seed: 35, crush: 0.5, seg: 12 }), { p: [-0.4, 0.027, 0.9], r: [0, 1.2, PI / 2] }));
  // graffi, ruggine, adesivi
  for (let i = 0; i < 8; i++) {
    const side = R0();
    if (side < 0.5) parts.push(...rust(0.04 + R0() * 0.06, 290 + i, { p: [(R0() - 0.5) * 1.2, 0.3 + R0() * 0.3, D / 2 - 0.035 + 0.0015], r: [-0.05, 0, R0() * 3] }));
    else parts.push(spot(0.05 + R0() * 0.08, 300 + i, 0x5d6b4a, { p: [W / 2 - 0.05 + 0.002, 0.3 + R0() * 0.8, (R0() - 0.5) * 0.7], r: [0, PI / 2, R0() * 3] }));
  }
  return finish(parts, 29, { dirt: 0.3, ao: 0.3, tint: 0x4d4632 });
}

/** Ruota d'auto con asse lungo x. flat: gomma a terra. */
function carWheel(r: number, w: number, flat = false, hub = 0xb4bac0): Parts {
  const seg = 36;
  const tyre = warp(
    L([[r * 0.66, -w * 0.42], [r * 0.86, -w * 0.5], [r * 0.97, -w * 0.46], [r, -w * 0.32], [r, w * 0.32], [r * 0.97, w * 0.46], [r * 0.86, w * 0.5], [r * 0.66, w * 0.42]], seg),
    (p) => {
      const th = Math.atan2(p.x, p.z), rr = Math.hypot(p.x, p.z);
      if (rr > r * 0.98 && Math.abs(p.y) < w * 0.35) {
        const k = 1 + 0.025 * Math.cos(18 * th);
        p.x *= k;
        p.z *= k;
      }
      if (flat && p.z < -r * 0.82) {
        // gomma a terra: si schiaccia sotto e si allarga
        const d = -r * 0.82 - p.z;
        p.z = -r * 0.82;
        p.y *= 1 + d * 2.5;
      }
    },
    40,
  );
  const parts: Parts = [
    part(tyre, RUBBER),
    part(cyl(r * 0.66, r * 0.66, w * 0.7, 18), hub),
    part(crease(L([[0, w * 0.4], [r * 0.25, w * 0.39], [r * 0.5, w * 0.37], [r * 0.6, w * 0.35]], 18), 40), 0xd5dade),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2;
    parts.push(part(cyl(r * 0.05, r * 0.05, 0.02, 6), 0x5a6067, { p: [Math.sin(a) * r * 0.32, w * 0.41, Math.cos(a) * r * 0.32] }));
  }
  // asse y → x (lato esterno +x)
  return T(parts, { r: [0, 0, -PI / 2] });
}

function mAuto(): G {
  const red = 0xd2453a, black = 0x232528, glassC = GLASS_D;
  const R0 = rng(36);
  const W = 1.54, Lh = 3.56;
  const wheelR = 0.28, wy = wheelR, wz = 1.15;
  const parts: Parts = [];
  // scocca bassa: muso, coda e pianale; il vano porta anteriore sinistra è aperto
  const lowY = 0.3, lowH = 0.5;
  parts.push(part(rbox(W, lowH, 0.95, 0.08, 2), red, { p: [0, lowY + lowH / 2, 1.3] }));
  parts.push(part(rbox(W, lowH, 1.75, 0.08, 2), red, { p: [0, lowY + lowH / 2, -0.9] }));
  parts.push(part(box(W - 0.06, 0.08, 0.9), 0x3a3c40, { p: [0, lowY + 0.04, 0.38] })); // pianale
  parts.push(part(rbox(0.07, lowH, 0.86, 0.03, 1), red, { p: [W / 2 - 0.035, lowY + lowH / 2, 0.38] })); // porta destra
  parts.push(part(rbox(0.08, 0.1, 0.86, 0.03, 1), red, { p: [-W / 2 + 0.04, lowY + 0.05, 0.38] })); // sottoporta sinistro
  // cofano
  parts.push(part(rbox(W - 0.04, 0.1, 0.92, 0.05, 2), red, { p: [0, lowY + lowH + 0.02, 1.3], r: [0.06, 0, 0] }));
  // abitacolo: interni visibili dalla porta mancante
  parts.push(part(rbox(0.5, 0.12, 0.5, 0.04, 1), 0x6d6f73, { p: [-0.33, lowY + 0.2, 0.25] }));
  parts.push(part(rbox(0.5, 0.55, 0.12, 0.05, 1), 0x6d6f73, { p: [-0.33, lowY + 0.5, 0.0], r: [-0.18, 0, 0] }));
  parts.push(part(rbox(0.48, 0.12, 0.45, 0.04, 1), 0x6d6f73, { p: [0.33, lowY + 0.2, 0.25] }));
  parts.push(part(rbox(0.48, 0.55, 0.12, 0.05, 1), 0x6d6f73, { p: [0.33, lowY + 0.5, 0.0], r: [-0.18, 0, 0] }));
  parts.push(part(rbox(W - 0.1, 0.2, 0.3, 0.05, 1), 0x2a2c30, { p: [0, lowY + lowH + 0.05, 0.78] }));
  parts.push(part(torus(0.17, 0.018, 6, 18), 0x1b1c1f, { p: [-0.33, lowY + lowH + 0.17, 0.62], r: [-0.5, 0, 0] }));
  parts.push(part(cyl(0.02, 0.02, 0.2, 6), 0x1b1c1f, { p: [-0.33, lowY + lowH + 0.1, 0.7], r: [-0.5 + PI / 2, 0, 0] }));
  // serra: tetto, montanti, vetri
  const roofY = 1.5;
  parts.push(part(rbox(W - 0.12, 0.07, 2.25, 0.035, 2), red, { p: [0, roofY, -0.55] }));
  for (const sx of [-1, 1]) parts.push(part(rbox(0.04, 0.04, 2.1, 0.015, 1), black, { p: [sx * 0.55, roofY + 0.055, -0.55] }));
  const winY0 = lowY + lowH, winY1 = roofY - 0.035;
  const winH = winY1 - winY0, winC = (winY0 + winY1) / 2;
  // parabrezza inclinato
  const wsAng = 0.42;
  parts.push(part(new THREE.PlaneGeometry(W - 0.16, winH / Math.cos(wsAng), 1, 3), glassC, { p: [0, winC, 0.73 + 0.0], r: [-wsAng, 0, 0] }));
  for (const sx of [-1, 1]) parts.push(part(box(0.06, winH / Math.cos(wsAng) + 0.02, 0.05), red, { p: [sx * (W / 2 - 0.09), winC, 0.73], r: [-wsAng, 0, 0] }));
  // montanti B e C, lunotto
  for (const sx of [-1, 1]) {
    parts.push(part(box(0.07, winH, 0.1), red, { p: [sx * (W / 2 - 0.09), winC, -0.06] }));
    parts.push(part(box(0.07, winH, 0.12), red, { p: [sx * (W / 2 - 0.09), winC, -1.6] }));
    // vetri laterali posteriori
    parts.push(part(new THREE.PlaneGeometry(1.44, winH - 0.02), glassC, { p: [sx * (W / 2 - 0.07), winC, -0.83], r: [0, (sx * PI) / 2, 0] }));
  }
  // vetro anteriore destro (il sinistro non c'è più)
  parts.push(part(new THREE.PlaneGeometry(0.55, winH - 0.02), glassC, { p: [W / 2 - 0.07, winC, 0.27], r: [0, PI / 2, 0] }));
  parts.push(part(new THREE.PlaneGeometry(W - 0.2, winH - 0.02), glassC, { p: [0, winC, -1.665], r: [0, PI, 0] }));
  parts.push(part(box(W - 0.14, 0.05, 0.08), red, { p: [0, winY1 - 0.01, -1.62] }));
  // riflessi sui vetri
  for (const [x, z, ry] of [[W / 2 - 0.068, -0.6, PI / 2], [-W / 2 + 0.068, -1.0, -PI / 2]] as const)
    parts.push(part(new THREE.PlaneGeometry(0.12, winH * 0.8), 0x9cc3d6, { p: [x + Math.sign(x) * 0.001, winC, z], r: [0, ry, -0.4] }));
  // paraurti, fascia laterale, passaruota
  parts.push(part(rbox(W + 0.04, 0.2, 0.16, 0.05, 1), black, { p: [0, lowY + 0.08, Lh / 2 - 0.03] }));
  parts.push(part(rbox(W + 0.04, 0.2, 0.16, 0.05, 1), black, { p: [0, lowY + 0.08, -Lh / 2 + 0.06] }));
  for (const sx of [-1, 1]) {
    parts.push(part(rbox(0.03, 0.12, 2.0, 0.012, 1), black, { p: [sx * (W / 2 + 0.01), lowY + 0.12, -0.25] }));
    for (const sz of [-1, 1]) parts.push(part(torus(0.34, 0.05, 6, 14, PI), black, { p: [sx * (W / 2 + 0.005), wy, sz * wz], r: [0, PI / 2, 0], s: [1, 1, 1.4] }));
  }
  // fari e mascherina col marchio
  for (const sx of [-1, 1]) {
    parts.push(part(rbox(0.26, 0.15, 0.04, 0.02, 1), 0xd0d4d8, { p: [sx * 0.52, lowY + lowH - 0.08, Lh / 2 - 0.01] }));
    parts.push(part(rbox(0.22, 0.11, 0.02, 0.02, 1), 0xfff4c8, { p: [sx * 0.52, lowY + lowH - 0.08, Lh / 2 + 0.01] }));
    parts.push(part(rbox(0.12, 0.26, 0.04, 0.015, 1), 0xc4232a, { p: [sx * 0.66, lowY + lowH - 0.02, -Lh / 2 + 0.02] }));
  }
  parts.push(part(rbox(0.7, 0.13, 0.03, 0.02, 1), 0x1a1b1d, { p: [0, lowY + lowH - 0.08, Lh / 2 - 0.005] }));
  for (let i = 0; i < 4; i++) parts.push(part(box(0.62, 0.008, 0.01), 0x3a3c40, { p: [0, lowY + lowH - 0.13 + i * 0.03, Lh / 2 + 0.012] }));
  parts.push(decal('fiot_badge', 0.1, 0.05, { p: [0, lowY + lowH - 0.08, Lh / 2 + 0.02] }));
  parts.push(decal('plate', 0.36, 0.08, { p: [0, lowY + 0.12, Lh / 2 + 0.051] }));
  parts.push(decal('plate', 0.36, 0.08, { p: [0, lowY + 0.32, -Lh / 2 - 0.002], r: [0, PI, 0] }));
  parts.push(decal('pando', 0.3, 0.056, { p: [0.35, lowY + lowH - 0.07, -Lh / 2 - 0.002], r: [0, PI, 0] }));
  parts.push(decal('fiot_badge', 0.08, 0.04, { p: [-0.4, lowY + lowH - 0.07, -Lh / 2 - 0.002], r: [0, PI, 0] }));
  // specchietto destro; quello sinistro penzola
  parts.push(part(rbox(0.06, 0.1, 0.14, 0.02, 1), black, { p: [W / 2 + 0.06, winY0 + 0.08, 0.62] }));
  parts.push(part(rbox(0.06, 0.1, 0.14, 0.02, 1), black, { p: [-W / 2 - 0.04, winY0 - 0.08, 0.66], r: [0.3, 0, 0.9] }));
  // ruote: anteriore sinistra a terra, posteriore destra sparita (mattoni al posto)
  parts.push(...T(carWheel(wheelR, 0.19, true), { p: [-W / 2 + 0.11, wy, wz], s: [-1, 1, 1] }));
  parts.push(...T(carWheel(wheelR, 0.19), { p: [W / 2 - 0.11, wy, wz] }));
  parts.push(...T(carWheel(wheelR, 0.19), { p: [-W / 2 + 0.11, wy, -wz], s: [-1, 1, 1] }));
  parts.push(part(cyl(0.12, 0.12, 0.08, 12), 0x6a4a38, { p: [W / 2 - 0.2, wy, -wz], r: [0, 0, PI / 2] }));
  for (let i = 0; i < 2; i++) parts.push(part(rbox(0.24, 0.07, 0.12, 0.012, 1), 0xa8503a, { p: [W / 2 - 0.22, 0.035 + i * 0.075, -wz + (i ? 0.02 : -0.02)], r: [0, i * 0.2, 0] }));
  // ruggine e ammaccature
  for (let i = 0; i < 10; i++) {
    const sx = R0() < 0.5 ? -1 : 1;
    const z = -1.6 + R0() * 3.2;
    if (Math.abs(z - 0.38) < 0.45 && sx < 0) continue;
    parts.push(...rust(0.05 + R0() * 0.08, 360 + i, { p: [sx * (W / 2 + 0.0015), lowY + 0.08 + R0() * 0.25, z], r: [0, (sx * PI) / 2, R0() * 3] }));
  }
  for (let i = 0; i < 4; i++) parts.push(...rust(0.05 + R0() * 0.07, 380 + i, { p: [(R0() - 0.5) * 1.0, roofY + 0.0365, -1.4 + R0() * 1.6], r: [-PI / 2, 0, R0() * 3] }));
  warpParts(parts, (p) => {
    const e = Math.exp(-((p.z + 0.9) ** 2) / 0.08 - ((p.y - 0.55) ** 2) / 0.04);
    if (p.x > 0.6) p.x -= 0.08 * e;
    const f = Math.exp(-(p.x ** 2) / 0.2 - ((p.z - 1.7) ** 2) / 0.05);
    if (p.z > 1.55 && p.y > 0.5) p.z -= 0.06 * f;
  }, 35);
  // inclinata sulla gomma a terra
  return finish(T(parts, { r: [-0.015, 0, 0.035] }), 36, { dirt: 0.3, ao: 0.3 });
}

function mFurgone(): G {
  const yel = 0xf6c400, black = 0x232528;
  const R0 = rng(37);
  const W = 2.0, Lh = 5.3;
  const wheelR = 0.34, wy = wheelR;
  const parts: Parts = [];
  const y0 = 0.42, boxH = 2.0;
  // cassone
  const cargo = puff(rbox(W, boxH, 3.9, 0.1, 2), W, boxH, 3.9, 0.006);
  parts.push(part(cargo, yel, { p: [0, y0 + boxH / 2, -0.7] }));
  // cabina: muso e parabrezza inclinato
  parts.push(part(rbox(W - 0.04, 0.9, 1.3, 0.18, 2), yel, { p: [0, y0 + 0.45, 1.85] }));
  parts.push(part(rbox(W - 0.06, 0.2, 0.7, 0.08, 2), yel, { p: [0, y0 + 0.95, 2.05], r: [0.25, 0, 0] }));
  const wsH = 1.05;
  parts.push(part(new THREE.PlaneGeometry(W - 0.2, wsH, 1, 2), GLASS_D, { p: [0, y0 + 1.42, 1.53], r: [-0.55, 0, 0] }));
  parts.push(part(rbox(W - 0.06, 0.95, 0.4, 0.08, 2), yel, { p: [0, y0 + 1.5, 1.35] }));
  for (const sx of [-1, 1]) {
    parts.push(part(new THREE.PlaneGeometry(0.6, 0.6), GLASS_D, { p: [sx * (W / 2 - 0.025), y0 + 1.35, 1.6], r: [0, (sx * PI) / 2, 0] }));
    parts.push(part(box(0.05, 1.08, 0.08), yel, { p: [sx * (W / 2 - 0.08), y0 + 1.42, 1.53], r: [-0.55, 0, 0] }));
  }
  // fiancate DHM
  for (const sx of [-1, 1]) parts.push(decal('dhm', 3.4, 1.275, { p: [sx * (W / 2 + 0.002), y0 + 1.05, -0.95], r: [0, (sx * PI) / 2, 0] }, 0xffffff, 6, 2));
  // porta scorrevole aperta sul lato destro: vano scuro + pacchi, porta spostata indietro
  parts.push(part(new THREE.PlaneGeometry(0.5, 1.7), 0x17191c, { p: [W / 2 + 0.004, y0 + 0.92, 1.0], r: [0, PI / 2, 0] }));
  parts.push(part(rbox(0.06, 1.72, 0.56, 0.03, 1), yel, { p: [W / 2 + 0.05, y0 + 0.92, 0.5] }));
  parts.push(part(rbox(0.03, 0.06, 0.16, 0.01, 1), black, { p: [W / 2 + 0.09, y0 + 0.9, 0.32] }));
  for (let i = 0; i < 3; i++) {
    const s = 0.26 + R0() * 0.1;
    parts.push(part(rbox(s, s * 0.7, s * 0.9, 0.01, 1), CARD, { p: [W / 2 - 0.2, y0 + 0.1 + i * 0.3 + s * 0.35, 1.0 + (i % 2 ? 0.05 : -0.05)], r: [0, R0() * 0.5, 0] }));
  }
  // un pacco caduto fuori
  parts.push(part(rbox(0.4, 0.28, 0.35, 0.01, 1), CARD, { p: [W / 2 + 0.45, 0.14, 0.9], r: [0, 0.7, 0] }));
  parts.push(decal('amz_tape', 0.42, 0.05, { p: [W / 2 + 0.45, 0.2815, 0.9], r: [-PI / 2, 0, 0.7] }));
  // retro con portelloni
  parts.push(decal('dhm_back', 1.8, 1.8, { p: [0, y0 + 1.0, -Lh / 2 - 0.002], r: [0, PI, 0] }, 0xffffff, 2, 2));
  for (const sx of [-1, 1]) {
    parts.push(part(rbox(0.04, 0.2, 0.06, 0.012, 1), black, { p: [sx * 0.12, y0 + 0.9, -Lh / 2 - 0.02] }));
    parts.push(part(rbox(0.14, 0.4, 0.05, 0.015, 1), 0xc4232a, { p: [sx * (W / 2 - 0.08), y0 + 0.5, -Lh / 2 - 0.0] }));
    for (const y of [0.4, 1.6]) parts.push(part(rbox(0.05, 0.1, 0.06, 0.01, 1), 0x3a3c40, { p: [sx * (W / 2 - 0.02), y0 + y, -Lh / 2 - 0.01] }));
  }
  // paraurti, mascherina, fari, specchi
  parts.push(part(rbox(W + 0.04, 0.24, 0.2, 0.06, 1), black, { p: [0, y0 + 0.05, Lh / 2 - 0.1] }));
  parts.push(part(rbox(W + 0.04, 0.2, 0.18, 0.05, 1), black, { p: [0, y0 + 0.05, -Lh / 2 + 0.05] }));
  parts.push(part(rbox(1.0, 0.3, 0.04, 0.04, 1), 0x1a1b1d, { p: [0, y0 + 0.45, Lh / 2 + 0.01] }));
  for (let i = 0; i < 4; i++) parts.push(part(box(0.9, 0.012, 0.01), 0x3a3c40, { p: [0, y0 + 0.36 + i * 0.06, Lh / 2 + 0.032] }));
  parts.push(decal('fiot_badge', 0.0001 + 0.16, 0.08, { p: [0, y0 + 0.45, Lh / 2 + 0.04] }));
  parts.push(decal('plate', 0.42, 0.092, { p: [0, y0 + 0.05, Lh / 2 + 0.002] }));
  parts.push(decal('plate', 0.42, 0.092, { p: [0, y0 + 0.05, -Lh / 2 - 0.042], r: [0, PI, 0] }));
  for (const sx of [-1, 1]) {
    parts.push(part(rbox(0.3, 0.18, 0.06, 0.04, 1), 0xfff4c8, { p: [sx * 0.72, y0 + 0.5, Lh / 2 - 0.02] }));
    parts.push(part(box(0.25, 0.03, 0.03), black, { p: [sx * (W / 2 + 0.12), y0 + 1.45, 1.55] }));
    parts.push(part(rbox(0.06, 0.3, 0.18, 0.02, 1), black, { p: [sx * (W / 2 + 0.24), y0 + 1.45, 1.5] }));
  }
  // passaruota e ruote (posteriore sinistra a terra)
  const wz = [1.75, -1.85];
  for (const sx of [-1, 1])
    for (const z of wz) {
      parts.push(part(torus(0.4, 0.06, 6, 14, PI), black, { p: [sx * (W / 2 + 0.005), wy, z], r: [0, PI / 2, 0], s: [1, 1, 1.3] }));
      const flat = sx < 0 && z < 0;
      parts.push(...T(carWheel(wheelR, 0.22, flat, 0x8f969d), { p: [sx * (W / 2 - 0.13), wy, z], s: [sx, 1, 1] }));
    }
  // antenna, ruggine, fango
  parts.push(part(cyl(0.008, 0.012, 0.5, 6), black, { p: [0.5, y0 + boxH + 0.25, 0.8], r: [-0.4, 0, 0] }));
  for (let i = 0; i < 10; i++) {
    const sx = R0() < 0.5 ? -1 : 1;
    const z = -2.4 + R0() * 4.6;
    if (sx > 0 && z > 0.2 && z < 1.3) continue;
    parts.push(...rust(0.06 + R0() * 0.1, 400 + i, { p: [sx * (W / 2 + 0.003), y0 + 0.05 + R0() * 0.35, z], r: [0, (sx * PI) / 2, R0() * 3] }));
  }
  for (let i = 0; i < 2; i++) parts.push(spot(0.12 + R0() * 0.12, 420 + i, 0x8a7656, { p: [(R0() - 0.5) * 1.4, y0 + boxH + 0.002, -2.4 + R0() * 3.3], r: [-PI / 2, 0, R0() * 3] }));
  return finish(T(parts, { r: [0, 0, -0.03] }), 37, { dirt: 0.3, ao: 0.3 });
}

// ---------------------------------------------------------------- tier 6
/** Lamiera grecata (trapezi), su un piano XY di larghezza w e altezza h, onde lungo x. */
function corrugated(w: number, h: number, pitch: number, depth: number, segY = 1): G {
  const waves = Math.round(w / pitch);
  const g = new THREE.PlaneGeometry(w, h, waves * 4, segY);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const k = Math.round(((x + w / 2) / w) * waves * 4) % 4;
    pos.setZ(i, k === 1 || k === 2 ? depth : 0);
  }
  return g;
}
function mContainer(): G {
  const Lx = 12.19, W = 2.44, H = 2.59;
  const blue = 0x5fb4d6, frame = 0x3f8fb8, dark = 0x1d2a33;
  const R0 = rng(38);
  const parts: Parts = [];
  // fiancate grecate con la scritta dipinta sopra (uv su tutta la fiancata)
  for (const sz of [-1, 1]) {
    const g = corrugated(Lx - 0.3, H - 0.3, 0.28, 0.05, 2);
    g.translate(0, 0, -0.05);
    const c = crease(g, 30);
    parts.push(part(c, 0xffffff, { p: [0, H / 2, sz * (W / 2 - 0.0)], r: [0, sz > 0 ? 0 : PI, 0] }, uvOf('marsk')));
  }
  // tetto e fronte
  const roof = crease(corrugated(Lx - 0.3, W - 0.2, 0.6, 0.025), 30);
  parts.push(part(roof, blue, { p: [0, H - 0.08, 0], r: [-PI / 2, 0, 0] }));
  const front = crease(corrugated(W - 0.3, H - 0.3, 0.28, 0.04), 30);
  parts.push(part(front, blue, { p: [Lx / 2 - 0.06, H / 2, 0], r: [0, PI / 2, 0] }));
  // porte sul retro (x-)
  const door = crease(corrugated(W / 2 - 0.1, H - 0.34, 0.16, 0.02), 30);
  parts.push(part(door, 0xffffff, { p: [-Lx / 2 + 0.02, H / 2, -W / 4], r: [0, -PI / 2, 0] }, uvOf('marsk_door')));
  parts.push(part(door, blue, { p: [-Lx / 2 + 0.02, H / 2, W / 4], r: [0, -PI / 2, 0] }));
  parts.push(part(box(0.03, H - 0.3, 0.02), dark, { p: [-Lx / 2 + 0.01, H / 2, 0] }));
  for (const z of [-0.95, -0.35, 0.35, 0.95]) {
    parts.push(part(cyl(0.028, 0.028, H - 0.25, 8), 0x8a9aa6, { p: [-Lx / 2 - 0.04, H / 2, z] }));
    for (const y of [0.15, H - 0.15]) parts.push(part(rbox(0.06, 0.08, 0.08, 0.01, 1), 0x6f7f8a, { p: [-Lx / 2 - 0.03, y, z] }));
    parts.push(part(rbox(0.06, 0.05, 0.3, 0.015, 1), 0x6f7f8a, { p: [-Lx / 2 - 0.07, 1.1, z + 0.12] }));
  }
  for (const z of [-W / 2 + 0.08, W / 2 - 0.08]) for (let i = 0; i < 4; i++) parts.push(part(rbox(0.05, 0.12, 0.08, 0.01, 1), frame, { p: [-Lx / 2 - 0.01, 0.4 + i * 0.6, z] }));
  // telaio: montanti, longheroni, blocchi d'angolo con le asole
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(box(0.16, H, 0.16), frame, { p: [sx * (Lx / 2 - 0.08), H / 2, sz * (W / 2 - 0.08)] }));
  for (const sy of [0, 1])
    for (const sz of [-1, 1]) parts.push(part(box(Lx, 0.15, 0.12), sy ? frame : dark, { p: [0, sy ? H - 0.075 : 0.075, sz * (W / 2 - 0.06)] }));
  for (const sx of [-1, 1]) for (const sy of [0, 1]) parts.push(part(box(0.12, 0.15, W), frame, { p: [sx * (Lx / 2 - 0.06), sy ? H - 0.075 : 0.075, 0] }));
  for (const sx of [-1, 1])
    for (const sy of [0, 1])
      for (const sz of [-1, 1]) {
        const p: [number, number, number] = [sx * (Lx / 2 - 0.085), sy ? H - 0.06 : 0.06, sz * (W / 2 - 0.085)];
        parts.push(part(box(0.18, 0.12, 0.18), 0x355f78, { p }));
        parts.push(part(rbox(0.1, 0.05, 0.001, 0.02, 1), 0x0d1216, { p: [p[0], p[1], sz * (W / 2 + 0.006)] }));
        parts.push(part(rbox(0.001, 0.05, 0.1, 0.02, 1), 0x0d1216, { p: [sx * (Lx / 2 + 0.006), p[1], p[2]] }));
      }
  // tasche per il muletto
  for (const sz of [-1, 1]) for (const x of [-1.1, 1.1]) parts.push(part(new THREE.PlaneGeometry(0.35, 0.1), 0x0d1216, { p: [x, 0.075, sz * (W / 2 + 0.001)], r: [0, sz > 0 ? 0 : PI, 0] }));
  // targhetta CSC, prese d'aria
  parts.push(part(new THREE.PlaneGeometry(0.2, 0.12), 0xd9dde0, { p: [-Lx / 2 - 0.001, 0.6, -0.5], r: [0, -PI / 2, 0] }));
  for (const sz of [-1, 1]) parts.push(part(rbox(0.25, 0.12, 0.04, 0.02, 1), frame, { p: [Lx / 2 - 0.5, H - 0.32, sz * (W / 2 + 0.01)] }));
  // ruggine sul tetto
  for (let i = 0; i < 10; i++) parts.push(...rust(0.06 + R0() * 0.12, 440 + i, { p: [(R0() - 0.5) * 10, H - 0.08 + 0.03, (R0() - 0.5) * 1.8], r: [-PI / 2, 0, R0() * 3] }));
  // botte enormi sulle fiancate e sul tetto
  warpParts(parts, (p) => {
    const e1 = Math.exp(-((p.x - 2.5) ** 2) / 0.6 - ((p.y - 1.3) ** 2) / 0.35);
    if (p.z > 0.9) p.z -= 0.22 * e1;
    const e2 = Math.exp(-((p.x + 3.2) ** 2) / 0.4 - ((p.y - 0.9) ** 2) / 0.3);
    if (p.z < -0.9) p.z += 0.16 * e2;
    const e3 = Math.exp(-((p.x - 4.5) ** 2) / 1.2 - (p.z ** 2) / 0.4);
    if (p.y > 2.3) p.y -= 0.18 * e3;
  }, 30);
  return finish(T(parts, { r: [0.0, 0, 0.012] }), 38, { dirt: 0.3, ao: 0.3, tint: 0x6a4a30 });
}

function mInsegna(): G {
  const red = 0xd81d1f, yel = 0xffc72c;
  const R0 = rng(39);
  const poleL = 3.8;
  const sw = 2.4, sh = 1.8, sd = 0.45;
  const parts: Parts = [
    part(cyl(0.16, 0.2, poleL, 16), 0xc9ced3, { p: [0, poleL / 2, 0] }),
    part(cyl(0.21, 0.21, 0.2, 16), 0x9aa1a8, { p: [0, poleL - 0.2, 0] }),
    // cassone dell'insegna con le due facce
    part(rbox(sw + 0.16, sh + 0.16, sd, 0.08, 2), red, { p: [0, poleL + sh / 2 + 0.08, 0] }),
    decal('mcd_sign', sw, sh, { p: [0, poleL + sh / 2 + 0.08, sd / 2 + 0.003] }),
    decal('mcd_sign', sw, sh, { p: [0, poleL + sh / 2 + 0.08, -sd / 2 - 0.003], r: [0, PI, 0] }),
    part(rbox(0.6, 0.3, 0.3, 0.04, 1), 0x9aa1a8, { p: [0, poleL + 0.05, 0] }),
  ];
  // lampadine lungo il bordo (alcune bruciate)
  for (let i = 0; i < 22; i++) {
    const t = i / 22;
    const per = 2 * (sw + sh);
    let d = t * per, x: number, y: number;
    if (d < sw) (x = -sw / 2 + d), (y = sh / 2);
    else if ((d -= sw) < sh) (x = sw / 2), (y = sh / 2 - d);
    else if ((d -= sh) < sw) (x = sw / 2 - d), (y = -sh / 2);
    else (d -= sw), (x = -sw / 2), (y = -sh / 2 + d);
    parts.push(part(sphere(0.045, 8, 6), R0() > 0.25 ? 0xfff3b8 : 0x55504a, { p: [x * 1.02, poleL + sh / 2 + 0.08 + y * 1.03, sd / 2 + 0.03] }));
  }
  // archi gialli 3D sopra il cassone
  const aw = 2.3, ah = 1.25, th = 0.28;
  const s = new THREE.Shape();
  s.moveTo(-aw / 2, 0);
  s.bezierCurveTo(-aw / 2, ah * 1.3, -0.05, ah * 1.3, 0, ah * 0.45);
  s.bezierCurveTo(0.05, ah * 1.3, aw / 2, ah * 1.3, aw / 2, 0);
  s.lineTo(aw / 2 - th, 0);
  s.bezierCurveTo(aw / 2 - th, ah * 1.0, th * 0.5, ah * 1.0, 0, ah * 0.12);
  s.bezierCurveTo(-th * 0.5, ah * 1.0, -aw / 2 + th, ah * 1.0, -aw / 2 + th, 0);
  s.closePath();
  parts.push(
    part(new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 14 }), yel, {
      p: [0, poleL + sh + 0.16, -0.11],
    }),
  );
  // zoccolo di cemento strappato via con i ferri
  const chunk = warp(new THREE.IcosahedronGeometry(0.55, 1), (p) => {
    const k = 0.8 + noise3(p.x * 3, p.y * 3, p.z * 3, 40) * 0.45;
    p.multiplyScalar(k);
    p.y *= 0.75;
  }, 30);
  parts.push(part(chunk, 0x9b9b95, { p: [0, 0.1, 0] }));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2 + 0.3;
    parts.push(
      part(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new V3(Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3), new V3(Math.sin(a) * 0.4, -0.35, Math.cos(a) * 0.4), new V3(Math.sin(a + 0.4) * 0.6, -0.6 - R0() * 0.2, Math.cos(a + 0.4) * 0.6)]), 8, 0.02, 5),
        0x7a4a2e,
      ),
    );
  }
  // ruggine sul palo
  for (let i = 0; i < 4; i++) {
    const a = R0() * PI * 2, y = 0.6 + R0() * 2.8;
    parts.push(...rust(0.08 + R0() * 0.08, 460 + i, { p: [Math.sin(a) * 0.185, y, Math.cos(a) * 0.185], r: [0, a, 0] }));
  }
  // crollata a terra: la faccia guarda il cielo, il palo appoggia sullo zoccolo
  return finish(T(parts, { r: [-PI / 2 + 0.06, 0.3, 0] }), 39, { dirt: 0.3, ao: 0.25 });
}

// ---------------------------------------------------------------- registro
const BUILDERS: Record<string, () => G> = {
  lattina: mLattina,
  lattina2: mLattina2,
  bottiglia: mBottiglia,
  bottiglia2: mBottiglia2,
  patatine: mPatatine,
  bicchiere: mBicchiere,
  pizza: mPizza,
  prongles: mProngles,
  nutolla: mNutolla,
  pacco: mPacco,
  sacco: mSacco,
  scarpa: mScarpa,
  gomma: mGomma,
  cassa: mCassa,
  sedia: mSedia,
  microonde: mMicroonde,
  cono: mCono,
  monopattino: mMonopattino,
  frigo: mFrigo,
  lavatrice: mLavatrice,
  tv: mTv,
  divano: mDivano,
  distributore: mDistributore,
  cassonetto: mCassonetto,
  auto: mAuto,
  furgone: mFurgone,
  container: mContainer,
  insegna: mInsegna,
};

const cache = new Map<string, G>();
/** Geometria fusa del rifiuto (cache per id). Id sconosciuto: errore. */
export function trashGeometry(id: string): THREE.BufferGeometry {
  let g = cache.get(id);
  if (!g) {
    const b = BUILDERS[id];
    if (!b) throw new Error(`trash: unknown id "${id}"`);
    g = b();
    cache.set(id, g);
  }
  return g;
}
/** Tutti gli id di data.ts hanno un modello? (per i test/preview) */
export const TRASH_IDS = TRASH.map((t) => t.id);

/** Un solo materiale per tutti i rifiuti: colori per vertice × atlante delle etichette. */
export const trashMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas, roughness: 0.6, metalness: 0 });
