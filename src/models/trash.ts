// Rifiuti instanziati: una BufferGeometry fusa per tipo (colori per vertice + uv nell'atlante delle etichette),
// già nella posa in cui il rifiuto giace a terra. Il gioco aggiunge solo l'imbardata casuale.
// Origine: centro della base, appoggiata a y = 0. Unità: metri.
import * as THREE from 'three';
import { PI, part, bake, flipWinding, rbox, box, cyl, sphere, torus, capsule, cone, lathe, xf, type Xf } from './kit';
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
  const mirror = o.matrix.determinant() < 0;
  for (const g of parts) {
    g.applyMatrix4(o.matrix);
    if (mirror) flipWinding(g);
  }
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

type V3t = [number, number, number];
/** Tubo morbido attraverso dei punti (cavi, manubri, tubi). */
const tb = (pts: V3t[], r: number, seg = 16, rs = 6, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p)), closed), seg, r, rs, closed);
/** Asta dritta da a a b (cilindro orientato). */
function rod(a: V3t, b: V3t, r: number, color: number, seg = 6): G {
  const A = new V3(...a), B = new V3(...b);
  const dir = B.clone().sub(A);
  const len = dir.length();
  dir.normalize();
  const ref = Math.abs(dir.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0);
  const x = new V3().crossVectors(dir, ref).normalize();
  const z = new V3().crossVectors(x, dir);
  const m = new THREE.Matrix4().makeBasis(x, dir, z).setPosition(A.add(B).multiplyScalar(0.5));
  const g = part(cyl(r, r, len, seg), color);
  g.applyMatrix4(m);
  return g;
}
/** Orienta una parte piana (faccia +z, u verso +x) con centro c, asse u e normale n. */
function orient(g: G, c: V3t, u: V3t, n: V3t): G {
  const U = new V3(...u).normalize(), N = new V3(...n).normalize();
  const Vv = new V3().crossVectors(N, U).normalize();
  U.crossVectors(Vv, N).normalize();
  g.applyMatrix4(new THREE.Matrix4().makeBasis(U, Vv, N).setPosition(...c));
  return g;
}
/** Sotto-rettangolo di un'etichetta (i-esima di una griglia nx×ny, riga 0 in alto). */
function subUv(key: string, i: number, nx: number, ny: number): [number, number, number, number] {
  const [u0, v0, u1, v1] = uvOf(key);
  const cx = i % nx, cy = Math.floor(i / nx);
  const du = (u1 - u0) / nx, dv = (v1 - v0) / ny;
  const m = 0.004;
  return [u0 + cx * du + m * du, v1 - (cy + 1) * dv + m * dv, u0 + (cx + 1) * du - m * du, v1 - cy * dv - m * dv];
}
/** Uv di una geometria piana normalizzate 0..1 sul suo rettangolo in xy (ShapeGeometry ha uv = coordinate). */
function uvFit(g: G): G {
  g.computeBoundingBox();
  const bb = g.boundingBox!, uv = g.attributes.uv as THREE.BufferAttribute, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
  return g;
}

/** Copia con le facce girate (per lamine sottili viste dai due lati). */
function backFace(g: G): G {
  const b = g.clone();
  const pos = b.attributes.position as THREE.BufferAttribute, nor = b.attributes.normal as THREE.BufferAttribute;
  for (const a of [pos, nor, b.attributes.color as THREE.BufferAttribute, b.attributes.uv as THREE.BufferAttribute])
    for (let k = 0; k < a.count; k += 3)
      for (let c = 0; c < a.itemSize; c++) {
        const t = a.getComponent(k + 1, c);
        a.setComponent(k + 1, c, a.getComponent(k + 2, c));
        a.setComponent(k + 2, c, t);
      }
  for (let k = 0; k < nor.count; k++) nor.setXYZ(k, -nor.getX(k), -nor.getY(k), -nor.getZ(k));
  return b;
}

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

// ---------------------------------------------------------------- varietà: ingombranti (tier 3)
/** Ruota a raggi da bici, asse x, centro nell'origine. */
function spokedWheel(r: number, tyre: number, n: number, rim: number, hubW = 0.1): Parts {
  const parts: Parts = [
    part(torus(r, tyre, 5, 30), RUBBER, { r: [0, PI / 2, 0] }),
    part(torus(r - tyre - 0.006, 0.009, 4, 30), rim, { r: [0, PI / 2, 0], s: [1, 1, 1.6] }),
    part(cyl(0.022, 0.022, hubW, 10), ALU_D, { r: [0, 0, PI / 2] }),
  ];
  const rr = r - tyre - 0.012;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2, sx = i % 2 ? 1 : -1;
    parts.push(rod([sx * hubW * 0.4, Math.sin(a) * 0.02, Math.cos(a) * 0.02], [0, Math.sin(a + 0.25) * rr, Math.cos(a + 0.25) * rr], 0.0022, 0xc4c9cf, 3));
  }
  return parts;
}

function mBici(): G {
  const cel = 0x7fcfbf, celD = 0x5fb3a3, black = 0x1d1f22;
  const RA: V3t = [0, 0.34, -0.5], FA: V3t = [0, 0.34, 0.53], BB: V3t = [0, 0.27, -0.07], ST: V3t = [0, 0.8, -0.23], HT: V3t = [0, 0.83, 0.33], HB: V3t = [0, 0.68, 0.38];
  const add = (a: V3t, b: V3t): V3t => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const parts: Parts = [
    rod(ST, HT, 0.016, cel, 8),
    rod(BB, HB, 0.021, cel, 8),
    rod(BB, add(ST, [0, 0.04, -0.012]), 0.017, cel, 8),
    rod(add(HB, [0, -0.03, 0.012]), add(HT, [0, 0.05, -0.012]), 0.022, celD, 8),
    // forcella e congiunzioni
    part(tb([add(HB, [0.035, 0, 0]), [0.05, 0.52, 0.47], add(FA, [0.05, 0, 0])], 0.011, 8, 6), cel),
    part(tb([add(HB, [-0.035, 0, 0]), [-0.05, 0.52, 0.47], add(FA, [-0.05, 0, 0])], 0.011, 8, 6), cel),
    part(cyl(0.03, 0.03, 0.08, 12), celD, { p: BB, r: [0, 0, PI / 2] }),
    // reggisella, sella
    rod(ST, [0, 0.93, -0.27], 0.012, ALU, 8),
    part(warp(rbox(0.15, 0.045, 0.27, 0.02, 2), (p) => {
      const k = p.z > 0 ? 1 - 0.62 * (p.z / 0.135) : 1;
      p.x *= k;
      p.y += 0.012 * (p.z / 0.135) ** 2;
    }, 50), black, { p: [0, 0.955, -0.26], r: [0.05, 0, 0] }),
    // attacco manubrio e piega
    rod(add(HT, [0, 0.04, -0.01]), [0, 0.93, 0.37], 0.014, ALU, 8),
    rod([0, 0.93, 0.37], [0, 0.935, 0.45], 0.013, ALU, 8),
    rod([-0.21, 0.935, 0.45], [0.21, 0.935, 0.45], 0.012, black, 8),
  ];
  for (const sx of [-1, 1]) {
    parts.push(part(tb([[sx * 0.21, 0.935, 0.45], [sx * 0.21, 0.945, 0.53], [sx * 0.21, 0.87, 0.57], [sx * 0.21, 0.8, 0.52], [sx * 0.21, 0.8, 0.45]], 0.012, 14, 6), black));
    // leve dei freni
    parts.push(part(rbox(0.03, 0.09, 0.03, 0.01, 1), 0x30343a, { p: [sx * 0.2, 0.9, 0.55], r: [0.4, 0, 0] }));
    // foderi e pendenti
    parts.push(rod(add(BB, [sx * 0.035, 0, 0]), add(RA, [sx * 0.06, 0, 0]), 0.009, cel, 6));
    parts.push(rod(add(ST, [sx * 0.022, -0.03, 0]), add(RA, [sx * 0.06, 0, 0]), 0.008, cel, 6));
    // pedivelle e pedali (sfasate)
    const a = sx > 0 ? 0.7 : 0.7 + PI;
    const pe: V3t = [sx * 0.1, BB[1] - Math.cos(a) * 0.17, BB[2] + Math.sin(a) * 0.17];
    parts.push(rod([sx * 0.09, BB[1], BB[2]], pe, 0.01, ALU, 6));
    parts.push(part(rbox(0.09, 0.02, 0.07, 0.006, 1), 0x2b2b2b, { p: [pe[0] + sx * 0.05, pe[1], pe[2]] }));
  }
  // freni a pinza
  parts.push(part(rbox(0.07, 0.03, 0.03, 0.008, 1), ALU_D, { p: [0, 0.67, 0.43] }));
  parts.push(part(rbox(0.07, 0.03, 0.03, 0.008, 1), ALU_D, { p: [0, 0.7, -0.32] }));
  // corona, pignoni, catena caduta che penzola
  parts.push(part(cyl(0.1, 0.1, 0.006, 28), ALU, { p: [0.07, BB[1], BB[2]], r: [0, 0, PI / 2] }));
  parts.push(part(torus(0.1, 0.006, 4, 28), 0x6a7078, { p: [0.074, BB[1], BB[2]], r: [0, PI / 2, 0] }));
  parts.push(part(cyl(0.05, 0.05, 0.04, 14), 0x8a9097, { p: [0.065, RA[1], RA[2]], r: [0, 0, PI / 2] }));
  parts.push(part(tb([[0.075, BB[1] + 0.1, BB[2]], [0.075, RA[1] + 0.05, RA[2]], [0.075, RA[1] - 0.04, RA[2] - 0.03], [0.08, 0.1, -0.3], [0.08, 0.13, -0.12], [0.075, BB[1] - 0.1, BB[2]]], 0.005, 30, 4, true), 0x3b3d42));
  // borraccia nel portaborraccia
  parts.push(part(capsule(0.035, 0.13, 2), 0xf2f2f2, { p: [0, 0.5, 0.15], r: [-0.81, 0, 0] }));
  parts.push(part(cyl(0.018, 0.022, 0.03, 8), 0x1e8a7a, { p: [0, 0.57, 0.23], r: [-0.81, 0, 0] }));
  // scritta sul tubo obliquo (due lati) e sul tubo orizzontale
  const dU: V3t = [0, HB[1] - BB[1], HB[2] - BB[2]];
  const mid: V3t = [0, (BB[1] + HB[1]) / 2 + 0.03, (BB[2] + HB[2]) / 2 + 0.03];
  parts.push(orient(decal('bianchetti', 0.34, 0.055, {}), [0.0215, mid[1], mid[2]], dU, [1, 0, 0]));
  parts.push(orient(decal('bianchetti', 0.34, 0.055, {}), [-0.0215, mid[1], mid[2]], [0, -dU[1], -dU[2]], [-1, 0, 0]));
  // ruote: la posteriore dritta, l'anteriore a "patatina"
  parts.push(...T(spokedWheel(0.34, 0.016, 16, ALU, 0.12), { p: RA }));
  const fw = spokedWheel(0.34, 0.015, 16, ALU, 0.1);
  warpParts(fw, (p) => {
    const a = Math.atan2(p.y, p.z);
    p.x += 0.07 * Math.sin(2 * a) * (Math.hypot(p.y, p.z) / 0.34);
  }, 50);
  parts.push(...T(fw, { p: FA }));
  // ruggine sui foderi
  parts.push(...rust(0.02, 501, { p: [0.0175, 0.45, -0.15], r: [0, PI / 2, 0] }));
  // sdraiata sul fianco
  return finish(T(parts, { r: [0, 0, PI / 2 - 0.1] }), 501, { dirt: 0.25, ao: 0.2 });
}

function mMaterasso(): G {
  const W = 0.85, H = 0.2, Lm = 1.9;
  const fab = 0xeeeae0;
  const pf = (p: THREE.Vector3) => {
    const nx = (2 * p.x) / W, nz = (2 * p.z) / Lm, ny = (2 * p.y) / H;
    const k = Math.max(0, 1 - nx ** 8) * Math.max(0, 1 - nz ** 8);
    if (ny > 0.5) p.y += 0.03 * k;
    else if (ny < -0.5) p.y -= 0.01 * k;
    // fianchi bombati
    p.x += Math.sign(p.x) * 0.02 * Math.max(0, 1 - ny * ny) * Math.min(1, Math.abs(nx) * 1.2);
    p.z += Math.sign(p.z) * 0.02 * Math.max(0, 1 - ny * ny) * Math.min(1, Math.abs(nz) * 1.2);
  };
  const body = part(warp(new THREE.BoxGeometry(W, H, Lm, 6, 2, 18), pf, 50), fab);
  const top = new THREE.PlaneGeometry(W - 0.03, Lm - 0.03, 6, 18);
  top.rotateX(-PI / 2);
  top.translate(0, H / 2 + 0.002, 0);
  const quilt = part(warp(top, pf, 50), 0xffffff, {}, uvOf('materasso'));
  const parts: Parts = [body, quilt];
  // bordini in alto e in basso
  const rect = (y: number): V3t[] => {
    const a = W / 2 + 0.005, b = Lm / 2 + 0.005, out: V3t[] = [];
    for (const [x, z] of [[a, -b + 0.06], [a, b - 0.06], [a - 0.02, b - 0.02], [a - 0.06, b], [-a + 0.06, b], [-a + 0.02, b - 0.02], [-a, b - 0.06], [-a, -b + 0.06], [-a + 0.02, -b + 0.02], [-a + 0.06, -b], [a - 0.06, -b], [a - 0.02, -b + 0.02]] as const) out.push([x, y, z]);
    return out;
  };
  parts.push(part(tb(rect(H / 2), 0.012, 60, 5, true), 0x6f86a8));
  parts.push(part(tb(rect(-H / 2), 0.012, 60, 5, true), 0x6f86a8));
  // maniglie di stoffa sul fianco lungo
  for (const z of [-0.45, 0.45]) parts.push(part(tb([[W / 2 + 0.01, -0.03, z - 0.08], [W / 2 + 0.05, -0.01, z], [W / 2 + 0.01, -0.03, z + 0.08]], 0.012, 8, 5), 0x6f86a8));
  // etichetta "non rimuovere" che pende
  parts.push(decal('permaflop', 0.1, 0.1, { p: [-W / 2 - 0.03, -0.07, -0.75], r: [0, -PI / 2, 0.15] }));
  // macchie e strappo con la molla che esce
  const R0 = rng(502);
  for (let i = 0; i < 3; i++) parts.push(spot(0.07 + R0() * 0.07, 503 + i, i ? 0xd9c48a : 0xcfb070, { p: [(R0() - 0.5) * 0.4, H / 2 + 0.035, -0.6 + i * 0.45], r: [-PI / 2, 0, R0() * 3] }));
  parts.push(spot(0.07, 510, 0x3b2f25, { p: [0.18, H / 2 + 0.036, 0.25], r: [-PI / 2, 0, 0.4] }));
  parts.push(part(sphere(0.05, 8, 6), 0xf0d68a, { p: [0.18, H / 2 + 0.03, 0.25], s: [1.2, 0.4, 0.8] }));
  const helix: THREE.Vector3[] = [];
  for (let i = 0; i <= 36; i++) {
    const a = i * 0.65;
    helix.push(new V3(0.18 + Math.cos(a) * 0.035 + i * 0.0015, H / 2 - 0.02 + i * 0.006, 0.25 + Math.sin(a) * 0.035));
  }
  parts.push(part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helix), 54, 0.004, 4), 0xb9c0c7));
  // un'estremità piegata all'insù, il centro che si affloscia
  warpParts(parts, (p) => {
    const z0 = 0.35, R = 1.1;
    if (p.z > z0) {
      const th = (p.z - z0) / R, cy = H / 2 + R, d = cy - p.y;
      p.z = z0 + d * Math.sin(th);
      p.y = cy - d * Math.cos(th);
    }
    p.y -= 0.03 * Math.cos((p.z / Lm) * PI) * Math.max(0, 1 - (p.x / W) ** 2);
  }, 50);
  return finish(T(parts, { r: [0, 0, 0.02] }), 502, { dirt: 0.25, ao: 0.25, tint: 0x8a7650 });
}

function mCarrello(): G {
  const wire = 0xb7bec6, blue = 0x1f4fa8;
  const parts: Parts = [];
  // cestello: angoli in basso (b) e in alto (t), dietro (z-) e davanti (z+)
  const yb = 0.5, yt = 1.0;
  const bz0 = -0.28, bz1 = 0.42, tz0 = -0.46, tz1 = 0.46, bx = 0.21, tx = 0.28;
  const P = (sx: number, u: number, v: number): V3t => {
    // u lungo z (0 dietro → 1 davanti), v in altezza
    const zb = bz0 + (bz1 - bz0) * u, zt = tz0 + (tz1 - tz0) * u;
    const x = sx * (bx + (tx - bx) * v);
    return [x, yb + (yt - yb) * v, zb + (zt - zb) * v];
  };
  const R = 0.0045;
  for (const sx of [-1, 1]) {
    for (let i = 0; i <= 9; i++) parts.push(rod(P(sx, i / 9, 0), P(sx, i / 9, 1), R, wire, 4));
    for (let j = 0; j < 5; j++) parts.push(rod(P(sx, 0, j / 4), P(sx, 1, j / 4), R, wire, 4));
  }
  // davanti e dietro (il dietro è la sponda basculante)
  for (const u of [0, 1]) {
    for (let i = 0; i <= 6; i++) {
      const k = -1 + (2 * i) / 6;
      const a = P(1, u, 0), b = P(1, u, 1);
      parts.push(rod([a[0] * k, a[1], a[2]], [b[0] * k, b[1], b[2]], R, wire, 4));
    }
    for (let j = 0; j < 5; j++) {
      const a = P(1, u, j / 4);
      parts.push(rod([-a[0], a[1], a[2]], a, R, wire, 4));
    }
  }
  // fondo
  for (let i = 0; i <= 6; i++) {
    const x = -bx + (2 * bx * i) / 6;
    parts.push(rod([x, yb, bz0], [x, yb, bz1], R, wire, 4));
  }
  for (let j = 1; j < 6; j++) {
    const z = bz0 + ((bz1 - bz0) * j) / 6;
    parts.push(rod([-bx, yb, z], [bx, yb, z], R, wire, 4));
  }
  // bordo superiore spesso
  const c = [P(-1, 0, 1), P(1, 0, 1), P(1, 1, 1), P(-1, 1, 1)];
  for (let i = 0; i < 4; i++) parts.push(rod(c[i], c[(i + 1) % 4], 0.009, wire, 6));
  // telaio: montanti posteriori, base a U, ripiano sotto
  for (const sx of [-1, 1]) {
    parts.push(part(tb([[sx * 0.27, 1.06, -0.56], [sx * 0.26, 0.9, -0.5], [sx * 0.24, 0.5, -0.38], [sx * 0.24, 0.16, -0.34]], 0.012, 12, 6), wire));
    parts.push(rod([sx * 0.24, 0.16, -0.34], [sx * 0.15, 0.13, 0.48], 0.012, wire, 6));
    parts.push(rod([sx * 0.2, 0.3, -0.3], P(sx, 0.4, 0), 0.008, wire, 5));
    parts.push(rod([sx * 0.18, 0.15, 0.35], P(sx, 1, 0), 0.008, wire, 5));
    parts.push(rod([sx * 0.28, 1.0, -0.46], [sx * 0.27, 1.06, -0.56], 0.01, wire, 5));
  }
  parts.push(rod([-0.15, 0.13, 0.48], [0.15, 0.13, 0.48], 0.012, wire, 6));
  for (let i = 0; i < 5; i++) parts.push(rod([-0.2 + i * 0.1, 0.17, -0.3], [-0.12 + i * 0.06, 0.14, 0.44], 0.004, wire, 4));
  // ruote piroettanti
  for (const [x, z] of [[-0.22, -0.32], [0.22, -0.32], [-0.13, 0.45], [0.13, 0.45]] as const) {
    parts.push(part(rbox(0.04, 0.07, 0.05, 0.01, 1), 0x8a9097, { p: [x, 0.1, z] }));
    parts.push(part(cyl(0.05, 0.05, 0.035, 14), 0x2a2b2f, { p: [x, 0.05, z - 0.02], r: [0, 0, PI / 2] }));
    parts.push(part(cyl(0.02, 0.02, 0.04, 8), 0xc9ced5, { p: [x, 0.05, z - 0.02], r: [0, 0, PI / 2] }));
  }
  // maniglione di plastica con la scritta, gettoniera
  parts.push(part(rbox(0.6, 0.05, 0.05, 0.02, 2), blue, { p: [0, 1.065, -0.575] }));
  parts.push(decal('essebunga', 0.36, 0.045, { p: [0, 1.065, -0.6015], r: [0, PI, 0] }));
  parts.push(decal('essebunga', 0.36, 0.045, { p: [0, 1.065, -0.5485] }));
  parts.push(part(rbox(0.09, 0.06, 0.06, 0.01, 1), 0xf2c300, { p: [0.18, 1.02, -0.54] }));
  parts.push(part(cyl(0.012, 0.012, 0.03, 8), 0x8a9097, { p: [0.18, 1.0, -0.505], r: [PI / 2, 0, 0] }));
  // seggiolino ribaltabile
  parts.push(part(rbox(0.42, 0.012, 0.2, 0.006, 1), blue, { p: [0, 0.98, -0.36], r: [0.25, 0, 0] }));
  // dentro: un sacco nero e una lattina
  parts.push(...T(bag(511, 0.2), { p: [0.02, yb + 0.01, 0.1], r: [0, 0.4, 0.15] }));
  parts.push(...T(can({ R: 0.033, H: 0.122, key: 'moca_can', seed: 512, dent: 0.006, seg: 12 }), { p: [-0.1, yb + 0.034, -0.12], r: [0, 0.3, PI / 2] }));
  // rovesciato su un fianco
  return finish(T(parts, { r: [0.05, 0.0, PI / 2 - 0.16] }), 511, { dirt: 0.2, ao: 0.2 });
}

function mValigia(): G {
  const shell = 0xf08a24, shellD = 0xd8761a, lining = 0x3c4f6e;
  const W = 0.44, Lz = 0.68, Hs = 0.12;
  // mezzo guscio con l'apertura in alto (y = 0) e le nervature sotto
  const half = (inner: number): Parts => {
    const g: Parts = [part(rbox(W, Hs, Lz, 0.045, 2), shell, { p: [0, -Hs / 2, 0] })];
    for (let i = 0; i < 4; i++) g.push(part(rbox(0.035, 0.012, Lz - 0.08, 0.005, 1), shellD, { p: [-0.135 + i * 0.09, -Hs - 0.002, 0] }));
    g.push(part(new THREE.PlaneGeometry(W - 0.03, Lz - 0.03), inner, { p: [0, 0.001, 0], r: [-PI / 2, 0, 0] }));
    for (const sx of [-1, 1]) {
      g.push(part(box(0.016, 0.014, Lz + 0.004), 0x2b2d31, { p: [sx * (W / 2 - 0.006), -0.004, 0] }));
      g.push(part(box(W - 0.02, 0.014, 0.016), 0x2b2d31, { p: [0, -0.004, sx * (Lz / 2 - 0.006)] }));
    }
    return g;
  };
  const sticker = (i: number, t: Xf) => part(new THREE.PlaneGeometry(0.1, 0.1), 0xffffff, t, subUv('stickers', i, 2, 2));
  const base = half(lining);
  // cinghie incrociate, vestiti, asciugamano che scavalca il bordo
  base.push(part(box(0.03, 0.006, Lz), 0x1d2a40, { p: [0, 0.006, 0], r: [0, 0.55, 0] }));
  base.push(part(box(0.03, 0.006, Lz), 0x1d2a40, { p: [0, 0.006, 0], r: [0, -0.55, 0] }));
  base.push(part(puff(rbox(0.3, 0.05, 0.26, 0.02, 2), 0.3, 0.05, 0.26, 0.15), 0xd84a5a, { p: [-0.02, 0.02, -0.14], r: [0, 0.3, 0] }));
  base.push(part(puff(rbox(0.26, 0.05, 0.2, 0.02, 2), 0.26, 0.05, 0.2, 0.15), 0xf2f0e8, { p: [-0.06, 0.045, 0.16], r: [0, -0.2, 0.05] }));
  base.push(part(tb([[-0.12, 0.07, 0.0], [-0.05, 0.08, 0.04], [0.0, 0.075, 0.1], [0.05, 0.06, 0.12]], 0.02, 10, 6), 0x2f8f6a));
  base.push(part(warp(new THREE.PlaneGeometry(0.22, 0.46, 2, 10), (p) => {
    const s = 0.46 * (0.5 - p.y / 0.46), z = p.x;
    const e = W / 2 + 0.012;
    let x: number, y: number;
    if (s < 0.24) (x = e - 0.24 + s), (y = 0.065 + 0.01 * Math.sin(s * 30));
    else {
      const a = Math.min(PI / 2, (s - 0.24) / 0.05);
      x = e + 0.03 * Math.sin(a);
      y = 0.065 - 0.03 * (1 - Math.cos(a)) - Math.max(0, s - 0.24 - 0.05 * PI / 2);
    }
    p.set(x, y, z + 0.06 + 0.01 * Math.sin(s * 14));
  }, 60), 0x58b7d8));
  // manico telescopico estratto, maniglie, ruote piroettanti, targhetta
  for (const sx of [-1, 1]) base.push(rod([sx * 0.09, -0.05, -Lz / 2 - 0.005], [sx * 0.09, -0.05, -Lz / 2 - 0.42], 0.009, 0x9aa1a8, 8));
  base.push(part(rbox(0.22, 0.04, 0.035, 0.015, 2), 0x2b2d31, { p: [0, -0.05, -Lz / 2 - 0.43] }));
  base.push(part(rbox(0.16, 0.035, 0.025, 0.01, 1), 0x2b2d31, { p: [0.0, -0.065, -Lz / 2 - 0.006] }));
  base.push(part(rbox(0.025, 0.035, 0.16, 0.01, 1), 0x2b2d31, { p: [W / 2 + 0.006, -0.06, -0.12] }));
  for (const sx of [-1, 1]) {
    base.push(part(rbox(0.05, 0.035, 0.05, 0.01, 1), 0x2b2d31, { p: [sx * (W / 2 - 0.04), -0.06, Lz / 2 + 0.02] }));
    base.push(part(cyl(0.022, 0.022, 0.02, 10), 0x1b1c1f, { p: [sx * (W / 2 - 0.04), -0.06, Lz / 2 + 0.055], r: [0, 0, PI / 2] }));
  }
  base.push(decal('samsorite', 0.12, 0.03, { p: [0, -0.072, -Lz / 2 - 0.02], r: [0, PI, 0] }));
  base.push(sticker(0, { p: [W / 2 + 0.0015, -0.06, 0.12], r: [0, PI / 2, 0.2] }));
  base.push(sticker(1, { p: [0.05, -0.06, Lz / 2 + 0.0015], r: [0, 0, -0.15] }));
  // coperchio aperto e appoggiato a terra (cerniera sul lato lungo sinistro): fodera con la rete, adesivi sul bordo
  const lid = half(0x34465f);
  lid.push(part(rbox(W - 0.08, 0.01, Lz * 0.45, 0.004, 1), 0x2a3448, { p: [0, 0.004, -Lz * 0.2] }));
  lid.push(part(box(W - 0.08, 0.004, 0.012), 0xc9ced5, { p: [0, 0.01, 0.02] }));
  lid.push(sticker(2, { p: [-0.08, -Hs - 0.0105, -0.12], r: [PI / 2, 0, 0.3] }));
  lid.push(sticker(3, { p: [0.1, -Hs - 0.0105, 0.15], r: [PI / 2, 0, -0.2] }));
  lid.push(decal('samsorite', 0.14, 0.035, { p: [0.0, -Hs - 0.0105, -0.28], r: [PI / 2, 0, 0] }));
  // aperto oltre la verticale, appoggiato indietro: si vedono il guscio, le nervature e gli adesivi
  T(lid, { p: [-W / 2, 0, 0] });
  T(lid, { r: [0, 0, -(PI - 1.75)] });
  T(lid, { p: [-W / 2, 0, 0] });
  return finish(T([...base, ...lid], { r: [0, 0, 0.0] }), 520, { dirt: 0.2, ao: 0.25 });
}

function mVernice(): G {
  const R = 0.15, H = 0.27, paintC = 0x2e9c4f;
  const seg = 28;
  const wall = crease(L([[0.0001, 0.004], [R - 0.012, 0.0], [R - 0.004, 0.004], [R, 0.016], [R, 0.03], [R + 0.004, 0.034], [R + 0.004, 0.04], [R + 0.006, H - 0.05], [R + 0.01, H - 0.045], [R + 0.01, H - 0.04], [R + 0.012, H - 0.006], [R + 0.004, H], [R - 0.003, H - 0.004], [R - 0.002, 0.02], [0.0001, 0.02]], seg), 45);
  const parts: Parts = [
    part(wall, 0xcdd2d6),
    // dentro: vernice rimasta sul fondo e sulle pareti
    part(crease(L([[R - 0.004, H - 0.03], [R - 0.004, 0.025], [0.0001, 0.024]], seg), 45), paintC),
    // etichetta avvolta
    part(L([[R + 0.0075, 0.05], [R + 0.0098, H - 0.055]], seg), 0xffffff, {}, uvOf('bolfix')),
    part(torus(R + 0.008, 0.005, 5, seg), 0xb6bcc2, { p: [0, H - 0.003, 0], r: [PI / 2, 0, 0] }),
  ];
  // colature di vernice lungo il fianco
  const R0 = rng(530);
  for (let i = 0; i < 7; i++) {
    const a = -0.6 + R0() * 1.2, l = 0.03 + R0() * 0.12;
    const r = R + 0.009;
    parts.push(part(tb([[Math.sin(a) * (r + 0.004), H - 0.004, Math.cos(a) * (r + 0.004)], [Math.sin(a) * r, H - 0.04, Math.cos(a) * r], [Math.sin(a) * r, H - 0.04 - l, Math.cos(a) * r]], 0.0045, 4, 5), paintC));
    parts.push(part(sphere(0.007, 6, 4), paintC, { p: [Math.sin(a) * r, H - 0.04 - l, Math.cos(a) * r] }));
  }
  // manico a filo con impugnatura
  for (const sx of [-1, 1]) parts.push(part(cyl(0.018, 0.018, 0.012, 10), 0xa9b0b6, { p: [sx * (R + 0.012), H - 0.05, 0], r: [0, 0, PI / 2] }));
  const bail: V3t[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * PI;
    bail.push([-Math.cos(a) * (R + 0.016), H - 0.05 + Math.sin(a) * 0.04, -Math.sin(a) * 0.22]);
  }
  parts.push(part(tb(bail, 0.0035, 20, 4), 0x8a9097));
  parts.push(part(cyl(0.012, 0.012, 0.09, 8), 0x1b1c1f, { p: [0, H - 0.01, -0.22], r: [0, 0, PI / 2] }));
  // secchio sdraiato, bocca verso +x
  T(parts, { r: [0, 0, -PI / 2] });
  T(parts, { p: [-0.12, R + 0.012, 0] });
  // pozza di vernice davanti alla bocca, coperchio rovesciato lì vicino
  const pool = warp(new THREE.CircleGeometry(1, 24), (p) => {
    const a = Math.atan2(p.y, p.x), r = Math.hypot(p.x, p.y);
    const k = 0.75 + noise3(Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0, 531) * 0.5;
    p.x *= k * 0.38;
    p.y *= k * 0.26;
    p.z = 0.006 * (1 - r * r);
  }, 70);
  parts.push(part(pool, paintC, { p: [0.4, 0.003, 0.0], r: [-PI / 2, 0, 0] }));
  parts.push(part(cyl(R + 0.01, R + 0.01, 0.016, seg), 0xcdd2d6, { p: [0.12, 0.008, 0.36] }));
  parts.push(part(new THREE.CircleGeometry(R - 0.005, seg), paintC, { p: [0.12, 0.0165, 0.36], r: [-PI / 2, 0, 0] }));
  return finish(parts, 530, { dirt: 0.2, ao: 0.2 });
}

function mVentilatore(): G {
  const white = 0xf1efe8, blade = 0x4fa8e0;
  const Rg = 0.23, poleH = 1.0;
  const parts: Parts = [
    // base tonda zavorrata con i tasti
    part(crease(L([[0.0001, 0.05], [0.13, 0.05], [0.165, 0.03], [0.175, 0.0], [0.0001, 0.0]], 24), 40), white),
    part(cyl(0.03, 0.035, 0.08, 12), white, { p: [0, 0.09, 0] }),
    part(cyl(0.017, 0.017, poleH, 10), 0xd5d8dc, { p: [0, poleH / 2 + 0.1, 0] }),
    part(cyl(0.024, 0.024, 0.04, 12), 0x9aa1a8, { p: [0, 0.6, 0] }),
  ];
  for (let i = 0; i < 4; i++) parts.push(part(rbox(0.035, 0.022, 0.045, 0.008, 1), i === 1 ? 0x2a8fd4 : 0xcfd3d8, { p: [-0.06 + i * 0.04, 0.05, 0.095], r: [-0.3, 0, 0] }));
  // testa: motore dietro, griglia a cupola, pale
  const head: Parts = [
    part(crease(L([[0.0001, -0.2], [0.05, -0.19], [0.075, -0.15], [0.08, -0.08], [0.06, -0.04], [0.03, -0.02]], 18), 40), white, { r: [PI / 2, 0, 0] }),
    part(rbox(0.06, 0.08, 0.08, 0.02, 1), white, { p: [0, -0.06, -0.1] }),
  ];
  const dome = (r: number, front: number) => front * 0.07 * (1 - (r / Rg) ** 2) + (front > 0 ? 0.01 : -0.01);
  for (const f of [1, -1]) {
    for (const rr of f > 0 ? [0.07, 0.13, 0.18] : [0.09, 0.17]) head.push(part(torus(rr, 0.0028, 3, 28), white, { p: [0, 0, dome(rr, f)] }));
    const n = f > 0 ? 18 : 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2, pts: V3t[] = [];
      for (const rr of [0.03, 0.1, 0.17, Rg]) pts.push([Math.cos(a) * rr, Math.sin(a) * rr, dome(rr, f)]);
      head.push(part(tb(pts, 0.0025, 5, 3), white));
    }
  }
  head.push(part(torus(Rg, 0.013, 5, 36), white));
  head.push(part(cyl(0.035, 0.035, 0.02, 14), white, { p: [0, 0, 0.085], r: [PI / 2, 0, 0] }));
  head.push(part(new THREE.CircleGeometry(0.034, 14), 0xffffff, { p: [0, 0, 0.096] }, uvOf('imetto')));
  // pale
  const bs = new THREE.Shape();
  bs.moveTo(0.03, -0.015);
  bs.bezierCurveTo(0.1, -0.07, 0.2, -0.05, 0.19, 0.02);
  bs.bezierCurveTo(0.18, 0.07, 0.08, 0.05, 0.03, 0.015);
  bs.closePath();
  for (let i = 0; i < 3; i++) {
    const g = part(new THREE.ShapeGeometry(bs, 6), blade, { r: [0.35, 0, 0] });
    g.rotateZ((i / 3) * PI * 2 + 0.4);
    g.translate(0, 0, 0.01);
    head.push(g, backFace(g));
  }
  head.push(part(cyl(0.03, 0.03, 0.04, 12), 0x7fb5d6, { p: [0, 0, 0.0], r: [PI / 2, 0, 0] }));
  // giunto inclinabile sul palo
  // la testa ha il collo rotto: pende in avanti e di lato
  T(head, { r: [0.75, 0.3, 0.1] });
  T(head, { p: [0, poleH + 0.16, 0.08] });
  parts.push(...head, part(rbox(0.05, 0.08, 0.05, 0.012, 1), white, { p: [0, poleH + 0.1, -0.02], r: [0.5, 0, 0] }));
  // cavo
  parts.push(part(tb([[0, 0.03, -0.15], [0.08, 0.01, -0.3], [0.25, 0.005, -0.38], [0.36, 0.005, -0.3]], 0.005, 16, 4), 0x2b2b2b));
  return finish(T(parts, { r: [0.06, 0, -0.04] }), 540, { dirt: 0.2, ao: 0.2 });
}

// ---------------------------------------------------------------- varietà: ingombranti (tier 4)
/** Uv tutte sul pixel bianco (estrusioni e forme hanno uv in metri, fuori dall'atlante). */
function noUv(g: G): G {
  const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
  if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.5);
  return g;
}
/** Profilo laterale (s in avanti, y in alto) estruso in larghezza: lunghezza lungo z, larghezza lungo x. */
function sideExtrude(pts: [number, number][], width: number, bevel: number, curve = 8): G {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.001, width - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: curve });
  g.translate(0, 0, -(width - 2 * bevel) / 2);
  g.rotateY(-PI / 2);
  return noUv(g);
}
/** Curva liscia per sideExtrude (Catmull-Rom campionata). */
function smoothPts(pts: [number, number][], n: number): [number, number][] {
  const c = new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return c.getPoints(n).map((p) => [p.x, p.y]);
}

function mLavastoviglie(): G {
  const W = 0.6, H = 0.85, D = 0.58;
  const inox = 0xc9ced3, side = 0xe6e7e9, cav = 0xa9b1b9;
  const R0 = rng(550);
  const parts: Parts = [
    // carcassa aperta davanti: fianchi, cielo, fondo, schiena, zoccolo
    part(box(0.025, H - 0.1, D), side, { p: [-W / 2 + 0.0125, H / 2 + 0.05, 0] }),
    part(box(0.025, H - 0.1, D), side, { p: [W / 2 - 0.0125, H / 2 + 0.05, 0] }),
    part(rbox(W, 0.03, D, 0.01, 1), side, { p: [0, H - 0.015, 0] }),
    part(box(W - 0.05, 0.02, D), cav, { p: [0, 0.11, 0] }),
    part(box(W - 0.05, H - 0.12, 0.02), cav, { p: [0, H / 2 + 0.05, -D / 2 + 0.01] }),
    part(box(W, 0.1, D - 0.04), 0x3a3f45, { p: [0, 0.05, -0.02] }),
    // vasca: pareti interne più scure
    part(new THREE.PlaneGeometry(D - 0.03, H - 0.16), cav, { p: [-W / 2 + 0.026, H / 2 + 0.05, 0], r: [0, PI / 2, 0] }),
    part(new THREE.PlaneGeometry(D - 0.03, H - 0.16), cav, { p: [W / 2 - 0.026, H / 2 + 0.05, 0], r: [0, -PI / 2, 0] }),
    part(new THREE.PlaneGeometry(W - 0.05, D - 0.03), 0x9aa2ab, { p: [0, H - 0.031, 0], r: [PI / 2, 0, 0] }),
    // braccio irroratore e filtro
    part(rbox(0.46, 0.02, 0.05, 0.008, 1), 0x8a9299, { p: [0, 0.14, 0], r: [0, 0.6, 0] }),
    part(cyl(0.05, 0.05, 0.03, 14), 0x6f777f, { p: [0, 0.135, 0] }),
    // etichetta energetica sul fianco
    decal('energia', 0.12, 0.18, { p: [W / 2 + 0.0012, 0.6, 0.12], r: [0, PI / 2, 0.04] }),
  ];
  // cestello: fondo a griglia, bordi e punte; piatti in piedi o tazze capovolte
  const rack = (y: number, z: number, plates: boolean): Parts => {
    const g: Parts = [];
    const rw = W - 0.08, rd = D - 0.06;
    for (let i = 0; i <= 6; i++) g.push(rod([-rw / 2 + (rw * i) / 6, 0, -rd / 2], [-rw / 2 + (rw * i) / 6, 0, rd / 2], 0.0035, 0x8d97a3, 4));
    for (let j = 0; j <= 5; j++) g.push(rod([-rw / 2, 0, -rd / 2 + (rd * j) / 5], [rw / 2, 0, -rd / 2 + (rd * j) / 5], 0.0035, 0x8d97a3, 4));
    for (const sx of [-1, 1]) {
      g.push(rod([sx * rw / 2, 0.1, -rd / 2], [sx * rw / 2, 0.1, rd / 2], 0.005, 0x8d97a3, 4));
      g.push(rod([-rw / 2, 0.1, sx * rd / 2], [rw / 2, 0.1, sx * rd / 2], 0.005, 0x8d97a3, 4));
      for (let k = 0; k < 4; k++) g.push(rod([sx * rw / 2, 0, -rd / 2 + (rd * k) / 3], [sx * rw / 2, 0.1, -rd / 2 + (rd * k) / 3], 0.0035, 0x8d97a3, 4));
      // rotelle
      for (const zz of [-1, 1]) g.push(part(cyl(0.018, 0.018, 0.012, 8), 0x3a3f45, { p: [sx * (rw / 2 + 0.006), -0.01, zz * (rd / 2 - 0.04)], r: [0, 0, PI / 2] }));
    }
    if (plates) {
      for (let i = 0; i < 7; i++) {
        if (i === 4) continue;
        const pl = part(crease(L([[0.0001, 0.006], [0.07, 0.006], [0.1, 0.014], [0.115, 0.022], [0.115, 0.026], [0.1, 0.019], [0.07, 0.011], [0.0001, 0.011]], 12), 40), 0xf6f5f0, { p: [-0.16 + i * 0.055, 0.115, -0.04], r: [PI / 2 - 0.15, 0, 0] });
        paint(pl, (p) => (Math.hypot(p.x - (-0.16 + i * 0.055), p.y - 0.115) > 0.1 ? 0x2f6fb8 : 0xf6f5f0));
        g.push(pl);
      }
      for (let k = 0; k < 4; k++) g.push(rod([-0.2 + k * 0.13, 0, 0.12], [-0.2 + k * 0.13, 0.08, 0.12], 0.003, 0x8d97a3, 4));
    } else {
      const cup = crease(L([[0.0001, 0.0], [0.03, 0.0], [0.038, 0.06], [0.04, 0.08], [0.036, 0.08], [0.034, 0.06], [0.026, 0.004], [0.0001, 0.004]], 10), 40);
      for (let i = 0; i < 6; i++) {
        const c = i % 3 === 2 ? 0xd94a3a : 0xf3f1ea;
        g.push(part(cup, c, { p: [-0.18 + (i % 3) * 0.16, 0.085, -0.12 + Math.floor(i / 3) * 0.16], r: [PI, 0, 0] }));
      }
      // bicchiere caduto
      g.push(part(cyl(0.032, 0.028, 0.11, 12, true), 0xcfe3ea, { p: [0.12, 0.035, 0.12], r: [PI / 2, 0.4, 0] }));
    }
    return T(g, { p: [0, y, z] });
  };
  parts.push(...rack(0.53, 0.0, false));
  // cestello di sotto tirato fuori sulla porta
  parts.push(...rack(0.16, 0.34, true));
  // porta aperta orizzontale: cerniera in basso davanti
  const door: Parts = [
    part(rbox(W - 0.01, 0.045, 0.7, 0.012, 1), 0xd7dce1, { p: [0, -0.0225, 0.35] }),
    part(new THREE.PlaneGeometry(W - 0.08, 0.6), 0xaeb6be, { p: [0, 0.0005, 0.33], r: [-PI / 2, 0, 0] }),
    // vaschetta detersivo con lo sportellino aperto
    part(rbox(0.14, 0.02, 0.09, 0.008, 1), 0x7f8890, { p: [0.1, 0.01, 0.38] }),
    part(rbox(0.13, 0.006, 0.08, 0.004, 1), 0x8f989f, { p: [0.1, 0.05, 0.44], r: [1.2, 0, 0] }),
    part(cyl(0.025, 0.025, 0.012, 12), 0x5f6870, { p: [-0.12, 0.006, 0.42] }),
    // frontalino comandi in cima alla porta (ora davanti) e la maniglia
    part(rbox(W - 0.01, 0.06, 0.09, 0.01, 1), inox, { p: [0, -0.03, 0.73] }),
    decal('bosh', 0.5, 0.0625, { p: [0, -0.03, 0.776] }),
    part(rbox(0.3, 0.01, 0.03, 0.005, 1), 0x1d1f22, { p: [0, 0.002, 0.72] }),
  ];
  for (let i = 0; i < 6; i++) door.push(part(box(0.02, 0.003, 0.012), i === 2 ? 0x2fd36a : 0x1d1f22, { p: [-0.12 + i * 0.05, 0.004, 0.73] }));
  T(door, { p: [0, 0.12, D / 2] });
  parts.push(...door);
  // guarnizione nera attorno al vano
  for (const sx of [-1, 1]) parts.push(part(box(0.012, H - 0.16, 0.012), 0x1d1f22, { p: [sx * (W / 2 - 0.03), H / 2 + 0.05, D / 2 - 0.006] }));
  parts.push(part(box(W - 0.06, 0.012, 0.012), 0x1d1f22, { p: [0, H - 0.04, D / 2 - 0.006] }));
  // tubi dietro
  parts.push(part(tb([[0.2, 0.15, -D / 2], [0.25, 0.08, -D / 2 - 0.1], [0.1, 0.012, -D / 2 - 0.25], [-0.2, 0.012, -D / 2 - 0.3]], 0.012, 18, 6), 0x8a9097));
  parts.push(part(tb([[-0.2, 0.1, -D / 2], [-0.22, 0.03, -D / 2 - 0.08], [-0.35, 0.012, -D / 2 - 0.12], [-0.45, 0.012, -D / 2]], 0.01, 14, 6), 0x3b6fb6));
  // ruggine sul fondo e sul fianco
  for (let i = 0; i < 5; i++) parts.push(...rust(0.02 + R0() * 0.03, 551 + i, { p: [-W / 2 - 0.0015, 0.15 + R0() * 0.2, (R0() - 0.5) * 0.4], r: [0, -PI / 2, R0() * 3] }));
  // ammaccatura sul cielo
  warpParts(parts, (p) => {
    const e = Math.exp(-((p.x - 0.12) ** 2) / 0.01 - ((p.z + 0.05) ** 2) / 0.02);
    if (p.y > H - 0.05) p.y -= 0.03 * e;
  }, 35);
  return finish(T(parts, { r: [0, 0, 0.02] }), 550, { dirt: 0.3, ao: 0.3 });
}

function mArmadio(): G {
  const W = 1.0, H = 2.0, D = 0.58, t = 0.022;
  const white = 0xf0ede6, birch = 0xd9bf8f, birchD = 0xc4a676;
  const R0 = rng(560);
  const parts: Parts = [
    part(box(t, H, D), white, { p: [-W / 2 + t / 2, H / 2 + 0.06, 0] }),
    part(box(t, H, D), white, { p: [W / 2 - t / 2, H / 2 + 0.06, 0] }),
    part(box(W, t, D), white, { p: [0, H + 0.06 - t / 2, 0] }),
    part(box(W - 2 * t, t, D), white, { p: [0, 0.06 + t / 2, 0] }),
    part(box(W - 2 * t, H - 2 * t, 0.006), 0xe6e0d4, { p: [0, H / 2 + 0.06, -D / 2 + 0.003] }),
    part(box(W, 0.06, 0.04), white, { p: [0, 0.03, D / 2 - 0.05] }),
    // ripiano alto con una scatola, asta appendiabiti
    part(box(W - 2 * t, t, D - 0.02), white, { p: [0, H - 0.3, 0] }),
    part(rbox(0.36, 0.2, 0.34, 0.01, 1), CARD, { p: [-0.2, H - 0.3 + 0.11, 0.0], r: [0, 0.2, 0] }),
    rod([-W / 2 + t, H - 0.38, 0.0], [W / 2 - t, H - 0.38, 0.0], 0.012, CHROME, 10),
    // cassetti in basso: uno tirato fuori, con i calzini
    part(box(W - 2 * t, t, D - 0.02), white, { p: [0, 0.42, 0] }),
    part(rbox(W - 0.06, 0.15, 0.02, 0.004, 1), birch, { p: [0, 0.32, D / 2 - 0.02] }),
    part(rbox(0.12, 0.015, 0.02, 0.006, 1), CHROME, { p: [0, 0.34, D / 2 + 0.002] }),
  ];
  const drawer: Parts = [
    part(rbox(W - 0.06, 0.15, 0.02, 0.004, 1), birch, { p: [0, 0, D / 2 - 0.02] }),
    part(rbox(0.12, 0.015, 0.02, 0.006, 1), CHROME, { p: [0, 0.02, D / 2 + 0.002] }),
    part(box(W - 0.1, 0.012, D - 0.08), white, { p: [0, -0.06, 0] }),
    part(box(0.012, 0.12, D - 0.08), white, { p: [-W / 2 + 0.05, 0, 0] }),
    part(box(0.012, 0.12, D - 0.08), white, { p: [W / 2 - 0.05, 0, 0] }),
    part(box(W - 0.1, 0.12, 0.012), white, { p: [0, 0, -D / 2 + 0.05] }),
  ];
  for (let i = 0; i < 6; i++) drawer.push(part(sphere(0.045, 8, 6), [0x2b2d31, 0xd84a5a, 0xf2f0e8, 0x3b6fb6][i % 4], { p: [-0.35 + i * 0.13, -0.03, (R0() - 0.5) * 0.25], s: [1.3, 0.6, 1] }));
  T(drawer, { p: [0, 0.17, 0.3] });
  parts.push(...drawer);
  // grucce con camicie e un cappotto
  const shirt = (c: number, len: number): G => part(warp(rbox(0.4, len, 0.05, 0.02, 2), (p) => {
    const t2 = (p.y + len / 2) / len;
    p.x *= 1 - 0.25 * (1 - t2) * (1 - t2);
    if (t2 > 0.85) p.x *= 1 - (t2 - 0.85) * 2.2;
  }, 50), c);
  const cols = [0xf2f0e8, 0x7fa7d9, 0xd84a5a, 0x3a4a3a, 0xe8c46a];
  for (let i = 0; i < 5; i++) {
    const x = -0.36 + i * 0.17, len = i === 3 ? 1.05 : 0.7;
    const g: Parts = [
      part(torus(0.02, 0.003, 3, 10, PI * 1.3), CHROME, { p: [0, 0.03, 0], r: [0, PI / 2, 0] }),
      part(tb([[0, 0, -0.2], [0, 0.04, 0], [0, 0, 0.2]], 0.006, 6, 4), birchD),
      shirt(cols[i], len),
    ];
    g[2].translate(0, -len / 2 + 0.02, 0);
    g[2].rotateY(PI / 2);
    // una gruccia è scivolata storta
    parts.push(...T(g, { p: [x, H - 0.4, 0], r: [i === 1 ? 0.0 : 0, 0, i === 1 ? 0.35 : 0] }));
  }
  // anta sinistra spalancata
  const doorL: Parts = [
    part(box(W / 2 - 0.005, H - 0.01, t), birch, { p: [W / 4, 0, 0] }),
    part(rbox(0.02, 0.22, 0.03, 0.008, 1), CHROME, { p: [W / 2 - 0.06, -0.1, 0.02] }),
    // specchio dentro l'anta
    part(new THREE.PlaneGeometry(W / 2 - 0.1, H - 0.4), 0x9fb8c8, { p: [W / 4, 0.0, -t / 2 - 0.001], r: [0, PI, 0] }),
    part(new THREE.PlaneGeometry(0.06, H - 0.5), 0xe4f0f6, { p: [W / 4 - 0.08, 0.0, -t / 2 - 0.0015], r: [0, PI, -0.15] }),
  ];
  for (let i = 0; i < 6; i++) doorL.push(part(box(0.002, H * 0.9, 0.002), birchD, { p: [0.04 + i * 0.08, 0, t / 2 + 0.001] }));
  T(doorL, { p: [-W / 2, H / 2 + 0.06, D / 2 + t / 2], r: [0, -1.9, 0] });
  // fix: la cerniera è sullo spigolo sinistro
  parts.push(...doorL);
  // anta destra appesa a una cerniera sola, storta
  const doorR: Parts = [
    part(box(W / 2 - 0.005, H - 0.01, t), birch, { p: [-W / 4, 0, 0] }),
    part(rbox(0.02, 0.22, 0.03, 0.008, 1), CHROME, { p: [-W / 2 + 0.06, -0.1, 0.02] }),
  ];
  for (let i = 0; i < 6; i++) doorR.push(part(box(0.002, H * 0.9, 0.002), birchD, { p: [-0.04 - i * 0.08, 0, t / 2 + 0.001] }));
  T(doorR, { p: [W / 2, H / 2 + 0.06 - 0.05, D / 2 + t / 2 + 0.02], r: [0, 0.5, -0.07] });
  parts.push(...doorR);
  // cartellino IKAE, il libretto di istruzioni e la chiave a brugola per terra
  parts.push(decal('ikae', 0.08, 0.12, { p: [W / 2 - t - 0.001, 1.2, 0.1], r: [0, -PI / 2, 0] }));
  parts.push(part(box(0.21, 0.004, 0.3), 0xffffff, { p: [0.45, 0.002, D / 2 + 0.45], r: [0, 0.5, 0] }));
  parts.push(decal('ikae_manual', 0.2, 0.28, { p: [0.45, 0.0045, D / 2 + 0.45], r: [-PI / 2, 0, 0.5] }));
  parts.push(rod([0.1, 0.006, D / 2 + 0.6], [0.2, 0.006, D / 2 + 0.55], 0.005, 0x3a3f45, 6));
  parts.push(rod([0.2, 0.006, D / 2 + 0.55], [0.205, 0.006, D / 2 + 0.58], 0.005, 0x3a3f45, 6));
  for (let i = 0; i < 4; i++) parts.push(part(cyl(0.004, 0.004, 0.03, 5), 0xb9c0c7, { p: [-0.1 + R0() * 0.3, 0.004, D / 2 + 0.3 + R0() * 0.3], r: [PI / 2, R0() * 3, 0] }));
  // piedini, macchie d'umido in basso
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(cyl(0.02, 0.02, 0.06, 8), 0x3a3f45, { p: [sx * (W / 2 - 0.05), 0.03, sz * (D / 2 - 0.08)] }));
  for (let i = 0; i < 4; i++) parts.push(spot(0.06 + R0() * 0.06, 561 + i, 0x8a7a5a, { p: [W / 2 + 0.0015, 0.15 + R0() * 0.3, (R0() - 0.5) * 0.4], r: [0, PI / 2, R0() * 3] }));
  // si inclina all'indietro, appoggiato a niente
  return finish(T(parts, { r: [-0.05, 0, 0.025] }), 560, { dirt: 0.25, ao: 0.3 });
}

function mVespina(): G {
  const paintC = 0x8fbfd9, black = 0x1d1f22;
  const R0 = rng(570);
  const wr = 0.2, fz = 0.62, rz = -0.55;
  // scocca posteriore panciuta
  const cowl = sideExtrude(smoothPts([[-0.88, 0.36], [-0.82, 0.58], [-0.62, 0.76], [-0.3, 0.8], [-0.08, 0.7], [0.02, 0.5], [0.02, 0.3], [-0.25, 0.24], [-0.6, 0.24], [-0.85, 0.3]], 26), 0.56, 0.1, 6);
  const parts: Parts = [
    part(cowl, paintC),
    // tunnel centrale e pedana con le strisce di gomma
    part(sideExtrude([[0.0, 0.2], [0.5, 0.2], [0.5, 0.26], [0.02, 0.32]], 0.2, 0.03), paintC),
    part(rbox(0.4, 0.04, 0.5, 0.015, 1), paintC, { p: [0, 0.18, 0.26] }),
  ];
  for (let i = 0; i < 5; i++) for (const sx of [-1, 1]) parts.push(part(box(0.012, 0.012, 0.42), 0x3a3c40, { p: [sx * (0.07 + i * 0.026), 0.205, 0.26] }));
  // scudo con la cravatta
  const shield = warp(new THREE.PlaneGeometry(0.5, 0.78, 6, 8), (p) => {
    const t = (p.y + 0.39) / 0.78;
    p.x *= 1 - 0.35 * t * t;
    p.z = -1.2 * p.x * p.x * (1 - 0.3 * t) - 0.25 * t;
  }, 50);
  parts.push(part(shield, paintC, { p: [0, 0.59, 0.58] }));
  parts.push(backFace(part(shield, paintC, { p: [0, 0.59, 0.575] })));
  parts.push(part(rbox(0.07, 0.24, 0.03, 0.012, 1), CHROME, { p: [0, 0.62, 0.59] }));
  parts.push(decal('vespina', 0.2, 0.05, { p: [0.0, 0.32, 0.585], r: [-0.05, 0, 0] }));
  // sella
  parts.push(part(puff(rbox(0.28, 0.1, 0.62, 0.04, 2), 0.28, 0.1, 0.62, 0.08), 0x5a3a26, { p: [0, 0.86, -0.4], r: [0.08, 0, 0] }));
  // sterzo, manubrio col faro, tachimetro, manopole, specchietto
  parts.push(rod([0, 0.3, 0.68], [0, 1.0, 0.58], 0.03, paintC, 10));
  parts.push(part(rbox(0.6, 0.09, 0.14, 0.04, 2), paintC, { p: [0, 1.03, 0.56] }));
  parts.push(part(cyl(0.075, 0.08, 0.06, 18), CHROME, { p: [0, 1.03, 0.64], r: [PI / 2, 0, 0] }));
  parts.push(part(new THREE.CircleGeometry(0.065, 18), 0xfff4c8, { p: [0, 1.03, 0.671] }));
  parts.push(part(cyl(0.04, 0.04, 0.02, 14), 0x2a2c30, { p: [0, 1.08, 0.53], r: [0.4, 0, 0] }));
  for (const sx of [-1, 1]) parts.push(part(cyl(0.022, 0.022, 0.12, 10), black, { p: [sx * 0.34, 1.03, 0.55], r: [0, 0, PI / 2] }));
  parts.push(rod([0.25, 1.06, 0.55], [0.3, 1.25, 0.5], 0.008, CHROME, 6));
  parts.push(part(cyl(0.05, 0.05, 0.015, 14), CHROME, { p: [0.3, 1.25, 0.5], r: [PI / 2, 0, 0] }));
  // parafango anteriore e forcella, ruote
  const fender = new THREE.Shape();
  fender.absarc(0, 0, wr + 0.07, 0.15, PI - 0.6, false);
  fender.absarc(0, 0, wr + 0.035, PI - 0.6, 0.15, true);
  const fg = new THREE.ExtrudeGeometry(fender, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 14 });
  fg.translate(0, 0, -0.04);
  fg.rotateY(-PI / 2);
  parts.push(part(noUv(fg), paintC, { p: [0, wr, fz] }));
  parts.push(rod([0.06, 0.32, 0.66], [0.06, wr, fz], 0.018, 0x50565d, 8));
  parts.push(...T(carWheel(wr, 0.09), { p: [0.0, wr, fz] }));
  parts.push(...T(carWheel(wr, 0.09), { p: [0.0, wr, rz] }));
  // fanale dietro, targa, portapacchi cromato
  parts.push(part(rbox(0.1, 0.06, 0.05, 0.02, 1), 0xc4232a, { p: [0, 0.62, -0.92], r: [0.5, 0, 0] }));
  parts.push(decal('plate', 0.2, 0.044, { p: [0, 0.46, -0.9], r: [0, PI, 0] }));
  parts.push(rod([-0.12, 0.88, -0.72], [-0.12, 0.9, -0.98], 0.008, CHROME, 6));
  parts.push(rod([0.12, 0.88, -0.72], [0.12, 0.9, -0.98], 0.008, CHROME, 6));
  parts.push(rod([-0.12, 0.9, -0.98], [0.12, 0.9, -0.98], 0.008, CHROME, 6));
  // scritte sui fianchi, portello motore con le feritoie a destra
  for (const sx of [-1, 1]) parts.push(decal('vespina', 0.26, 0.065, { p: [sx * 0.2815, 0.56, -0.4], r: [0, (sx * PI) / 2, 0] }));
  for (let i = 0; i < 4; i++) parts.push(part(rbox(0.012, 0.02, 0.2, 0.005, 1), CHROME, { p: [0.28, 0.4 + i * 0.04, -0.62] }));
  // ruggine, graffi, un adesivo
  for (let i = 0; i < 5; i++) {
    const sx = R0() < 0.5 ? -1 : 1;
    parts.push(...rust(0.03 + R0() * 0.04, 571 + i, { p: [sx * 0.2825, 0.34 + R0() * 0.12, -0.75 + R0() * 0.5], r: [0, (sx * PI) / 2, R0() * 3] }));
  }
  parts.push(part(new THREE.PlaneGeometry(0.1, 0.1), 0xffffff, { p: [-0.2815, 0.6, -0.68], r: [0, -PI / 2, 0.2] }, subUv('stickers', 2, 2, 2)));
  // caduta sul fianco sinistro
  return finish(T(parts, { r: [0, 0, PI / 2 - 0.32] }), 570, { dirt: 0.25, ao: 0.2 });
}

function mCondizionatore(): G {
  const W = 0.82, H = 0.56, D = 0.29;
  const white = 0xeeeeea, grey = 0x8a9097;
  const R0 = rng(580);
  const fx = -0.12, fy = H / 2, Rf = 0.21;
  const parts: Parts = [
    part(rbox(W, H, D, 0.025, 2), white, { p: [0, H / 2, 0] }),
    // bocca del ventilatore: fondo scuro e pale
    part(new THREE.CircleGeometry(Rf, 28), 0x23272b, { p: [fx, fy, D / 2 + 0.001] }),
    part(torus(Rf, 0.014, 5, 32), white, { p: [fx, fy, D / 2] }),
    part(cyl(0.05, 0.05, 0.05, 14), 0x3a3f45, { p: [fx, fy, D / 2 - 0.01], r: [PI / 2, 0, 0] }),
    decal('daikon', 0.22, 0.055, { p: [W / 2 - 0.15, H - 0.08, D / 2 + 0.0012] }),
    // coperchio valvole a destra
    part(rbox(0.16, 0.2, 0.04, 0.012, 1), 0xdcdcd6, { p: [W / 2 - 0.12, 0.2, D / 2 + 0.01] }),
  ];
  const bs = new THREE.Shape();
  bs.moveTo(0.04, -0.03);
  bs.bezierCurveTo(0.1, -0.1, 0.2, -0.06, 0.19, 0.03);
  bs.bezierCurveTo(0.16, 0.08, 0.08, 0.05, 0.04, 0.03);
  bs.closePath();
  for (let i = 0; i < 3; i++) {
    const g = part(noUv(new THREE.ShapeGeometry(bs, 5)), 0x5a6067, { r: [0.4, 0, 0] });
    g.rotateZ((i / 3) * PI * 2 + 0.3);
    g.translate(fx, fy, D / 2 - 0.02);
    parts.push(g);
  }
  // griglia: anelli e raggi
  for (const r of [0.07, 0.13, 0.19]) parts.push(part(torus(r, 0.003, 3, 28), 0x2b2f33, { p: [fx, fy, D / 2 + 0.008] }));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * PI * 2;
    parts.push(rod([fx + Math.cos(a) * 0.03, fy + Math.sin(a) * 0.03, D / 2 + 0.008], [fx + Math.cos(a) * Rf, fy + Math.sin(a) * Rf, D / 2 + 0.008], 0.0028, 0x2b2f33, 3));
  }
  // feritoie sul fianco sinistro, alette di alluminio dietro
  for (let i = 0; i < 9; i++) parts.push(part(box(0.004, 0.012, D - 0.08), 0x6a7178, { p: [-W / 2 - 0.0005, 0.1 + i * 0.04, 0] }));
  for (let i = 0; i < 30; i++) parts.push(part(box(0.004, H - 0.08, 0.006), 0xa8b0b8, { p: [-W / 2 + 0.05 + i * 0.024, H / 2, -D / 2 - 0.002] }));
  // tubi di rame con la guaina, tagliati, e il cavo
  for (const [y, r] of [[0.14, 0.009], [0.2, 0.006]] as const) {
    parts.push(part(tb([[W / 2 - 0.05, y, D / 2 + 0.03], [W / 2 + 0.08, y, D / 2 + 0.06], [W / 2 + 0.25, y * 0.4, D / 2 - 0.05], [W / 2 + 0.3, 0.02, -0.2], [W / 2 + 0.15, 0.015, -0.4]], r, 24, 6), 0xc87a4a));
  }
  parts.push(part(tb([[W / 2 + 0.12, 0.1, D / 2 + 0.03], [W / 2 + 0.25, 0.06, D / 2 - 0.05], [W / 2 + 0.3, 0.025, -0.15]], 0.025, 12, 8), 0xf2f2ee));
  parts.push(part(tb([[W / 2 - 0.12, 0.3, D / 2 + 0.03], [W / 2 + 0.05, 0.25, D / 2 + 0.15], [W / 2 + 0.1, 0.012, D / 2 + 0.3], [W / 2 - 0.1, 0.008, D / 2 + 0.45]], 0.006, 18, 5), 0x2b2b2b));
  // staffe a muro ancora avvitate, con pezzi d'intonaco
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.12);
    parts.push(part(box(0.04, 0.04, D + 0.12), grey, { p: [x, -0.02, -0.06] }));
    parts.push(part(box(0.04, 0.42, 0.04), grey, { p: [x, 0.17, -D / 2 - 0.1] }));
    parts.push(rod([x, 0.0, D / 2 + 0.0], [x, 0.36, -D / 2 - 0.1], 0.012, grey, 6));
    const chunk = warp(new THREE.IcosahedronGeometry(0.07, 0), (p) => p.multiplyScalar(0.8 + noise3(p.x * 9, p.y * 9, p.z * 9, 581 + sx) * 0.5), 30);
    parts.push(part(chunk, 0xd6cfc0, { p: [x, 0.3, -D / 2 - 0.13], s: [1, 1, 0.6] }));
  }
  // antivibranti
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(cyl(0.025, 0.025, 0.02, 8), 0x1d1f22, { p: [sx * (W / 2 - 0.12), 0.005, sz * 0.09] }));
  // ruggine colata sul davanti
  for (let i = 0; i < 4; i++) parts.push(...rust(0.02 + R0() * 0.03, 582 + i, { p: [W / 2 - 0.16 - R0() * 0.1, 0.04 + R0() * 0.06, D / 2 + 0.0015], r: [0, 0, R0() * 3] }));
  // caduto all'indietro: la ventola guarda il cielo
  return finish(T(parts, { r: [-PI / 2 + 0.18, 0.0, 0.03] }), 580, { dirt: 0.3, ao: 0.25 });
}

function mPianoforte(): G {
  const W = 1.45, H = 1.25, D = 0.58;
  const lac = 0x1c1a1c, lacL = 0x2e2a2c, brass = 0xc9a24a;
  const kY = 0.72, kD = 0.22; // altezza della tastiera, sporgenza
  const R0 = rng(590);
  const parts: Parts = [
    // cassa: corpo alto dietro, fianchi con i braccioli della tastiera
    part(rbox(W - 0.08, H - 0.05, D - kD, 0.015, 1), lac, { p: [0, H / 2 + 0.025, -kD / 2] }),
    part(rbox(W, 0.04, D - kD + 0.04, 0.015, 1), lacL, { p: [0, H + 0.02, -kD / 2 + 0.01] }),
    // pannello inferiore e zoccolo
    part(rbox(W - 0.1, kY - 0.1, 0.03, 0.01, 1), lacL, { p: [0, kY / 2 - 0.01, -kD + 0.04 + D / 2 - 0.02] }),
    part(rbox(W, 0.06, D + 0.02, 0.01, 1), lac, { p: [0, 0.03, 0] }),
  ];
  for (const sx of [-1, 1]) {
    parts.push(part(rbox(0.045, H, D - kD, 0.012, 1), lac, { p: [sx * (W / 2 - 0.0225), H / 2, -kD / 2] }));
    // braccioli fino alla tastiera, con la voluta
    parts.push(part(rbox(0.045, 0.14, kD + 0.02, 0.012, 1), lac, { p: [sx * (W / 2 - 0.0225), kY + 0.02, D / 2 - kD / 2] }));
    parts.push(part(cyl(0.02, 0.025, kY - 0.06, 10), lac, { p: [sx * (W / 2 - 0.0225), (kY - 0.06) / 2 + 0.06, D / 2 - 0.03] }));
    parts.push(part(rbox(0.06, 0.04, 0.08, 0.01, 1), lac, { p: [sx * (W / 2 - 0.03), 0.02, D / 2 - 0.03] }));
    // portacandele di ottone
    parts.push(part(cyl(0.035, 0.03, 0.02, 12), brass, { p: [sx * 0.55, 1.05, D / 2 - kD + 0.06] }));
    parts.push(rod([sx * 0.55, 1.05, D / 2 - kD + 0.06], [sx * 0.55, 1.05, D / 2 - kD - 0.01], 0.007, brass, 6));
  }
  // tastiera: letto, tasti bianchi (etichetta), tasti neri, listello
  const kw = W - 0.1;
  parts.push(part(box(kw, 0.03, kD - 0.02), 0x3a3437, { p: [0, kY - 0.02, D / 2 - kD / 2] }));
  parts.push(part(new THREE.PlaneGeometry(kw, 0.15), 0xffffff, { p: [0, kY + 0.0, D / 2 - 0.095], r: [-PI / 2, 0, 0] }, uvOf('piano_keys')));
  parts.push(part(box(kw, 0.02, 0.006), 0xf3efe3, { p: [0, kY - 0.01, D / 2 - 0.02] }));
  const nW = 36, ww = kw / nW;
  for (let i = 0; i < nW - 1; i++) {
    if (![0, 1, 3, 4, 5].includes(i % 7)) continue;
    if (R0() < 0.08) continue; // qualche tasto nero manca
    parts.push(part(box(ww * 0.55, 0.018, 0.09), 0x111012, { p: [-kw / 2 + (i + 1) * ww, kY + 0.009, D / 2 - 0.115] }));
  }
  // tasti bianchi sfondati
  for (const i of [5, 17, 18]) parts.push(part(box(ww * 0.92, 0.014, 0.14), 0xe9e4d4, { p: [-kw / 2 + (i + 0.5) * ww, kY - 0.012, D / 2 - 0.095], r: [0.12, 0, 0] }));
  // coperchio della tastiera aperto, con il marchio
  parts.push(part(rbox(kw, 0.14, 0.02, 0.008, 1), lac, { p: [0, kY + 0.16, D / 2 - kD - 0.02], r: [-0.25, 0, 0] }));
  parts.push(decal('fazzoletti', 0.22, 0.04, { p: [0, kY + 0.1, D / 2 - kD - 0.003], r: [-0.25, 0, 0] }));
  // leggio con lo spartito
  parts.push(part(rbox(0.5, 0.05, 0.03, 0.01, 1), lac, { p: [0, kY + 0.28, D / 2 - kD - 0.015], r: [-0.2, 0, 0] }));
  parts.push(decal('spartito', 0.4, 0.28, { p: [0.03, kY + 0.43, D / 2 - kD + 0.0], r: [-0.18, 0, 0.03] }));
  // pedali d'ottone
  for (let i = -1; i <= 1; i++) parts.push(part(rbox(0.04, 0.02, 0.12, 0.008, 1), brass, { p: [i * 0.09, 0.08, D / 2 + 0.05], r: [0.15, i * 0.1, 0] }));
  // metronomo e vaso sopra, coperchio superiore socchiuso
  parts.push(part(cyl(0.02, 0.07, 0.22, 4), 0x6a3a1e, { p: [0.45, H + 0.15, -0.12], r: [0, PI / 4, 0] }));
  parts.push(rod([0.45, H + 0.06, -0.08], [0.47, H + 0.24, -0.09], 0.004, brass, 4));
  parts.push(part(crease(L([[0.0001, 0], [0.05, 0.0], [0.07, 0.08], [0.04, 0.18], [0.05, 0.22], [0.0001, 0.215]], 14), 40), 0x2a6fb0, { p: [-0.5, H + 0.04, -0.1] }));
  parts.push(part(rbox(W - 0.06, 0.03, 0.2, 0.01, 1), lac, { p: [0, H + 0.08, -0.17], r: [0.35, 0, 0] }));
  // graffi chiari sulla lacca
  for (let i = 0; i < 6; i++) parts.push(part(box(0.1 + R0() * 0.2, 0.004, 0.001), 0x6a666a, { p: [(R0() - 0.5) * 1.1, 0.25 + R0() * 0.35, D / 2 - kD + 0.04 + 0.016], r: [0, 0, (R0() - 0.5) * 0.8] }));
  // una gamba anteriore spezzata: pende in avanti a destra
  return finish(T(parts, { r: [0.0, 0.0, -0.06] }), 590, { dirt: 0.2, ao: 0.3, tint: 0x4a4030 });
}

// ---------------------------------------------------------------- varietà: enormi (tier 5)
function mApe(): G {
  const body = 0x7aa66a, bodyD = 0x648c56, black = 0x1d1f22;
  const R0 = rng(600);
  const parts: Parts = [];
  // cabina: muso tondo, tetto, parabrezza, porte aperte
  const cz = 0.78, cw = 1.22, ch = 1.18, cy0 = 0.42;
  parts.push(part(rbox(cw, ch, 0.95, 0.2, 3), body, { p: [0, cy0 + ch / 2, cz] }));
  parts.push(part(rbox(cw + 0.02, 0.08, 1.0, 0.04, 2), bodyD, { p: [0, cy0 + ch + 0.02, cz - 0.02] }));
  parts.push(part(new THREE.PlaneGeometry(cw - 0.2, 0.52, 1, 2), GLASS_D, { p: [0, cy0 + ch - 0.3, cz + 0.462], r: [-0.12, 0, 0] }));
  parts.push(part(new THREE.PlaneGeometry(0.1, 0.42), 0x9cc3d6, { p: [-0.3, cy0 + ch - 0.3, cz + 0.468], r: [-0.12, 0, -0.5] }));
  for (const sx of [-1, 1]) {
    // finestrino laterale e vano porta
    parts.push(part(new THREE.PlaneGeometry(0.5, 0.42), GLASS_D, { p: [sx * (cw / 2 + 0.002), cy0 + ch - 0.32, cz + 0.05], r: [0, (sx * PI) / 2, 0] }));
    parts.push(part(new THREE.PlaneGeometry(0.5, 0.55), 0x23262a, { p: [sx * (cw / 2 + 0.002), cy0 + 0.35, cz + 0.05], r: [0, (sx * PI) / 2, 0] }));
    // freccia sul tetto
    parts.push(part(rbox(0.06, 0.05, 0.1, 0.02, 1), 0xf29a2e, { p: [sx * (cw / 2 - 0.02), cy0 + ch - 0.03, cz + 0.45] }));
  }
  // una porta aperta, appesa
  parts.push(part(rbox(0.04, 0.95, 0.55, 0.03, 1), body, { p: [cw / 2 + 0.28, cy0 + 0.55, cz + 0.42], r: [0, 1.3, 0] }));
  // muso: faro unico, scudo con il marchio, parafango e ruota davanti
  parts.push(part(cyl(0.11, 0.12, 0.06, 18), CHROME, { p: [0, cy0 + 0.52, cz + 0.49], r: [PI / 2, 0, 0] }));
  parts.push(part(new THREE.CircleGeometry(0.095, 18), 0xfff4c8, { p: [0, cy0 + 0.52, cz + 0.521] }));
  parts.push(decal('piaggiola', 0.26, 0.065, { p: [0, cy0 + 0.25, cz + 0.477] }));
  parts.push(part(rbox(0.2, 0.08, 0.06, 0.02, 1), 0xc0c6cc, { p: [0, cy0 + 0.73, cz + 0.48] }));
  const fz = cz + 0.3;
  parts.push(part(torus(0.27, 0.06, 6, 14, PI), bodyD, { p: [0, 0.25, fz], r: [0, PI / 2, 0], s: [1, 1, 1.3] }));
  parts.push(...T(carWheel(0.22, 0.13), { p: [0.06, 0.22, fz] }));
  // interno: manubrio e sedile
  parts.push(rod([0, cy0 + 0.3, cz + 0.3], [0, cy0 + 0.75, cz + 0.12], 0.025, black, 8));
  parts.push(rod([-0.28, cy0 + 0.78, cz + 0.08], [0.28, cy0 + 0.78, cz + 0.08], 0.018, black, 8));
  parts.push(part(rbox(0.9, 0.12, 0.35, 0.04, 2), 0x5a3a26, { p: [0, cy0 + 0.3, cz - 0.2] }));
  // telaio e cassone con le sponde, la sponda dietro aperta
  const bz0 = -1.32, bz1 = 0.3, bw = 1.3, by = 0.62;
  parts.push(part(box(0.5, 0.18, 1.8), 0x3a3f45, { p: [0, 0.44, -0.4] }));
  parts.push(part(rbox(bw, 0.06, bz1 - bz0, 0.015, 1), bodyD, { p: [0, by, (bz0 + bz1) / 2] }));
  for (const sx of [-1, 1]) {
    parts.push(part(rbox(0.04, 0.32, bz1 - bz0, 0.012, 1), body, { p: [sx * (bw / 2 - 0.02), by + 0.19, (bz0 + bz1) / 2] }));
    for (let i = 0; i < 2; i++) parts.push(part(box(0.045, 0.02, bz1 - bz0 - 0.04), bodyD, { p: [sx * (bw / 2 - 0.02), by + 0.12 + i * 0.12, (bz0 + bz1) / 2] }));
  }
  parts.push(part(rbox(bw, 0.32, 0.04, 0.012, 1), body, { p: [0, by + 0.19, bz1 - 0.02] }));
  parts.push(part(rbox(bw, 0.32, 0.04, 0.012, 1), body, { p: [0, by - 0.17, bz0 - 0.05], r: [-0.18, 0, 0] }));
  parts.push(decal('plate', 0.3, 0.066, { p: [0, by - 0.2, bz0 - 0.077], r: [-0.18, PI, 0] }));
  // ruote dietro e parafanghi
  for (const sx of [-1, 1]) {
    parts.push(...T(carWheel(0.22, 0.14), { p: [sx * 0.58, 0.22, -0.85], r: [0, sx < 0 ? PI : 0, 0] }));
    parts.push(part(torus(0.27, 0.04, 5, 12, PI), bodyD, { p: [sx * 0.6, 0.3, -0.85], r: [0, PI / 2, 0], s: [1, 1, 1.4] }));
    parts.push(part(rbox(0.12, 0.1, 0.04, 0.02, 1), 0xc4232a, { p: [sx * 0.52, by - 0.04, bz0 - 0.02] }));
  }
  // carico: cassette di legno con le arance, una bombola, un'anguria
  const crate = (t: Xf, fruit: number): Parts => {
    const g: Parts = [];
    for (const sz of [-1, 1]) {
      g.push(part(box(0.5, 0.05, 0.015), 0xc9a56a, { p: [0, 0.04, sz * 0.17] }));
      g.push(part(box(0.5, 0.05, 0.015), 0xc9a56a, { p: [0, 0.13, sz * 0.17] }));
    }
    for (const sx of [-1, 1]) g.push(part(box(0.015, 0.2, 0.35), 0xb89356, { p: [sx * 0.24, 0.1, 0] }));
    g.push(part(box(0.48, 0.01, 0.33), 0xb89356, { p: [0, 0.01, 0] }));
    for (let i = 0; i < 6; i++) g.push(part(sphere(0.06, 6, 4), fruit, { p: [-0.15 + (i % 3) * 0.15, 0.13, i < 3 ? -0.07 : 0.07] }));
    return T(g, t);
  };
  parts.push(...crate({ p: [-0.3, by + 0.03, -0.1], r: [0, 0.1, 0] }, 0xf28a1e));
  parts.push(...crate({ p: [0.3, by + 0.03, -0.12], r: [0, -0.05, 0] }, 0xf28a1e));
  parts.push(...crate({ p: [0.05, by + 0.24, -0.15], r: [0, 0.4, 0.05] }, 0xd8352a));
  parts.push(part(capsule(0.15, 0.4, 3), 0xd94a2a, { p: [-0.25, by + 0.18, -0.85], r: [PI / 2, 0.3, 0] }));
  parts.push(part(sphere(0.2, 12, 8), 0x2f7a3a, { p: [0.32, by + 0.17, -0.85], s: [1, 0.85, 1.2] }));
  // ruggine e graffi
  for (let i = 0; i < 6; i++) {
    const sx = R0() < 0.5 ? -1 : 1;
    parts.push(...rust(0.05 + R0() * 0.06, 601 + i, { p: [sx * (cw / 2 + 0.003), cy0 + 0.12 + R0() * 0.3, cz - 0.2 + R0() * 0.4], r: [0, (sx * PI) / 2, R0() * 3] }));
  }
  return finish(T(parts, { r: [0.0, 0, 0.04] }), 600, { dirt: 0.3, ao: 0.3 });
}

function mBarca(): G {
  const Lb = 5.6, W = 1.9, Hh = 0.86;
  const maho = 0x7a3b1e, mahoL = 0x9a5130, white = 0xefede6;
  const R0 = rng(610);
  const hw = (t: number) => {
    let k = t < 0.55 ? 1 : Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.45) ** 2));
    k *= 0.9 + 0.1 * Math.min(1, t / 0.25);
    return Math.max(0.012, (W / 2) * k);
  };
  const ytop = (t: number) => Hh + 0.14 * t * t;
  const ybot = (t: number) => 0.38 * Math.max(0, (t - 0.55) / 0.45) ** 2;
  /** Porta un punto della scatola unitaria (x,y in -0.5..0.5, z in -0.5..0.5) sullo scafo. */
  const hull = (p: THREE.Vector3) => {
    const t = p.z + 0.5, yn = p.y + 0.5, xn = p.x * 2;
    const h = hw(t) * (0.82 + 0.18 * yn);
    const bot = ybot(t) + 0.24 * Math.abs(xn);
    p.set(xn * h, bot + (ytop(t) - bot) * yn, (t - 0.5) * Lb);
  };
  const shell = warp(new THREE.BoxGeometry(1, 1, 1, 6, 4, 26), hull, 38);
  const parts: Parts = [part(shell, maho)];
  paint(parts[0], (p) => (p.y < 0.3 + 0.1 * ((p.z / Lb) + 0.5) ** 2 ? white : p.y < 0.36 + 0.1 * ((p.z / Lb) + 0.5) ** 2 ? 0x1f3f7a : maho));
  // coperta a doghe con i comenti chiari
  const dk = new THREE.PlaneGeometry(1, 1, 6, 26);
  dk.rotateX(-PI / 2);
  dk.translate(0, 0.5, 0);
  const deck = warp(dk, (p) => {
    hull(p);
    p.y += 0.006;
    // bombatura
    p.y += 0.05 * (1 - (p.x / (W / 2)) ** 2);
  }, 30);
  // uv: u sulla larghezza, v sulla lunghezza (dalla geometria originale)
  parts.push(part(deck, 0xffffff, {}, uvOf('rivva_deck')));
  // pozzetto: due sedili color crema, cruscotto, volante, parabrezza cromato
  const ty = (z: number) => ytop(z / Lb + 0.5) + 0.06;
  parts.push(part(new THREE.PlaneGeometry(1.3, 1.3), 0x2a2420, { p: [0, ty(-0.3) + 0.012, -0.3], r: [-PI / 2, 0, 0] }));
  for (const z of [-0.65, 0.05]) {
    parts.push(part(puff(rbox(1.3, 0.16, 0.42, 0.05, 2), 1.3, 0.16, 0.42, 0.1), 0xe8dcc0, { p: [0, ty(z) + 0.06, z] }));
    parts.push(part(puff(rbox(1.3, 0.34, 0.12, 0.05, 2), 1.3, 0.34, 0.12, 0.1), 0xe8dcc0, { p: [0, ty(z) + 0.22, z - 0.2], r: [-0.18, 0, 0] }));
  }
  parts.push(part(rbox(1.4, 0.06, 1.45, 0.02, 1), mahoL, { p: [0, ty(-0.3) - 0.02, -0.3] }));
  const wz = 0.55, wy = ty(wz);
  parts.push(part(rbox(1.2, 0.18, 0.2, 0.04, 2), mahoL, { p: [0, wy + 0.05, wz] }));
  parts.push(part(torus(0.15, 0.015, 5, 18), 0xf3efe3, { p: [-0.35, wy + 0.3, wz - 0.15], r: [-0.9, 0, 0] }));
  parts.push(rod([-0.35, wy + 0.12, wz - 0.02], [-0.35, wy + 0.3, wz - 0.15], 0.015, CHROME, 6));
  const ws = warp(new THREE.PlaneGeometry(1.5, 0.36, 8, 1), (p) => {
    p.z -= 0.45 * (p.x / 0.75) ** 2;
  }, 50);
  parts.push(part(ws, 0x9cc3d6, { p: [0, wy + 0.3, wz + 0.12], r: [-0.35, 0, 0] }));
  parts.push(part(tb([[-0.75, wy + 0.1, wz - 0.33], [-0.4, wy + 0.47, wz + 0.05], [0, wy + 0.47, wz + 0.17], [0.4, wy + 0.47, wz + 0.05], [0.75, wy + 0.1, wz - 0.33]], 0.018, 24, 5), CHROME));
  // cofano motore a poppa con le prese d'aria, bitte, asta con la bandiera, salvagente
  parts.push(part(rbox(1.1, 0.06, 1.0, 0.03, 2), mahoL, { p: [0, ty(-1.6) + 0.01, -1.6] }));
  for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) parts.push(part(rbox(0.25, 0.05, 0.1, 0.02, 1), CHROME, { p: [sx * 0.35, ty(-1.6) + 0.05, -1.75 + i * 0.3] }));
  parts.push(part(rbox(0.12, 0.05, 0.05, 0.015, 1), CHROME, { p: [0, ty(2.35) + 0.04, 2.35] }));
  parts.push(rod([0, ty(-2.72), -2.72], [0, ty(-2.72) + 0.9, -2.86], 0.014, CHROME, 6));
  for (let i = 0; i < 3; i++) parts.push(part(new THREE.PlaneGeometry(0.14, 0.3), [0x1a8f3c, 0xf5f5f0, 0xd8202a][i], { p: [0, ty(-2.72) + 0.72, -2.94 - i * 0.14 + 0.0], r: [0, PI / 2, 0] }));
  for (let i = 0; i < 3; i++) parts.push(part(new THREE.PlaneGeometry(0.14, 0.3), [0x1a8f3c, 0xf5f5f0, 0xd8202a][i], { p: [0, ty(-2.72) + 0.72, -2.94 - i * 0.14], r: [0, -PI / 2, 0] }));
  parts.push(part(torus(0.24, 0.06, 6, 20), 0xf3f1ea, { p: [1.25, 0.06, -1.2], r: [PI / 2, 0, 0] }));
  for (let i = 0; i < 4; i++) parts.push(part(torus(0.24, 0.062, 6, 3, 0.4), 0xd8202a, { p: [1.25, 0.06, -1.2], r: [PI / 2, 0, (i * PI) / 2] }));
  // scritte sulle murate verso prua, falla e doghe mancanti
  for (const sx of [-1, 1]) {
    const yAt = (t: number) => (ybot(t) + 0.24 + ytop(t)) / 2 + 0.12;
    const xAt = (t: number) => {
      const bot = ybot(t) + 0.24, yn = (yAt(t) - bot) / (ytop(t) - bot);
      return hw(t) * (0.82 + 0.18 * yn) + 0.012;
    };
    const t0 = 0.665, t1 = 0.775, z0 = (t0 - 0.5) * Lb, z1 = (t1 - 0.5) * Lb, x0 = xAt(t0), x1 = xAt(t1);
    parts.push(orient(decal('rivva', 0.6, 0.15, {}), [(sx * (x0 + x1)) / 2, (yAt(t0) + yAt(t1)) / 2, (z0 + z1) / 2], [sx * (x0 - x1), 0, -sx * (z1 - z0)], [sx * (z1 - z0), 0, x0 - x1]));
  }
  parts.push(spot(0.2, 611, 0x15110e, { p: [hw(0.4) * 0.93 + 0.002, 0.55, (0.4 - 0.5) * Lb], r: [0, PI / 2, 0.4] }));
  for (let i = 0; i < 3; i++) parts.push(spot(0.12 + R0() * 0.1, 612 + i, 0x6a5a48, { p: [(R0() - 0.5) * 0.9, ty(1.4) + 0.012, 1.0 + R0() * 1.0], r: [-PI / 2, 0, R0() * 3] }));
  // incagliata, inclinata sulla chiglia
  return finish(T(parts, { r: [0.03, 0, 0.22] }), 610, { dirt: 0.25, ao: 0.25, tint: 0x6a5a40 });
}

function mCabina(): G {
  const W = 0.95, D = 0.95, H = 2.3;
  const alu = 0xa9b0b8, aluD = 0x7d858e;
  const R0 = rng(620);
  const parts: Parts = [
    part(rbox(W + 0.06, 0.08, D + 0.06, 0.02, 1), aluD, { p: [0, 0.04, 0] }),
    part(rbox(W + 0.08, 0.36, D + 0.08, 0.03, 2), alu, { p: [0, H - 0.18, 0] }),
    part(rbox(W + 0.12, 0.05, D + 0.12, 0.02, 1), aluD, { p: [0, H + 0.02, 0] }),
  ];
  // insegna sui quattro lati
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2;
    parts.push(decal('telefono', W - 0.02, 0.24, { p: [Math.sin(a) * (D / 2 + 0.042), H - 0.18, Math.cos(a) * (D / 2 + 0.042)], r: [0, a, 0] }));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(rbox(0.06, H - 0.4, 0.06, 0.015, 1), alu, { p: [sx * (W / 2), H / 2 - 0.1, sz * (D / 2)] }));
  // pareti: vetri con traverso, la parete dietro col telefono è piena in basso
  const pane = (t: Xf, broken: boolean): Parts => {
    const g: Parts = [part(new THREE.PlaneGeometry(W - 0.06, 1.55), 0x8fb3c4, { p: [0, 0.35, 0] }), part(box(W - 0.06, 0.05, 0.03), alu, { p: [0, -0.45, 0] })];
    g.push(part(new THREE.PlaneGeometry(0.08, 1.3), 0xdcebf5, { p: [-0.2, 0.4, 0.002], r: [0, 0, -0.25] }));
    if (broken) g.push(part(new THREE.PlaneGeometry(W - 0.07, 1.54), 0xffffff, { p: [0, 0.35, 0.003] }, uvOf('crepe')));
    g.push(part(new THREE.PlaneGeometry(W - 0.06, 0.55), aluD, { p: [0, -0.75, 0] }));
    return T(g, t);
  };
  parts.push(...pane({ p: [0, 1.1, -D / 2], r: [0, PI, 0] }, false));
  parts.push(...pane({ p: [W / 2, 1.1, 0], r: [0, PI / 2, 0] }, true));
  parts.push(...pane({ p: [-W / 2, 1.1, 0], r: [0, -PI / 2, 0] }, false));
  for (const t of [{ p: [0, 1.1, -D / 2], r: [0, 0, 0] }, { p: [W / 2, 1.1, 0], r: [0, -PI / 2, 0] }, { p: [-W / 2, 1.1, 0], r: [0, PI / 2, 0] }] as Xf[])
    parts.push(...T([part(new THREE.PlaneGeometry(W - 0.06, 2.1), 0x6f8a98, { p: [0, 0.1, 0.002] })], t));
  // la porta è sparita: solo i cardini
  for (const y of [0.4, 1.9]) parts.push(part(rbox(0.04, 0.08, 0.04, 0.01, 1), aluD, { p: [W / 2 - 0.02, y, D / 2 + 0.03] }));
  // telefono sulla parete di fondo, cornetta che penzola col filo a spirale, mensola, elenco
  parts.push(part(rbox(0.3, 0.45, 0.14, 0.03, 2), 0x8a9299, { p: [0, 1.45, -D / 2 + 0.1] }));
  parts.push(decal('phone_face', 0.24, 0.36, { p: [0, 1.45, -D / 2 + 0.1705] }));
  parts.push(part(rbox(0.06, 0.24, 0.06, 0.02, 1), 0x2b2d31, { p: [0.12, 1.0, -D / 2 + 0.25], r: [0.3, 0, 0.2] }));
  const coil: V3t[] = [];
  for (let i = 0; i <= 50; i++) {
    const t = i / 50, a = i * 1.3;
    coil.push([0.1 + Math.cos(a) * 0.015 + 0.02 * t, 1.25 - t * 0.17 + Math.sin(a) * 0.015, -D / 2 + 0.17 + t * 0.06]);
  }
  parts.push(part(tb(coil, 0.005, 80, 4), 0x2b2d31));
  parts.push(part(rbox(0.5, 0.03, 0.3, 0.01, 1), aluD, { p: [0, 0.95, -D / 2 + 0.15] }));
  parts.push(part(rbox(0.22, 0.05, 0.28, 0.01, 1), 0xf2d64a, { p: [-0.1, 0.05, 0.1], r: [0, 0.4, 0] }));
  // adesivi, scritte e ruggine
  for (let i = 0; i < 4; i++) parts.push(...rust(0.04 + R0() * 0.05, 621 + i, { p: [(R0() - 0.5) * 0.8, H - 0.18 + (R0() - 0.5) * 0.2, D / 2 + 0.045], r: [0, 0, R0() * 3] }));
  // ancora in piedi, ma storta (ha perso un bullone del basamento)
  return finish(T(parts, { r: [-0.05, 0, 0.07] }), 620, { dirt: 0.3, ao: 0.25 });
}

/** Gomma da trattore con i tasselli a V. Asse lungo x. */
function tractorWheel(r: number, w: number, lugs: number, rim: number): Parts {
  const seg = 24;
  const tyre = crease(L([[r * 0.62, -w * 0.45], [r * 0.8, -w * 0.5], [r * 0.95, -w * 0.47], [r * 0.985, -w * 0.3], [r * 0.985, w * 0.3], [r * 0.95, w * 0.47], [r * 0.8, w * 0.5], [r * 0.62, w * 0.45]], seg), 40);
  const parts: Parts = [part(tyre, RUBBER), part(cyl(r * 0.62, r * 0.62, w * 0.75, 20), rim), part(cyl(r * 0.25, r * 0.25, w * 0.85, 12), 0x8a9097)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    parts.push(part(cyl(r * 0.04, r * 0.04, w * 0.9, 6), 0x5a6067, { p: [Math.sin(a) * r * 0.38, 0, Math.cos(a) * r * 0.38] }));
  }
  for (let i = 0; i < lugs; i++)
    for (const side of [-1, 1]) {
      const a = ((i + (side > 0 ? 0.5 : 0)) / lugs) * PI * 2;
      parts.push(part(box(r * 0.1, w * 0.46, r * 0.09), 0x26272b, { p: [Math.sin(a) * r * 0.99, side * w * 0.22, Math.cos(a) * r * 0.99], r: [0, a, side * 0.55] }));
    }
  return T(parts, { r: [0, 0, -PI / 2] });
}

function mTrattore(): G {
  const orange = 0xe8762a, orangeD = 0xc85f1e, grey = 0x4a4f55, black = 0x1d1f22;
  const R0 = rng(630);
  const rr = 0.72, rw = 0.42, fr = 0.4, rzW = -0.65, fzW = 1.35;
  const parts: Parts = [
    // blocco motore e trasmissione
    part(rbox(0.62, 0.5, 2.1, 0.06, 1), grey, { p: [0, 0.72, 0.35] }),
    part(rbox(0.9, 0.55, 0.7, 0.08, 1), grey, { p: [0, 0.75, rzW] }),
    // cofano arancione con la mascherina
    part(rbox(0.72, 0.52, 1.6, 0.12, 2), orange, { p: [0, 1.2, 0.85] }),
    part(rbox(0.66, 0.5, 0.06, 0.04, 1), 0x2b2d31, { p: [0, 1.15, 1.66] }),
  ];
  for (let i = 0; i < 7; i++) parts.push(part(box(0.02, 0.42, 0.02), 0x8a9097, { p: [-0.24 + i * 0.08, 1.15, 1.695] }));
  for (const sx of [-1, 1]) {
    parts.push(part(cyl(0.07, 0.07, 0.06, 14), CHROME, { p: [sx * 0.3, 1.32, 1.66], r: [PI / 2, 0, 0] }));
    parts.push(part(new THREE.CircleGeometry(0.06, 14), 0xfff4c8, { p: [sx * 0.3, 1.32, 1.692] }));
    parts.push(decal('lambroghino', 0.9, 0.18, { p: [sx * 0.362, 1.22, 0.85], r: [0, (sx * PI) / 2, 0] }));
    // griglie laterali del cofano
    for (let i = 0; i < 4; i++) parts.push(part(box(0.005, 0.03, 0.3), 0x2b2d31, { p: [sx * 0.361, 1.05 + i * 0.05, 1.35] }));
  }
  parts.push(part(rbox(0.8, 0.04, 0.3, 0.015, 1), orangeD, { p: [0, 1.46, 0.85 + 0.65] }));
  // scarico verticale col cappello, filtro dell'aria
  parts.push(rod([0.2, 1.4, 1.2], [0.2, 2.3, 1.2], 0.045, black, 10));
  parts.push(part(cyl(0.06, 0.06, 0.02, 10), black, { p: [0.2, 2.33, 1.22], r: [0.6, 0, 0] }));
  parts.push(part(cyl(0.09, 0.09, 0.35, 12), black, { p: [-0.2, 1.6, 1.25] }));
  // posto di guida: cruscotto, volante, sedile a padella sulla molla, parafanghi
  parts.push(part(rbox(0.6, 0.45, 0.2, 0.06, 1), orangeD, { p: [0, 1.25, 0.0] }));
  parts.push(rod([0, 1.4, 0.0], [0, 1.7, -0.25], 0.025, black, 8));
  parts.push(part(torus(0.2, 0.018, 5, 20), black, { p: [0, 1.72, -0.27], r: [-0.95, 0, 0] }));
  parts.push(part(cyl(0.025, 0.025, 0.4, 8), black, { p: [0, 1.15, -0.85], r: [0.4, 0, 0] }));
  parts.push(part(puff(rbox(0.42, 0.08, 0.4, 0.04, 2), 0.42, 0.08, 0.4, 0.15), 0x2b2d31, { p: [0, 1.38, -0.95] }));
  parts.push(part(rbox(0.42, 0.3, 0.05, 0.03, 1), 0x2b2d31, { p: [0, 1.55, -1.15], r: [-0.2, 0, 0] }));
  for (const sx of [-1, 1]) {
    const fender = new THREE.Shape();
    fender.absarc(0, 0, rr + 0.1, -0.1, PI * 0.95, false);
    fender.absarc(0, 0, rr + 0.04, PI * 0.95, -0.1, true);
    const fg = new THREE.ExtrudeGeometry(fender, { depth: rw + 0.1, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 16 });
    fg.translate(0, 0, -(rw + 0.1) / 2);
    fg.rotateY(-PI / 2);
    parts.push(part(noUv(fg), orange, { p: [sx * 0.75, rr, rzW] }));
    parts.push(part(rbox(0.36, 0.03, 0.5, 0.01, 1), orangeD, { p: [sx * 0.6, 1.2, rzW - 0.1] }));
    // fanalini dietro
    parts.push(part(rbox(0.08, 0.08, 0.05, 0.02, 1), 0xc4232a, { p: [sx * 0.75, rr + 0.85, rzW - 0.55] }));
  }
  // ruote: dietro grandi, davanti piccole su assale oscillante
  for (const sx of [-1, 1]) parts.push(...T(tractorWheel(rr, rw, 18, 0xe8b02a), { p: [sx * 0.78, rr, rzW], r: [0, sx < 0 ? PI : 0, 0] }));
  parts.push(part(box(1.2, 0.12, 0.14), grey, { p: [0, fr + 0.02, fzW] }));
  for (const sx of [-1, 1]) parts.push(...T(tractorWheel(fr, 0.2, 12, 0xe8b02a), { p: [sx * 0.66, fr, fzW], r: [0, sx < 0 ? PI : 0, 0] }));
  // attacco a tre punti dietro e presa di forza
  for (const sx of [-1, 1]) parts.push(rod([sx * 0.25, 0.75, rzW - 0.3], [sx * 0.35, 0.45, rzW - 0.9], 0.03, grey, 6));
  parts.push(rod([0, 1.05, rzW - 0.3], [0, 0.85, rzW - 0.85], 0.025, grey, 6));
  parts.push(part(cyl(0.04, 0.04, 0.12, 8), CHROME, { p: [0, 0.7, rzW - 0.4], r: [PI / 2, 0, 0] }));
  // fango e ruggine
  for (let i = 0; i < 6; i++) {
    const sx = R0() < 0.5 ? -1 : 1;
    parts.push(...rust(0.04 + R0() * 0.06, 631 + i, { p: [sx * 0.363, 1.05 + R0() * 0.25, 0.3 + R0() * 1.1], r: [0, (sx * PI) / 2, R0() * 3] }));
  }
  for (let i = 0; i < 3; i++) parts.push(spot(0.08 + R0() * 0.06, 640 + i, 0x5a4630, { p: [(R0() - 0.5) * 0.4, 1.461, 0.4 + R0() * 0.9], r: [-PI / 2, 0, R0() * 3] }));
  return finish(T(parts, { r: [0.0, 0, 0.025] }), 630, { dirt: 0.35, ao: 0.3, tint: 0x5a4630 });
}

// ---------------------------------------------------------------- varietà: colossali (tier 6)
/** Trave a sezione rettangolare da a a b (w lungo x locale, d lungo z locale). */
function beam(a: V3t, b: V3t, w: number, d: number, color: number, r = 0.02): G {
  const A = new V3(...a), B = new V3(...b);
  const dir = B.clone().sub(A);
  const len = dir.length();
  dir.normalize();
  const ref = Math.abs(dir.z) < 0.9 ? new V3(0, 0, 1) : new V3(1, 0, 0);
  const x = new V3().crossVectors(dir, ref).normalize();
  const z = new V3().crossVectors(x, dir);
  const m = new THREE.Matrix4().makeBasis(x, dir, z).setPosition(A.add(B).multiplyScalar(0.5));
  const g = part(rbox(w, len, d, r, 1), color);
  g.applyMatrix4(m);
  return g;
}

function mAutobus(): G {
  const L0 = 12, W = 2.5, y0 = 0.4, y1 = 3.0;
  const orange = 0xe8701f, orangeD = 0xc85d18, black = 0x1d1f22, grey = 0x8a9097;
  const R0 = rng(650);
  const H = y1 - y0, zf = L0 / 2, zr = -L0 / 2;
  const parts: Parts = [
    part(rbox(W, H, L0, 0.14, 2), orange, { p: [0, y0 + H / 2, 0] }),
    // fascia scura in basso, tetto chiaro col condizionatore e le botole
    part(rbox(W + 0.02, 0.28, L0 - 0.3, 0.05, 1), 0x3a3c40, { p: [0, y0 + 0.14, 0] }),
    part(rbox(1.7, 0.28, 2.8, 0.08, 2), 0xd9dad6, { p: [0, y1 + 0.14, -0.5] }),
    part(rbox(0.9, 0.08, 0.9, 0.03, 1), 0xd9dad6, { p: [0, y1 + 0.04, 3.4] }),
    part(rbox(0.9, 0.08, 0.9, 0.03, 1), 0xd9dad6, { p: [0, y1 + 0.04, -3.9], r: [0.25, 0, 0] }),
  ];
  // finestrini: fascia di vetro con i montanti, alcuni rotti
  const wy0 = 1.35, wy1 = 2.5, wc = (wy0 + wy1) / 2, wh = wy1 - wy0;
  for (const sx of [-1, 1]) {
    parts.push(part(new THREE.PlaneGeometry(L0 - 1.0, wh), GLASS_D, { p: [sx * (W / 2 + 0.003), wc, -0.2], r: [0, (sx * PI) / 2, 0] }));
    for (let i = 0; i <= 8; i++) parts.push(part(box(0.03, wh + 0.04, 0.12), orange, { p: [sx * (W / 2 + 0.012), wc, -5.7 + i * 1.375] }));
    parts.push(part(box(0.03, 0.06, L0 - 1.0), black, { p: [sx * (W / 2 + 0.01), wy1 + 0.04, -0.2] }));
    parts.push(part(box(0.03, 0.06, L0 - 1.0), black, { p: [sx * (W / 2 + 0.01), wy0 - 0.04, -0.2] }));
    // riflessi
    for (let i = 0; i < 3; i++) parts.push(part(new THREE.PlaneGeometry(0.2, wh * 0.85), 0x9cc3d6, { p: [sx * (W / 2 + 0.006), wc, -4 + i * 3.1 + R0()], r: [0, (sx * PI) / 2, -0.4 * sx] }));
  }
  for (const [sx, z] of [[1, -1.85], [-1, 2.25]] as const) parts.push(part(new THREE.PlaneGeometry(1.2, wh - 0.04), 0xffffff, { p: [sx * (W / 2 + 0.007), wc, z], r: [0, (sx * PI) / 2, 0] }, uvOf('crepe')));
  // porte sul lato destro (+x): davanti, in mezzo (aperta), dietro
  for (const [z, open] of [[4.75, false], [0.6, true], [-3.6, false]] as const) {
    parts.push(part(new THREE.PlaneGeometry(1.25, 2.2), open ? 0x15171a : 0x2a3a44, { p: [W / 2 + 0.004, y0 + 1.15, z], r: [0, PI / 2, 0] }));
    parts.push(part(box(0.04, 2.25, 0.06), black, { p: [W / 2 + 0.015, y0 + 1.15, z] }));
    parts.push(part(box(0.04, 2.25, 0.06), black, { p: [W / 2 + 0.015, y0 + 1.15, z - 0.64] }));
    parts.push(part(box(0.04, 2.25, 0.06), black, { p: [W / 2 + 0.015, y0 + 1.15, z + 0.64] }));
    parts.push(part(box(0.04, 0.06, 1.3), black, { p: [W / 2 + 0.015, y0 + 2.26, z] }));
    if (open) {
      parts.push(part(rbox(0.05, 2.15, 0.6, 0.02, 1), 0x2a3a44, { p: [W / 2 + 0.35, y0 + 1.12, z + 0.85], r: [0, 1.1, 0] }));
      // gradini e un palo giallo dentro
      parts.push(part(box(0.5, 0.18, 1.2), 0x3a3c40, { p: [W / 2 - 0.25, y0 + 0.1, z] }));
      parts.push(rod([W / 2 - 0.4, y0 + 0.1, z], [W / 2 - 0.4, y1 - 0.1, z], 0.025, 0xf2c300, 6));
    }
  }
  // muso: parabrezza, display, fari, paraurti, marchio, targa, tergicristalli, specchi a corna
  parts.push(part(new THREE.PlaneGeometry(W - 0.2, 1.4, 1, 2), GLASS_D, { p: [0, 1.85, zf + 0.004] }));
  parts.push(part(new THREE.PlaneGeometry(0.3, 1.2), 0x9cc3d6, { p: [-0.5, 1.85, zf + 0.007], r: [0, 0, -0.45] }));
  parts.push(decal('bus_dest', W - 0.4, 0.22, { p: [0, 2.72, zf + 0.006] }));
  parts.push(part(box(W - 0.3, 0.05, 0.03), black, { p: [0, 2.58, zf + 0.01] }));
  parts.push(rod([-0.9, 1.2, zf + 0.02], [-0.1, 1.55, zf + 0.02], 0.015, black, 4));
  parts.push(rod([0.1, 1.2, zf + 0.02], [0.9, 1.5, zf + 0.02], 0.015, black, 4));
  for (const sx of [-1, 1]) {
    parts.push(part(rbox(0.42, 0.16, 0.06, 0.03, 1), 0xd8dde2, { p: [sx * 0.88, 0.85, zf] }));
    parts.push(part(rbox(0.36, 0.11, 0.03, 0.03, 1), 0xfff4c8, { p: [sx * 0.88, 0.85, zf + 0.03] }));
    parts.push(part(rbox(0.16, 0.4, 0.06, 0.03, 1), 0xc4232a, { p: [sx * 1.0, 0.9, zr] }));
    // specchi retrovisori a corna
    parts.push(part(tb([[sx * (W / 2 - 0.1), 2.6, zf - 0.05], [sx * (W / 2 + 0.25), 2.75, zf + 0.25], [sx * (W / 2 + 0.3), 2.3, zf + 0.5]], 0.025, 10, 5), black));
    parts.push(part(rbox(0.06, 0.4, 0.22, 0.03, 1), black, { p: [sx * (W / 2 + 0.3), 2.1, zf + 0.5] }));
  }
  parts.push(part(rbox(W + 0.04, 0.35, 0.16, 0.06, 1), 0x3a3c40, { p: [0, y0 + 0.17, zf + 0.02] }));
  parts.push(decal('iveko', 0.4, 0.1, { p: [0, 1.05, zf + 0.004] }));
  parts.push(decal('plate', 0.52, 0.11, { p: [0, y0 + 0.2, zf + 0.101] }));
  // coda: lunotto, griglia motore, targa
  parts.push(part(new THREE.PlaneGeometry(W - 0.6, 0.7), GLASS_D, { p: [0, 2.35, zr - 0.004], r: [0, PI, 0] }));
  parts.push(part(rbox(W - 0.5, 0.9, 0.04, 0.02, 1), 0x2b2d31, { p: [0, 1.15, zr - 0.01] }));
  for (let i = 0; i < 8; i++) parts.push(part(box(W - 0.6, 0.03, 0.03), 0x4a4f55, { p: [0, 0.78 + i * 0.1, zr - 0.035] }));
  parts.push(decal('plate', 0.52, 0.11, { p: [0, 0.55, zr - 0.006], r: [0, PI, 0] }));
  // pubblicità sul fianco sinistro, scritte sul destro
  parts.push(decal('bus_ad', 3.4, 0.85, { p: [-W / 2 - 0.004, 0.98, -0.6], r: [0, -PI / 2, 0] }, 0xffffff, 4, 1));
  parts.push(decal('graffiti', 2.6, 0.9, { p: [W / 2 + 0.004, 0.98, -1.6], r: [0, PI / 2, 0] }, 0xffffff, 4, 1));
  // passaruota e ruote (gomma anteriore destra a terra)
  for (const z of [3.65, -2.35])
    for (const sx of [-1, 1]) {
      parts.push(part(new THREE.CircleGeometry(0.62, 16, 0, PI), 0x15171a, { p: [sx * (W / 2 + 0.004), 0.42, z], r: [0, (sx * PI) / 2, 0] }));
      parts.push(part(torus(0.64, 0.07, 5, 14, PI), black, { p: [sx * (W / 2 + 0.02), 0.42, z], r: [0, PI / 2, 0] }));
      parts.push(...T(carWheel(0.52, 0.3, false, 0xc9ced3), { p: [sx * (W / 2 - 0.08), 0.52, z], r: [0, sx < 0 ? PI : 0, 0] }));
    }
  // ruggine e botte
  for (let i = 0; i < 12; i++) {
    const sx = R0() < 0.5 ? -1 : 1;
    parts.push(...rust(0.08 + R0() * 0.12, 651 + i, { p: [sx * (W / 2 + 0.005), y0 + 0.35 + R0() * 0.8, -5.5 + R0() * 11], r: [0, (sx * PI) / 2, R0() * 3] }));
  }
  for (let i = 0; i < 5; i++) parts.push(...rust(0.15 + R0() * 0.2, 670 + i, { p: [(R0() - 0.5) * 2, y1 + 0.002, -5 + R0() * 10], r: [-PI / 2, 0, R0() * 3] }));
  warpParts(parts, (p) => {
    const e = Math.exp(-((p.z - 5.3) ** 2) / 0.4 - ((p.y - 1.0) ** 2) / 0.3);
    if (p.x < -1.0) p.x += 0.15 * e;
  }, 30);
  return finish(T(parts, { r: [0.0, 0, 0.03] }), 650, { dirt: 0.3, ao: 0.3 });
}

function mVagone(): G {
  const Lc = 14, W = 2.85, yb = 1.15, Hb = 2.65, roof = 0.45;
  const white = 0xf2f2ee, green = 0x1a8f3c, red = 0xd8202a, grey = 0x5a6067, dark = 0x2b2d31;
  const R0 = rng(680);
  // sezione: fianchi dritti e tetto a botte, estrusa lungo z
  const sec = new THREE.Shape();
  sec.moveTo(-W / 2, 0);
  sec.lineTo(W / 2, 0);
  sec.lineTo(W / 2, Hb);
  sec.quadraticCurveTo(W / 2, Hb + roof, 0, Hb + roof);
  sec.quadraticCurveTo(-W / 2, Hb + roof, -W / 2, Hb);
  sec.closePath();
  const bodyG = new THREE.ExtrudeGeometry(sec, { depth: Lc, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 8 });
  bodyG.translate(0, 0, -Lc / 2);
  const parts: Parts = [part(noUv(bodyG), white, { p: [0, yb, 0] })];
  // strisce, finestrini, porte su entrambi i lati
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 + 0.065);
    const pl = (w: number, h: number, c: number, y: number, z: number, uv?: [number, number, number, number]) =>
      part(new THREE.PlaneGeometry(w, h), c, { p: [x, yb + y, z], r: [0, (sx * PI) / 2, 0] }, uv);
    parts.push(pl(Lc - 0.2, 0.22, green, 0.55, 0));
    parts.push(pl(Lc - 0.2, 0.06, red, 0.75, 0));
    parts.push(pl(Lc - 3.4, 0.82, dark, 1.6, 0));
    for (let i = 0; i < 10; i++) parts.push(part(box(0.02, 0.86, 0.12), white, { p: [x + sx * 0.005, yb + 1.6, -5.25 + i * 1.166] }));
    parts.push(part(box(0.02, 0.05, Lc - 3.4), 0x9aa1a8, { p: [x + sx * 0.006, yb + 1.18, 0] }));
    for (const z of [-5.95, 5.95]) {
      parts.push(pl(1.2, 2.2, green, 1.15, z));
      parts.push(part(new THREE.PlaneGeometry(0.35, 0.6), GLASS_D, { p: [x + sx * 0.003, yb + 1.75, z - 0.25], r: [0, (sx * PI) / 2, 0] }));
      parts.push(part(new THREE.PlaneGeometry(0.35, 0.6), GLASS_D, { p: [x + sx * 0.003, yb + 1.75, z + 0.25], r: [0, (sx * PI) / 2, 0] }));
      parts.push(part(box(0.02, 2.2, 0.03), dark, { p: [x + sx * 0.004, yb + 1.15, z] }));
      for (const dz of [-0.62, 0.62]) parts.push(rod([x + sx * 0.06, yb + 0.5, z + dz], [x + sx * 0.06, yb + 1.9, z + dz], 0.02, 0xc9ced3, 5));
    }
    parts.push(decal('trenitaglia', 2.2, 0.26, { p: [x + sx * 0.002, yb + 0.95, sx * 2.2], r: [0, (sx * PI) / 2, 0] }, 0xffffff, 2, 1));
    // numero di carrozza
    parts.push(pl(0.35, 0.35, 0xffffff, 2.3, sx * -4.7, subUv('stickers', 3, 2, 2)));
  }
  parts.push(decal('graffiti', 5.0, 1.3, { p: [W / 2 + 0.07, yb + 0.72, -1.8], r: [0, PI / 2, 0] }, 0xffffff, 4, 1));
  parts.push(decal('graffiti', 3.6, 1.0, { p: [-W / 2 - 0.07, yb + 0.6, 3.2], r: [0, -PI / 2, 0] }, 0xffffff, 4, 1));
  // testate: mantice, porta d'intercomunicazione, respingenti, gancio
  for (const sz of [-1, 1]) {
    const z = sz * (Lc / 2 + 0.06);
    parts.push(part(rbox(1.2, 2.3, 0.3, 0.08, 2), 0x23262a, { p: [0, yb + 1.25, z + sz * 0.12] }));
    for (let i = 0; i < 6; i++) parts.push(part(box(1.24, 0.03, 0.31), 0x3a3d42, { p: [0, yb + 0.25 + i * 0.4, z + sz * 0.12] }));
    for (const sx of [-1, 1]) {
      parts.push(part(cyl(0.12, 0.12, 0.45, 12), grey, { p: [sx * 0.88, yb - 0.1, z + sz * 0.22], r: [PI / 2, 0, 0] }));
      parts.push(part(cyl(0.22, 0.22, 0.04, 16), 0x9aa1a8, { p: [sx * 0.88, yb - 0.1, z + sz * 0.45], r: [PI / 2, 0, 0] }));
      parts.push(part(rbox(0.16, 0.16, 0.05, 0.03, 1), red, { p: [sx * 1.15, yb + 0.35, z + sz * 0.01] }));
    }
    parts.push(rod([0, yb - 0.1, z], [0, yb - 0.1, z + sz * 0.5], 0.06, dark, 8));
  }
  // tetto: due condizionatori
  for (const z of [-3.5, 3.5]) parts.push(part(rbox(1.6, 0.3, 2.4, 0.08, 1), 0xb9bdc0, { p: [0, yb + Hb + roof - 0.05, z] }));
  // sottocassa: casse grigie, carrelli con le sale montate
  for (let i = 0; i < 4; i++) parts.push(part(rbox(1.8, 0.45, 1.1, 0.04, 1), grey, { p: [0, yb - 0.25, -2.6 + i * 1.7] }));
  for (const zb of [-4.9, 4.9]) {
    parts.push(part(rbox(2.2, 0.32, 2.7, 0.05, 1), dark, { p: [0, 0.72, zb] }));
    for (const sx of [-1, 1]) for (const dz of [-0.6, 0.6]) parts.push(part(cyl(0.12, 0.12, 0.35, 8), 0x8a6040, { p: [sx * 0.95, 0.95, zb + dz] }));
    for (const dz of [-1.05, 1.05]) {
      parts.push(rod([-0.85, 0.46, zb + dz], [0.85, 0.46, zb + dz], 0.07, grey, 8));
      for (const sx of [-1, 1]) {
        parts.push(part(cyl(0.46, 0.46, 0.12, 18), 0x6a5040, { p: [sx * 0.75, 0.46, zb + dz], r: [0, 0, PI / 2] }));
        parts.push(part(cyl(0.5, 0.5, 0.03, 18), 0x4a3a30, { p: [sx * 0.69, 0.46, zb + dz], r: [0, 0, PI / 2] }));
      }
    }
  }
  // un pezzo di binario sotto, storto
  const track: Parts = [];
  for (const sx of [-1, 1]) {
    track.push(part(box(0.07, 0.15, 16), 0x7a6a5a, { p: [sx * 0.75, -0.05, 0] }));
    track.push(part(box(0.14, 0.03, 16), 0x6a5a4a, { p: [sx * 0.75, -0.12, 0] }));
  }
  for (let i = 0; i < 24; i++) track.push(part(box(2.5, 0.16, 0.26), 0x8a7a64, { p: [0, -0.2, -7.6 + i * 0.66], r: [0, (R0() - 0.5) * 0.08, 0] }));
  T(track, { r: [0, 0.05, 0], p: [0.3, 0, 0] });
  // ruggine e sporco
  for (let i = 0; i < 10; i++) {
    const sx = R0() < 0.5 ? -1 : 1;
    parts.push(...rust(0.1 + R0() * 0.15, 681 + i, { p: [sx * (W / 2 + 0.068), yb + 0.15 + R0() * 0.3, -6 + R0() * 12], r: [0, (sx * PI) / 2, R0() * 3] }));
  }
  // deragliato: la cassa si piega su un fianco, appoggiata al binario
  T(parts, { r: [0, 0, 0.09], p: [0, 0.18, 0] });
  return finish([...parts, ...track], 680, { dirt: 0.3, ao: 0.3, tint: 0x5a4a38 });
}

function mEscavatore(): G {
  const yel = 0xf2b705, yelD = 0xd29a04, dark = 0x2b2d31, steel = 0x5a6067;
  const R0 = rng(690);
  const parts: Parts = [];
  // cingoli: profilo a stadio estruso, costole, ruote
  const tl = 3.6, th = 0.85, tr = th / 2;
  const stadium: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -PI / 2 + (i / 8) * PI;
    stadium.push([tl / 2 - tr + Math.cos(a) * tr, tr + Math.sin(a) * tr]);
  }
  for (let i = 0; i <= 8; i++) {
    const a = PI / 2 + (i / 8) * PI;
    stadium.push([-tl / 2 + tr + Math.cos(a) * tr, tr + Math.sin(a) * tr]);
  }
  for (const sx of [-1, 1]) {
    const x = sx * 1.05;
    parts.push(part(sideExtrude(stadium, 0.6, 0.02, 2), dark, { p: [x, 0, 0] }));
    parts.push(part(rbox(0.5, 0.42, tl - 0.8, 0.06, 1), yelD, { p: [x, tr, 0] }));
    for (const z of [tl / 2 - tr, -(tl / 2 - tr)]) parts.push(part(cyl(tr - 0.06, tr - 0.06, 0.62, 16), steel, { p: [x, tr, z], r: [0, 0, PI / 2] }));
    for (let i = 0; i < 5; i++) parts.push(part(cyl(0.11, 0.11, 0.62, 10), steel, { p: [x, 0.14, -1.0 + i * 0.5], r: [0, 0, PI / 2] }));
    for (let i = 0; i < 14; i++) {
      const z = -tl / 2 + tr + (i / 13) * (tl - 2 * tr);
      parts.push(part(box(0.62, 0.05, 0.06), 0x1d1f22, { p: [x, th + 0.02, z] }));
      parts.push(part(box(0.62, 0.05, 0.06), 0x1d1f22, { p: [x, -0.02, z] }));
    }
  }
  parts.push(part(box(1.5, 0.35, 1.4), yelD, { p: [0, 0.55, 0] }));
  // torretta girata: casa, contrappeso, cabina, braccio a terra
  const up: Parts = [
    part(cyl(0.85, 0.85, 0.16, 20), dark, { p: [0, 0.08, 0] }),
    part(rbox(2.4, 0.95, 2.4, 0.08, 2), yel, { p: [0.0, 0.62, -0.35] }),
    part(rbox(2.4, 0.85, 0.6, 0.25, 2), yelD, { p: [0, 0.6, -1.75] }),
    decal('kaputtpillar', 1.6, 0.27, { p: [0, 0.65, -2.052], r: [0, PI, 0] }),
    // cofano motore con le griglie e lo scarico
    part(rbox(1.2, 0.08, 1.0, 0.03, 1), yelD, { p: [0.5, 1.12, -1.0] }),
    rod([0.85, 1.1, -0.7], [0.85, 1.65, -0.7], 0.06, dark, 8),
  ];
  for (let i = 0; i < 6; i++) up.push(part(box(1.0, 0.012, 0.04), dark, { p: [0.5, 1.165, -1.4 + i * 0.15] }));
  // cabina a sinistra davanti
  const cx = -0.7, cz = 0.4, cyb = 1.1;
  up.push(part(rbox(0.95, 1.55, 1.3, 0.08, 2), yel, { p: [cx, cyb + 0.77, cz] }));
  up.push(part(rbox(0.97, 0.12, 1.32, 0.04, 1), dark, { p: [cx, cyb + 0.06, cz] }));
  up.push(part(new THREE.PlaneGeometry(0.8, 1.2), 0xffffff, { p: [cx, cyb + 0.85, cz + 0.652] }, uvOf('crepe')));
  for (const sx of [-1, 1]) {
    up.push(part(new THREE.PlaneGeometry(1.1, 1.0), 0x3d5868, { p: [cx + sx * 0.477, cyb + 0.95, cz], r: [0, (sx * PI) / 2, 0] }));
    up.push(part(new THREE.PlaneGeometry(0.06, 1.0), yel, { p: [cx + sx * 0.479, cyb + 0.95, cz + 0.1], r: [0, (sx * PI) / 2, 0] }));
  }
  up.push(part(new THREE.PlaneGeometry(0.8, 0.6), 0x3d5868, { p: [cx, cyb + 1.1, cz - 0.652], r: [0, PI, 0] }));
  up.push(part(new THREE.PlaneGeometry(0.24, 0.18), 0xffffff, { p: [cx - 0.479, cyb + 0.75, cz + 0.2], r: [0, -PI / 2, 0.08] }, uvOf('vendesi')));
  up.push(part(new THREE.PlaneGeometry(0.15, 0.9), 0x9cc3d6, { p: [cx + 0.479, cyb + 0.95, cz - 0.2], r: [0, PI / 2, -0.4] }));
  up.push(part(rbox(0.5, 0.06, 0.5, 0.02, 1), dark, { p: [cx, cyb + 1.57, cz] }));
  // sedile dietro il vetro
  up.push(part(rbox(0.45, 0.5, 0.1, 0.04, 1), dark, { p: [cx, cyb + 0.6, cz - 0.3] }));
  // corrimano
  up.push(rod([0.2, 1.2, -1.6], [0.2, 1.2, 0.3], 0.025, yelD, 6));
  // braccio: due tronchi, cilindri idraulici, benna sul terreno
  const P0: V3t = [0.35, 0.8, 0.9], P1: V3t = [0.35, 2.7, 2.7], P2: V3t = [0.35, 0.9, 4.4];
  up.push(beam(P0, P1, 0.42, 0.55, yel));
  up.push(beam(P1, P2, 0.34, 0.45, yel));
  up.push(part(cyl(0.18, 0.18, 0.5, 12), dark, { p: P1, r: [0, 0, PI / 2] }));
  for (const sx of [-1, 1]) up.push(orient(decal('kaputtpillar', 1.6, 0.27, {}), [0.35 + sx * 0.212, 1.8, 1.82], [0, 1.9 * -sx, 1.8 * -sx], [sx, 0, 0]));
  const cylH = (a: V3t, b: V3t, r: number) => {
    const m: V3t = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    up.push(rod(a, m, r, yelD, 10), rod(m, b, r * 0.55, CHROME, 8));
  };
  for (const dx of [-0.3, 0.3]) cylH([0.35 + dx, 0.7, 0.95], [0.35 + dx, 1.85, 2.0], 0.09);
  cylH([0.35, 2.35, 1.6], [0.35, 3.15, 2.75], 0.08);
  cylH([0.35, 2.4, 3.05], [0.35, 1.25, 4.2], 0.07);
  // benna: guscio a C con i denti
  const bk = sideExtrude([[0, 0], [0.55, -0.05], [0.8, 0.15], [0.85, 0.45], [0.7, 0.7], [0.45, 0.8], [0.35, 0.6], [0.6, 0.45], [0.58, 0.2], [0.35, 0.12], [0.05, 0.15]], 1.0, 0.03, 4);
  up.push(...T([part(bk, yelD)], { p: [0.35, 0.0, 4.15] }));
  for (let i = 0; i < 5; i++) up.push(part(cone(0.05, 0.18, 6), steel, { p: [-0.05 + i * 0.2, 0.05, 4.72], r: [PI / 2 + 0.25, 0, 0] }));
  // ruggine sul braccio e sulla casa
  for (let i = 0; i < 8; i++) up.push(...rust(0.08 + R0() * 0.12, 691 + i, { p: [1.2015, 0.3 + R0() * 0.6, -1.2 + R0() * 1.6], r: [0, PI / 2, R0() * 3] }));
  T(up, { p: [0, 0.75, -0.1], r: [0, 0.55, 0] });
  parts.push(...up);
  return finish(T(parts, { r: [0.02, 0, -0.03] }), 690, { dirt: 0.35, ao: 0.3, tint: 0x5a4630 });
}

// ---------------------------------------------------------------- tier 0: minuzie (polvere, briciole, mozziconi…)
// Piccole e leggere: < 300 triangoli l'una, un filo più grandi del vero (il gioco le ingrandisce ancora con TOON[0]).
function mPolvere(): G {
  // batuffolo grigio: una palla spettinata e schiacciata, con tre peli/fili che escono
  const R0 = rng(901);
  const ball = warp(new THREE.IcosahedronGeometry(0.026, 1), (p) => {
    const k = 0.75 + noise3(p.x * 90, p.y * 90, p.z * 90, 3) * 0.5;
    p.x *= k * 1.15;
    p.z *= k;
    p.y = Math.max(-0.004, p.y * k * 0.55);
  }, 80);
  const a = part(ball, 0x9a948b);
  paint(a, (p) => (noise3(p.x * 140, p.y * 140, p.z * 140, 9) > 0.55 ? 0xbdb7ac : p.y < 0.002 ? 0x77726a : 0x9a948b));
  const parts: Parts = [a];
  for (let i = 0; i < 3; i++) {
    const t = R0() * PI * 2, l = 0.025 + R0() * 0.02;
    const pts: V3t[] = [
      [Math.cos(t) * 0.02, 0.006, Math.sin(t) * 0.02],
      [Math.cos(t + 0.3) * (0.02 + l * 0.6), 0.008, Math.sin(t + 0.3) * (0.02 + l * 0.6)],
      [Math.cos(t + 0.5) * (0.02 + l), 0.002, Math.sin(t + 0.5) * (0.02 + l)],
    ];
    parts.push(part(tb(pts, 0.0012, 4, 3), i === 0 ? 0x3a3a40 : 0x8a8478));
  }
  return finish(parts, 901, { dirt: 0.1, ao: 0.3 });
}
function mBriciole(): G {
  // mucchietto di briciole di cracker: sassolini dorati di varie taglie + un pezzo coi buchini
  const R0 = rng(902);
  const cols = [0xd9a65a, 0xe8c07a, 0xc08a3e, 0xf0d49a];
  const parts: Parts = [];
  for (let i = 0; i < 5; i++) {
    const t = R0() * PI * 2, r = R0() * 0.022, s = 0.004 + R0() * 0.005;
    parts.push(part(new THREE.DodecahedronGeometry(s, 0), cols[i % 4], { p: [Math.cos(t) * r, s * 0.5, Math.sin(t) * r], r: [R0() * 3, R0() * 3, R0() * 3], s: [1.3, 0.6, 1] }));
  }
  parts.push(part(box(0.016, 0.004, 0.013), 0xe2b56a, { p: [0.004, 0.002, -0.004], r: [0.1, 0.5, 0.05] }));
  parts.push(part(cyl(0.0013, 0.0013, 0.0008, 5), 0x9a6a2a, { p: [0.001, 0.0043, -0.003] }));
  parts.push(part(cyl(0.0013, 0.0013, 0.0008, 5), 0x9a6a2a, { p: [0.007, 0.0043, -0.006] }));
  return finish(parts, 902, { dirt: 0.05, ao: 0.25 });
}
function mMozzicone(): G {
  // filtro color sughero a puntini, carta bianca, punta bruciata; piegato dove l'hanno spento, sdraiato
  const L1 = 0.018, L2 = 0.022, r = 0.0055;
  const filt = part(cyl(r, r, L1, 8), 0xd9914e, { p: [0, L1 / 2, 0] });
  paint(filt, (p) => (noise3(p.x * 900, p.y * 900, p.z * 900, 4) > 0.62 ? 0xb06a30 : 0xd9914e));
  const parts: Parts = [
    filt,
    part(cyl(r * 0.97, r * 0.97, L2, 8), 0xf2efe6, { p: [0, L1 + L2 / 2, 0] }),
    part(cyl(r * 0.9, r * 0.97, 0.004, 8), 0x4a4440, { p: [0, L1 + L2 + 0.002, 0] }),
    part(cyl(r * 0.6, r * 0.9, 0.0015, 8), 0x9a948c, { p: [0, L1 + L2 + 0.0047, 0] }),
    part(cyl(r * 1.01, r * 1.01, 0.0015, 8), 0xe8d48a, { p: [0, L1 - 0.0008, 0] }), // anellino dorato
  ];
  warpParts(parts, (p) => {
    if (p.y > L1) p.x += (p.y - L1) * (p.y - L1) * 9;
    if (p.y > L1 + L2 - 0.006) p.z *= 0.75;
  }, 60);
  return finish(T(parts, { r: [0, 0.4, PI / 2] }), 903, { dirt: 0.2, ao: 0.2 });
}
function mTappo(): G {
  // tappo a corona rovesciato: disco, gonna a pieghe, guarnizione dentro; piegato da chi l'ha aperto
  const R = 0.0165, H = 0.0075, seg = 14;
  const shell = warp(L([[0, H], [R * 0.9, H], [R, H * 0.8], [R * 1.08, 0.0005], [R * 1.12, 0]], seg), (p) => {
    const th = Math.atan2(p.x, p.z), k = p.y < H * 0.8 ? 1 + 0.07 * Math.cos(seg * th) * (1 - p.y / H) : 1;
    p.x *= k;
    p.z *= k;
  }, 45);
  const out = part(shell, 0xc8262d);
  const parts: Parts = [
    out,
    backFace(part(shell, 0xc9ced5)),
    part(cyl(R * 0.82, R * 0.82, 0.0008, 10), 0xe9e4d2, { p: [0, H - 0.0012, 0] }), // guarnizione
  ];
  warpParts(parts, (p) => {
    p.y += p.x * p.x * 9;
  }, 45);
  return finish(T(parts, { r: [PI, 0, 0.12] }), 904, { dirt: 0.25, ao: 0.15 });
}
function mCaramella(): G {
  // carta di caramella aperta e stropicciata: rettangolo a righe con le due codine arricciate
  const W = 0.05, Hh = 0.022;
  const sheet = warp(new THREE.PlaneGeometry(W, Hh, 8, 3), (p) => {
    const e = Math.max(0, Math.abs(p.x) / (W / 2) - 0.62) / 0.38;
    p.z = (noise3(p.x * 120, p.y * 120, 0, 6) - 0.5) * 0.006 + Math.sin(p.x * 190) * 0.0012;
    p.y *= 1 - e * 0.45 + e * Math.sin(p.y * 600) * 0.15;
  }, 70);
  const a = part(sheet, 0xffffff);
  paint(a, (p) => (Math.abs(p.x) > W * 0.31 ? 0xf2d23a : Math.sin(p.x * 260) > 0.2 ? 0xe8338f : 0xf6e9f0));
  const b = backFace(a);
  paint(b, () => 0xd9d4dc); // dentro: carta argentata
  return finish(T([a, b], { r: [-PI / 2 + 0.15, 0, 0] }), 905, { dirt: 0.15, ao: 0.1 });
}
function mFoglia(): G {
  // foglia secca a lancia col bordo seghettato, nervatura scura e gambo; accartocciata
  const sh = new THREE.Shape();
  const n = 9, Lf = 0.065, Wf = 0.024;
  sh.moveTo(0, 0);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    sh.lineTo(Math.sin(t * PI) ** 0.8 * Wf * (i % 2 ? 1 : 0.8), t * Lf);
  }
  for (let i = n - 1; i >= 1; i--) {
    const t = i / n;
    sh.lineTo(-(Math.sin(t * PI) ** 0.8) * Wf * (i % 2 ? 0.8 : 1), t * Lf);
  }
  sh.lineTo(0, 0);
  const top = warp(new THREE.ShapeGeometry(sh, 1), (p) => {
    p.z = p.x * p.x * 22 + Math.sin((p.y / Lf) * PI) * 0.004 + (noise3(p.x * 80, p.y * 80, 0, 7) - 0.5) * 0.004;
  }, 60);
  const a = part(top, 0xffffff);
  paint(a, (p) => (Math.abs(p.x) < 0.0012 ? 0x7a4a1e : noise3(p.x * 90, p.y * 90, 0, 8) > 0.6 ? 0x8a5a22 : p.y > Lf * 0.6 ? 0xd08a32 : 0xb8682a));
  const b = backFace(a);
  paint(b, () => 0x9a6a3a);
  const stem = rod([0, -0.012, 0.0005], [0, 0.002, 0.001], 0.0012, 0x6a4420, 4);
  return finish(T([a, b, stem], { r: [-PI / 2, 0, 0] }), 906, { dirt: 0.15, ao: 0.1 });
}
function mCicca(): G {
  // gomma da masticare spiaccicata: chiazza rosa schiacciata con l'impronta della suola
  const blob = warp(new THREE.SphereGeometry(0.013, 10, 6), (p) => {
    const nn = noise3(p.x * 160, 0, p.z * 160, 5);
    p.x *= 0.8 + nn * 0.5;
    p.z *= 0.8 + nn * 0.45;
    p.y = Math.max(0, p.y) * 0.25 + Math.sin(p.x * 700) * 0.0004;
  }, 70);
  const a = part(blob, 0xf07aa8);
  paint(a, (p) => (Math.sin(p.x * 700) > 0.6 && p.y > 0.0015 ? 0xc85a86 : 0xf07aa8));
  return finish([a], 907, { dirt: 0.3, ao: 0.1, tint: 0x6a5040 });
}

// ---------------------------------------------------------------- registro
const BUILDERS: Record<string, () => G> = {
  polvere: mPolvere,
  briciole: mBriciole,
  mozzicone: mMozzicone,
  tappo: mTappo,
  caramella: mCaramella,
  foglia: mFoglia,
  cicca: mCicca,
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
  bici: mBici,
  materasso: mMaterasso,
  carrello: mCarrello,
  valigia: mValigia,
  vernice: mVernice,
  ventilatore: mVentilatore,
  lavastoviglie: mLavastoviglie,
  armadio: mArmadio,
  vespina: mVespina,
  condizionatore: mCondizionatore,
  pianoforte: mPianoforte,
  ape: mApe,
  barca: mBarca,
  cabina: mCabina,
  trattore: mTrattore,
  autobus: mAutobus,
  vagone: mVagone,
  escavatore: mEscavatore,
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
