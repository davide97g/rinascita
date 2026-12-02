// Gli attrezzi di Bidino (in mano o da guidare) + i pezzi di dettaglio condivisi con bidino.ts e robots.ts
// (ruote con mozzo, lampeggianti, tubi corrugati, adesivi disegnati su canvas, bulloni).
// Unità metri, fronte +Z. Gli attrezzi "hand" sono nel sistema della mano: origine = mano di Bidino, +Z avanti,
// il pavimento sta a y = -HAND[1]. Quelli "ride" hanno origine al centro della base, a terra.
import { THREE, PI, mat, metal, glass, mesh, group, rbox, box, cyl, sphere, torus, cone, lathe, xf, type Xf } from './kit';

// ======================================================================================
// pezzi condivisi
// ======================================================================================

/** Posizione della mano di Bidino nel suo sistema (bidino.ts, posa di riposo): x a destra = -X. */
export const HAND: [number, number, number] = [-0.25, 0.408, 0.215];
const FLOOR = -HAND[1];

/** Materiale emissivo proprio (non condiviso): per luci che lampeggiano o pulsano. */
export function ownGlow(color: number, intensity = 2, base = color): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: base, emissive: color, emissiveIntensity: intensity, roughness: 0.35 });
}
/** Conta i triangoli visibili. */
export function triCount(o: THREE.Object3D): number {
  let n = 0;
  o.traverse((m) => {
    const x = m as THREE.Mesh;
    if (x.isMesh) {
      const g = x.geometry;
      n += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
  });
  return Math.round(n);
}

// ---------- adesivi su canvas ----------
type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
const texCache = new Map<string, THREE.Texture>();
export function canvasTex(key: string, pw: number, ph: number, draw: Draw): THREE.Texture {
  let t = texCache.get(key);
  if (!t) {
    if (typeof document === 'undefined') {
      t = new THREE.Texture();
    } else {
      const cv = document.createElement('canvas');
      cv.width = pw;
      cv.height = ph;
      draw(cv.getContext('2d')!, pw, ph);
      t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
    }
    texCache.set(key, t);
  }
  return t;
}
const decalMats = new Map<string, THREE.MeshStandardMaterial>();
export function decalMat(key: string, pw: number, ph: number, draw: Draw, o: { rough?: number; emissive?: boolean; metal?: number } = {}) {
  let m = decalMats.get(key);
  if (!m) {
    const map = canvasTex(key, pw, ph, draw);
    m = new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      alphaTest: 0.02,
      roughness: o.rough ?? 0.5,
      metalness: o.metal ?? 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      emissive: o.emissive ? 0xffffff : 0x000000,
      emissiveMap: o.emissive ? map : null,
      emissiveIntensity: o.emissive ? 1.2 : 1,
    });
    decalMats.set(key, m);
  }
  return m;
}
const planeCache = new Map<string, THREE.PlaneGeometry>();
/** Adesivo piatto w×h (metri), disegnato su un canvas pw×ph. Guarda +Z. */
export function decal(key: string, pw: number, ph: number, draw: Draw, w: number, h: number, t: Xf = {}, o: { rough?: number; emissive?: boolean } = {}) {
  const gk = `${w},${h}`;
  let g = planeCache.get(gk);
  if (!g) planeCache.set(gk, (g = new THREE.PlaneGeometry(w, h)));
  const m = new THREE.Mesh(g, decalMat(key, pw, ph, draw, o));
  m.receiveShadow = true;
  return xf(m, t);
}
/** Adesivo avvolto su un cilindro/cono (asse Y), centrato su +Z, arc in radianti. */
export function wrapDecal(key: string, pw: number, ph: number, draw: Draw, rTop: number, rBot: number, h: number, arc: number, t: Xf = {}, o: { rough?: number; emissive?: boolean } = {}) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, Math.max(4, Math.round(arc * 8)), 1, true, -arc / 2, arc), decalMat(key, pw, ph, draw, o));
  m.receiveShadow = true;
  return xf(m, t);
}

// disegni ricorrenti
const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
export function rrect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
/** Etichetta con testo: sfondo (o trasparente), testo centrato, bordo opzionale. */
export function labelDraw(text: string, o: { bg?: string; fg?: string; border?: string; size?: number; italic?: boolean; font?: string; radius?: number; sub?: string } = {}): Draw {
  return (c, w, h) => {
    if (o.bg) {
      c.fillStyle = o.bg;
      rrect(c, 4, 4, w - 8, h - 8, o.radius ?? h * 0.2);
      c.fill();
    }
    if (o.border) {
      c.strokeStyle = o.border;
      c.lineWidth = h * 0.06;
      rrect(c, h * 0.08, h * 0.08, w - h * 0.16, h - h * 0.16, (o.radius ?? h * 0.2) * 0.8);
      c.stroke();
    }
    c.fillStyle = o.fg ?? '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const sz = (o.size ?? 0.62) * h;
    c.font = `${o.italic ? 'italic ' : ''}900 ${sz}px ${o.font ?? FONT}`;
    let tw = c.measureText(text).width;
    if (tw > w * 0.9) c.font = `${o.italic ? 'italic ' : ''}900 ${(sz * w * 0.9) / tw}px ${o.font ?? FONT}`;
    c.fillText(text, w / 2, o.sub ? h * 0.42 : h * 0.54);
    if (o.sub) {
      c.font = `700 ${h * 0.2}px ${FONT}`;
      c.fillText(o.sub, w / 2, h * 0.8);
    }
  };
}
/** Strisce di pericolo diagonali. */
export function hazardDraw(a = '#ffc400', b = '#1c1c1c', n = 8): Draw {
  return (c, w, h) => {
    c.fillStyle = a;
    c.fillRect(0, 0, w, h);
    c.fillStyle = b;
    const step = w / n;
    for (let i = -2; i < n + 2; i++) {
      c.beginPath();
      c.moveTo(i * step, h);
      c.lineTo(i * step + step / 2, h);
      c.lineTo(i * step + step / 2 + h, 0);
      c.lineTo(i * step + h, 0);
      c.closePath();
      c.fill();
    }
  };
}
/** Triangolo di pericolo con simbolo. */
export function warnDraw(sym = '!', bg = '#ffd400'): Draw {
  return (c, w, h) => {
    c.fillStyle = '#1c1c1c';
    c.beginPath();
    c.moveTo(w / 2, h * 0.04);
    c.lineTo(w * 0.97, h * 0.94);
    c.lineTo(w * 0.03, h * 0.94);
    c.closePath();
    c.fill();
    c.fillStyle = bg;
    c.beginPath();
    c.moveTo(w / 2, h * 0.2);
    c.lineTo(w * 0.84, h * 0.86);
    c.lineTo(w * 0.16, h * 0.86);
    c.closePath();
    c.fill();
    c.fillStyle = '#1c1c1c';
    c.font = `900 ${h * 0.5}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(sym, w / 2, h * 0.62);
  };
}
/** Adesivo del riciclo: tre frecce che si inseguono. */
export const recycleDraw: Draw = (c, w, h) => {
  const cx = w / 2, cy = h / 2, R = w * 0.46;
  c.fillStyle = '#2f9e4f';
  c.beginPath();
  c.arc(cx, cy, R, 0, PI * 2);
  c.fill();
  c.strokeStyle = '#fff';
  c.lineWidth = w * 0.03;
  c.beginPath();
  c.arc(cx, cy, R * 0.9, 0, PI * 2);
  c.stroke();
  c.lineWidth = w * 0.09;
  c.lineCap = 'round';
  c.fillStyle = '#fff';
  const r = R * 0.5;
  for (let k = 0; k < 3; k++) {
    const a0 = -PI / 2 + (k * 2 * PI) / 3 + 0.35, a1 = a0 + 1.35;
    c.beginPath();
    c.arc(cx, cy, r, a0, a1);
    c.stroke();
    const ex = cx + Math.cos(a1) * r, ey = cy + Math.sin(a1) * r, tx = -Math.sin(a1), ty = Math.cos(a1), nx = Math.cos(a1), ny = Math.sin(a1), s = w * 0.11;
    c.beginPath();
    c.moveTo(ex + tx * s * 1.1, ey + ty * s * 1.1);
    c.lineTo(ex + nx * s * 0.9, ey + ny * s * 0.9);
    c.lineTo(ex - nx * s * 0.9, ey - ny * s * 0.9);
    c.closePath();
    c.fill();
  }
};
/** Griglia di fori (filtri, griglie forate). */
export function dotsDraw(bg: string, dot: string, n = 8): Draw {
  return (c, w, h) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.fillStyle = dot;
    const s = w / n;
    for (let y = 0; y < h / s; y++)
      for (let x = 0; x < n; x++) {
        c.beginPath();
        c.arc((x + 0.5 + (y % 2) * 0.5) * s, (y + 0.5) * s, s * 0.28, 0, PI * 2);
        c.fill();
      }
  };
}

// ---------- geometrie di dettaglio ----------
/** Tubo corrugato lungo una curva (tubi flessibili). ribLen = passo delle costole. */
export function ribbedTube(pts: [number, number, number][], r: number, ribLen = r * 1.1, depth = 0.16, rs = 10, per = 4): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const L = curve.getLength();
  const ribs = Math.max(2, Math.round(L / ribLen)), seg = ribs * per;
  const g = new THREE.TubeGeometry(curve, seg, r, rs, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    curve.getPointAt(i / seg, c);
    const k = 1 - depth * (0.5 + 0.5 * Math.cos((2 * PI * i) / per));
    for (let j = 0; j <= rs; j++) {
      const idx = i * (rs + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(k).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}
/** Tubo liscio (cavi). */
export function cable(pts: [number, number, number][], r: number, seg = 24, rs = 6): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rs, false);
}
const helixCache = new Map<string, THREE.BufferGeometry>();
/** Molla elicoidale lungo Y da 0 a h. */
export function helix(r: number, h: number, turns: number, wire: number): THREE.BufferGeometry {
  const k = `${r},${h},${turns},${wire}`;
  let g = helixCache.get(k);
  if (!g) {
    const pts: THREE.Vector3[] = [];
    const n = Math.round(turns * 12);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * turns * PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, (i / n) * h, Math.sin(a) * r));
    }
    g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, wire, 5, false);
    helixCache.set(k, g);
  }
  return g;
}
/** Anello di bulloni attorno all'asse Y (raggio r, quota y). axis 'z' li mette su un disco che guarda +Z. */
export function boltRing(n: number, r: number, size: number, m: THREE.Material, t: Xf = {}, a0 = 0, axis: 'y' | 'z' | 'x' = 'y'): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * PI * 2;
    const b = mesh(sphere(size, 5, 3), m, {}, false);
    if (axis === 'y') b.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    else if (axis === 'z') b.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
    else b.position.set(0, Math.cos(a) * r, Math.sin(a) * r);
    g.add(b);
  }
  return xf(g, t);
}

/**
 * Ruota con asse X: copertone (lathe), cerchio, mozzo, bulloni, tasselli opzionali.
 * spin è il gruppo da far girare (rotation.x). side: lato del mozzo in vista (+1 = +X, -1 = -X, 0 = entrambi).
 */
export function wheel(R: number, W: number, o: { tire?: number; rim?: number; hub?: number; lugs?: number; bolts?: number; spokes?: number; seg?: number; side?: number; rimR?: number } = {}) {
  const seg = o.seg ?? 20;
  const g = new THREE.Group(), spin = new THREE.Group();
  g.add(spin);
  const ri = R * (o.rimR ?? 0.6);
  const prof: [number, number][] = [
    [ri * 1.02, -W / 2],
    [R * 0.88, -W / 2],
    [R, -W * 0.3],
    [R, W * 0.3],
    [R * 0.88, W / 2],
    [ri * 1.02, W / 2],
  ];
  const tireM = mat(o.tire ?? 0x2b2a30, { rough: 0.85 });
  spin.add(mesh(lathe(prof, seg), tireM, { r: [0, 0, PI / 2] }));
  const rimM = mat(o.rim ?? 0xd9d9de, { rough: 0.35, metal: 0.4 });
  spin.add(mesh(cyl(ri, ri, W * 0.8, seg), rimM, { r: [0, 0, PI / 2] }));
  if (o.lugs) {
    const n = o.lugs;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      for (const s of [-1, 1]) {
        const aa = a + (s > 0 ? PI / n : 0);
        spin.add(mesh(box(W * 0.46, R * 0.1, R * 0.2), tireM, { p: [s * W * 0.25, Math.cos(aa) * R * 0.99, Math.sin(aa) * R * 0.99], r: [-aa, s * 0.35, 0] }, false));
      }
    }
  }
  const hubM = mat(o.hub ?? 0x8a8a90, { rough: 0.4, metal: 0.6 });
  const sides = o.side ? [Math.sign(o.side)] : [-1, 1];
  for (const s of sides) {
    const fx = s * W * 0.4;
    spin.add(mesh(torus(ri * 0.94, R * 0.035, 4, Math.max(10, Math.round(seg * 0.75))), rimM, { p: [fx, 0, 0], r: [0, PI / 2, 0] }, false));
    spin.add(mesh(cyl(ri * 0.42, ri * 0.5, W * 0.16, 10), hubM, { p: [fx + s * W * 0.06, 0, 0], r: [0, 0, PI / 2] }, false));
    spin.add(mesh(cyl(ri * 0.16, ri * 0.22, W * 0.12, 8), mat(0x3a3a40, { metal: 0.6, rough: 0.3 }), { p: [fx + s * W * 0.16, 0, 0], r: [0, 0, PI / 2] }, false));
    const nb = o.bolts ?? 6;
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * PI * 2;
      spin.add(mesh(box(W * 0.06, ri * 0.1, ri * 0.1), metal(0xe8e8ea, 0.25), { p: [fx + s * W * 0.14, Math.cos(a) * ri * 0.32, Math.sin(a) * ri * 0.32], r: [-a, 0, 0] }, false));
    }
    if (o.spokes) {
      for (let i = 0; i < o.spokes; i++) {
        const a = (i / o.spokes) * PI * 2;
        spin.add(mesh(box(W * 0.06, ri * 0.5, ri * 0.14), rimM, { p: [fx, Math.cos(a) * ri * 0.68, Math.sin(a) * ri * 0.68], r: [-a, 0, 0] }, false));
      }
    }
  }
  return { g, spin };
}

/** Lampeggiante con cupola trasparente e riflettore rotante. set(v 0..1) ne regola l'accensione. */
export function beacon(color = 0xff8a1a, r = 0.07) {
  const bulbM = ownGlow(color, 0.4);
  const domeM = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.6, roughness: 0.15, emissive: color, emissiveIntensity: 0.2 });
  const spin = group([mesh(box(r * 0.9, r * 0.7, r * 0.08), metal(0xf2f2f2, 0.15), { p: [0, 0, -r * 0.25] }, false)], { p: [0, r * 0.7, 0] });
  const g = group([
    mesh(cyl(r * 1.15, r * 1.25, r * 0.35, 14), mat(0x26262a, { rough: 0.6 }), { p: [0, r * 0.17, 0] }),
    mesh(sphere(r * 0.32, 8, 6), bulbM, { p: [0, r * 0.7, 0] }, false),
    spin,
    mesh(lathe([[r, 0.0], [r, r * 0.9], [r * 0.85, r * 1.25], [r * 0.5, r * 1.45], [0.0001, r * 1.5]], 14), domeM, { p: [0, r * 0.3, 0] }, false),
  ]);
  return {
    g,
    set(v: number, t = 0) {
      bulbM.emissiveIntensity = 0.3 + v * 5;
      domeM.emissiveIntensity = 0.15 + v * 1.6;
      spin.rotation.y = t * 9;
    },
  };
}
/** Faro tondo con cornice cromata (guarda +Z). */
export function headlight(r: number, m: THREE.Material = mat(0xfff6d8, { emissive: 0xfff0c0, emissiveIntensity: 0.6, rough: 0.2 }), rim = 0xe8e8ec) {
  return group([
    mesh(cyl(r * 1.15, r * 1.25, r * 0.5, 14), mat(rim, { metal: 0.45, rough: 0.25 }), { r: [PI / 2, 0, 0] }),
    mesh(cyl(r, r, r * 0.12, 14), m, { p: [0, 0, r * 0.25], r: [PI / 2, 0, 0] }, false),
    mesh(sphere(r * 0.25, 6, 4), mat(0xffffff, { metal: 0.3, rough: 0.1 }), { p: [0, 0, r * 0.28] }, false),
  ]);
}
/** Specchietto su asta. side ±1. */
export function mirror(side: number, len = 0.25, s = 1) {
  return group(
    [
      mesh(cyl(0.012 * s, 0.012 * s, len, 6), mat(0x2a2a2e), { p: [(side * len) / 2, 0, 0], r: [0, 0, PI / 2] }),
      mesh(rbox(0.04 * s, 0.16 * s, 0.11 * s, 0.015 * s, 1), mat(0x2a2a2e), { p: [side * len, -0.04 * s, 0] }),
      mesh(box(0.004, 0.13 * s, 0.09 * s), metal(0xcfe6ff, 0.05), { p: [side * len - side * 0.02 * s, -0.04 * s, 0] }, false),
    ],
    {},
  );
}

// ======================================================================================
// attrezzi
// ======================================================================================

export type ToolState = { speed: number; sucking: boolean; power: number };
export type ToolModel = {
  group: THREE.Group;
  nozzle: THREE.Object3D;
  mount: 'hand' | 'ride';
  seat?: THREE.Object3D;
  anim(t: number, dt: number, s: ToolState): void;
};

const chrome = () => metal(0xe6e8ee, 0.18);
const dark = () => mat(0x2a2a30, { rough: 0.6 });
const rubber = () => mat(0x1e1e22, { rough: 0.9 });
const nozzleAt = (parent: THREE.Object3D, p: [number, number, number], r: [number, number, number] = [0, 0, 0]) => {
  const n = xf(new THREE.Object3D(), { p, r });
  n.name = 'nozzle';
  parent.add(n);
  return n;
};
const damp = (cur: number, to: number, k: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-k * dt));

export function makeTool(id: string): ToolModel {
  switch (id) {
    case 'bocchetta':
      return makeBocchetta();
    case 'mani':
      return makeMani();
    case 'dysan':
      return makeDysan();
    case 'spiritello':
      return makeSpiritello();
    case 'kercher':
      return makeKercher();
    case 'spazzatrice':
      return makeSpazzatrice();
    case 'turbina':
      return makeTurbina();
    case 'buconero':
      return makeBucoNero();
    default:
      return makeMani();
  }
}

// ---------- Pinza: un gadget a tre dita sopra la mano ----------
function makeMani(): ToolModel {
  const g = new THREE.Group();
  const yellow = mat(0xe9b13a), steel = chrome(), d = dark();
  const led = ownGlow(0x5dff8a, 1.5);
  // polsino a strisce + motorino
  g.add(mesh(cyl(0.034, 0.038, 0.06, 16), yellow, { p: [0, 0, 0.0], r: [PI / 2, 0, 0] }));
  g.add(mesh(torus(0.036, 0.006, 6, 18), d, { p: [0, 0, 0.022] }));
  g.add(mesh(torus(0.036, 0.006, 6, 18), d, { p: [0, 0, -0.022] }));
  g.add(boltRing(6, 0.037, 0.0045, steel, { r: [PI / 2, 0, 0] }, 0.3));
  g.add(mesh(rbox(0.05, 0.035, 0.06, 0.012, 2), d, { p: [0, 0.042, 0.0] }));
  g.add(mesh(cyl(0.006, 0.006, 0.01, 8), led, { p: [0.012, 0.062, 0.012] }, false));
  g.add(mesh(cyl(0.006, 0.006, 0.01, 8), ownGlow(0xff6a3a, 1.2), { p: [-0.012, 0.062, 0.012] }, false));
  g.add(mesh(helix(0.008, 0.05, 6, 0.0018), steel, { p: [0, 0.045, 0.03], r: [PI / 2, 0, 0] }, false));
  // testa del morsetto
  g.add(mesh(cyl(0.03, 0.026, 0.03, 16), steel, { p: [0, 0, 0.045], r: [PI / 2, 0, 0] }));
  g.add(mesh(sphere(0.014, 10, 8), glass(0xbfe6ff, 0.6), { p: [0, 0, 0.062] }, false));
  const fingers: THREE.Group[] = [];
  for (let k = 0; k < 3; k++) {
    const phi = PI / 2 + (k * 2 * PI) / 3;
    const base = group([], { p: [Math.cos(phi) * 0.024, Math.sin(phi) * 0.024, 0.058], r: [0, 0, phi - PI / 2] });
    const kn = new THREE.Group();
    base.add(kn);
    kn.add(mesh(sphere(0.009, 8, 6), d, {}, false));
    kn.add(mesh(cyl(0.0065, 0.0065, 0.05, 8), steel, { p: [0, 0, 0.025], r: [PI / 2, 0, 0] }));
    const j2 = group([], { p: [0, 0, 0.05], r: [0.55, 0, 0] });
    kn.add(j2);
    j2.add(mesh(sphere(0.008, 8, 6), d, {}, false));
    j2.add(mesh(cyl(0.005, 0.0065, 0.045, 8), steel, { p: [0, 0, 0.022], r: [PI / 2, 0, 0] }));
    j2.add(mesh(sphere(0.009, 8, 6), mat(0xff7a2a, { rough: 0.8 }), { p: [0, -0.002, 0.048], s: [1, 0.8, 1.3] }, false));
    g.add(base);
    fingers.push(kn);
  }
  const nozzle = nozzleAt(g, [0, 0, 0.13]);
  let open = 0.35;
  return {
    group: g,
    nozzle,
    mount: 'hand',
    anim(t, dt, s) {
      const target = s.sucking ? 0.15 + 0.35 * (0.5 + 0.5 * Math.sin(t * 10)) : 0.35 + 0.05 * Math.sin(t * 1.5);
      open = damp(open, target, 14, dt);
      for (const f of fingers) f.rotation.x = -open;
      led.emissiveIntensity = s.sucking ? 2.5 + Math.sin(t * 20) : 1.2;
    },
  };
}

// ---------- Bocchetta: il beccuccio di serie (forza 0), tubetto corto verso terra e lancia piatta ----------
function makeBocchetta(): ToolModel {
  const g = new THREE.Group();
  const grey = mat(0x8a8f99, { rough: 0.5 }), d = dark(), steel = chrome(), yellow = mat(0xe9b13a);
  const led = ownGlow(0x5dff8a, 1.2);
  // polsino col motorino a ventola
  g.add(mesh(cyl(0.032, 0.035, 0.055, 14), grey, { p: [0, 0, 0], r: [PI / 2, 0, 0] }));
  g.add(mesh(torus(0.034, 0.005, 6, 16), yellow, { p: [0, 0, 0.02] }));
  g.add(mesh(cyl(0.022, 0.022, 0.03, 12), d, { p: [0, 0.036, -0.005] }));
  g.add(mesh(cyl(0.005, 0.005, 0.008, 8), led, { p: [0.012, 0.053, 0.0] }, false));
  const fan = group([], { p: [0, 0.052, -0.005] });
  for (let i = 0; i < 4; i++) fan.add(mesh(box(0.03, 0.002, 0.007), steel, { r: [0, (i * PI) / 4, 0] }, false));
  g.add(fan);
  // tubetto corrugato che scende davanti, poi la lancia piatta a filo del pavimento
  const tip: [number, number, number] = [0, FLOOR + 0.06, 0.2];
  const pts: [number, number, number][] = [[0, -0.01, 0.03], [0, -0.06, 0.09], [0, -0.17, 0.15], [0, tip[1] + 0.05, tip[2] - 0.02]];
  g.add(mesh(cable(pts, 0.013, 16, 8), d));
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  for (let i = 1; i < 6; i++) {
    const c = curve.getPoint(i / 6), tg = curve.getTangent(i / 6);
    const ring = mesh(torus(0.0135, 0.0025, 4, 10), grey, { p: [c.x, c.y, c.z] }, false);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tg);
    g.add(ring);
  }
  const lance = group([], { p: [tip[0], tip[1] + 0.03, tip[2]], r: [0.9, 0, 0] });
  lance.add(mesh(cyl(0.014, 0.016, 0.03, 12), yellow, { p: [0, 0.015, 0] }));
  lance.add(mesh(rbox(0.05, 0.05, 0.012, 0.005, 2), yellow, { p: [0, -0.02, 0] }));
  lance.add(mesh(box(0.042, 0.003, 0.006), d, { p: [0, -0.045, 0] }, false));
  g.add(lance);
  const nozzle = nozzleAt(g, [0, tip[1] - 0.02, tip[2] + 0.04]);
  let spin = 0, hum = 0;
  return {
    group: g,
    nozzle,
    mount: 'hand',
    anim(t, dt, s) {
      spin += dt * (s.sucking ? 40 : 3);
      fan.rotation.y = spin;
      hum = damp(hum, s.sucking ? 1 : 0, 10, dt);
      lance.position.x = tip[0] + Math.sin(t * 47) * 0.002 * hum;
      lance.rotation.z = Math.sin(t * 9) * 0.06 * hum;
      led.emissiveIntensity = s.sucking ? 2.4 + Math.sin(t * 20) : 1.1;
    },
  };
}

// ---------- Dysan V-Mini: scopa elettrica a ciclone ----------
function makeDysan(): ToolModel {
  const g = new THREE.Group();
  const purple = mat(0x8a4fd8, { rough: 0.35 }), purpleMetal = metal(0x9a5ae6, 0.28), nickel = metal(0xc9ccd4, 0.22), fuchsia = mat(0xe8338f, { rough: 0.4 }), grey = mat(0x5a5a64, { rough: 0.5 });
  const A = 0.75; // inclinazione del bastone
  const stick = group([], { r: [A, 0, 0] });
  g.add(stick);
  const Y = 0.085; // asse motore/contenitore sopra la mano
  // impugnatura a pistola
  stick.add(mesh(rbox(0.032, 0.11, 0.042, 0.014, 2), purple, { p: [0, 0.03, -0.03], r: [-0.3, 0, 0] }));
  stick.add(mesh(rbox(0.012, 0.03, 0.02, 0.005, 1), fuchsia, { p: [0, 0.045, 0.0], r: [-0.3, 0, 0] }));
  stick.add(mesh(rbox(0.028, 0.02, 0.1, 0.008, 1), purple, { p: [0, Y - 0.02, -0.045] }));
  // motore dietro
  stick.add(mesh(cyl(0.04, 0.04, 0.07, 18), nickel, { p: [0, Y, -0.09], r: [PI / 2, 0, 0] }));
  stick.add(mesh(cyl(0.043, 0.043, 0.035, 18), purple, { p: [0, Y, -0.14], r: [PI / 2, 0, 0] }));
  stick.add(decal('dy-filter', 64, 64, dotsDraw('#5a2f9a', '#20102e', 6), 0.06, 0.06, { p: [0, Y, -0.1585], r: [0, PI, 0] }));
  for (const z of [-0.07, -0.085, -0.1, -0.115]) stick.add(mesh(torus(0.041, 0.004, 5, 18), purpleMetal, { p: [0, Y, z] }, false));
  stick.add(decal('dy-logo', 256, 64, labelDraw('dysan', { fg: '#ffffff', size: 0.7, font: '"Helvetica Neue", Arial, sans-serif' }), 0.07, 0.018, { p: [0.0405, Y, -0.09], r: [0, PI / 2, 0] }));
  stick.add(decal('dy-logo', 256, 64, labelDraw('dysan', { fg: '#ffffff', size: 0.7, font: '"Helvetica Neue", Arial, sans-serif' }), 0.07, 0.018, { p: [-0.0405, Y, -0.09], r: [0, -PI / 2, 0] }));
  // corona di cicloni + schermo forato
  const cyc = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2;
    cyc.add(mesh(cone(0.011, 0.04, 8), nickel, { p: [Math.cos(a) * 0.034, Math.sin(a) * 0.034, 0], r: [-PI / 2, 0, 0] }, false));
  }
  cyc.position.set(0, Y, -0.04);
  stick.add(cyc);
  stick.add(mesh(cyl(0.05, 0.05, 0.022, 20), purple, { p: [0, Y, -0.008], r: [PI / 2, 0, 0] }));
  // batteria sotto il contenitore, con tacche di carica
  stick.add(mesh(rbox(0.042, 0.05, 0.085, 0.012, 2), grey, { p: [0, Y - 0.07, 0.03] }));
  for (let i = 0; i < 3; i++) stick.add(mesh(box(0.003, 0.006, 0.012), ownGlow(0x4ad2ff, 1.6), { p: [0.0215, Y - 0.06, 0.005 + i * 0.016] }, false));
  // contenitore trasparente con ciclone
  const binL = 0.15;
  stick.add(mesh(cyl(0.054, 0.054, binL, 24, true), glass(0xd8ecff, 0.28), { p: [0, Y, 0.005 + binL / 2], r: [PI / 2, 0, 0] }, false));
  stick.add(mesh(cyl(0.036, 0.042, binL * 0.85, 18), mat(0xb9bcc6, { metal: 0.5, rough: 0.35, transparent: true, opacity: 0.55 }), { p: [0, Y, 0.0 + binL * 0.45], r: [PI / 2, 0, 0] }, false));
  const swirl = new THREE.Group();
  swirl.position.set(0, Y, 0.005);
  stick.add(swirl);
  {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 40; i++) {
      const a = i * 0.55, rr = 0.047 - i * 0.0002;
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr, 0.01 + (i / 40) * (binL - 0.02)]);
    }
    swirl.add(mesh(cable(pts, 0.004, 80, 4), mat(0x9a8f86, { transparent: true, opacity: 0.55, rough: 1 }), {}, false));
  }
  const dust = new THREE.Group();
  dust.position.set(0, Y, 0.005);
  stick.add(dust);
  const dustM = [mat(0x7a6a5a, { rough: 1 }), mat(0xd9c9a8, { rough: 1 }), mat(0xe05a4a, { rough: 1 }), mat(0x6a9a4a, { rough: 1 })];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4, z = 0.02 + ((i * 0.37) % 1) * (binL - 0.04);
    dust.add(mesh(new THREE.DodecahedronGeometry(0.004 + (i % 3) * 0.002, 0), dustM[i % 4], { p: [Math.cos(a) * 0.044, Math.sin(a) * 0.044, z], r: [i, i * 2, 0] }, false));
  }
  // fondo del contenitore + leva rossa
  stick.add(mesh(cyl(0.056, 0.056, 0.012, 24), purple, { p: [0, Y, 0.005 + binL], r: [PI / 2, 0, 0] }));
  stick.add(mesh(torus(0.054, 0.004, 5, 24), nickel, { p: [0, Y, 0.005] }, false));
  stick.add(mesh(rbox(0.014, 0.012, 0.05, 0.005, 1), fuchsia, { p: [0, Y + 0.058, 0.04] }));
  stick.add(mesh(sphere(0.012, 10, 6), fuchsia, { p: [0, Y + 0.058, 0.07], s: [1, 0.6, 1] }, false));
  // tubo
  const W0 = 0.005 + binL + 0.006, WL = 0.6;
  stick.add(mesh(cyl(0.022, 0.026, 0.03, 16), purple, { p: [0, Y, W0 + 0.015], r: [PI / 2, 0, 0] }));
  stick.add(mesh(cyl(0.0165, 0.0165, WL - W0, 14), purpleMetal, { p: [0, Y, (W0 + WL) / 2], r: [PI / 2, 0, 0] }));
  stick.add(mesh(rbox(0.012, 0.01, 0.025, 0.004, 1), fuchsia, { p: [0, Y + 0.02, W0 + 0.045] }));
  stick.add(mesh(cyl(0.02, 0.02, 0.025, 14), nickel, { p: [0, Y, W0 + 0.2], r: [PI / 2, 0, 0] }));
  // spazzola a terra (resta orizzontale)
  const head = group([], { p: [0, Y, WL], r: [-A, 0, 0] });
  stick.add(head);
  head.add(mesh(cyl(0.024, 0.024, 0.05, 12), nickel, { r: [0, 0, PI / 2] }));
  head.add(mesh(rbox(0.035, 0.04, 0.06, 0.012, 1), purple, { p: [0, -0.01, -0.012], r: [0.5, 0, 0] }));
  head.add(mesh(rbox(0.25, 0.05, 0.1, 0.018, 2), mat(0x3a3a44, { rough: 0.5 }), { p: [0, -0.034, 0.03] }));
  head.add(mesh(rbox(0.12, 0.012, 0.06, 0.005, 1), purple, { p: [0, -0.006, 0.0] }));
  head.add(mesh(rbox(0.252, 0.008, 0.02, 0.003, 1), nickel, { p: [0, -0.012, 0.075] }));
  head.add(mesh(box(0.23, 0.026, 0.002), glass(0xe0f0ff, 0.35), { p: [0, -0.036, 0.081] }, false));
  const roller = group([], { p: [0, -0.04, 0.05] });
  head.add(roller);
  roller.add(mesh(cyl(0.017, 0.017, 0.22, 12), mat(0xe8338f, { rough: 0.9 }), { r: [0, 0, PI / 2] }));
  for (let i = 0; i < 6; i++) roller.add(mesh(box(0.22, 0.004, 0.005), mat(0x2a2a30), { p: [0, Math.cos(i) * 0.017, Math.sin(i) * 0.017], r: [-i, 0, 0] }, false));
  head.add(mesh(box(0.2, 0.004, 0.004), ownGlow(0x5dff6a, 2.5), { p: [0, -0.052, 0.082] }, false));
  for (const s of [-1, 1]) {
    head.add(mesh(cyl(0.014, 0.014, 0.012, 12), rubber(), { p: [s * 0.1, -0.046, -0.025], r: [0, 0, PI / 2] }));
    head.add(mesh(cyl(0.02, 0.02, 0.004, 14), purple, { p: [s * 0.1255, -0.034, 0.03], r: [0, 0, PI / 2] }, false));
  }
  const nozzle = nozzleAt(head, [0, -0.035, 0.09]);
  let rollA = 0, swA = 0;
  return {
    group: g,
    nozzle,
    mount: 'hand',
    anim(t, dt, s) {
      const pw = s.sucking ? 0.4 + s.power : 0.15;
      swA += dt * pw * 22;
      swirl.rotation.z = swA;
      dust.rotation.z = swA * 0.8;
      dust.position.z = 0.005 + Math.sin(t * 7) * 0.004 * pw;
      rollA += dt * (s.speed / 0.017 + (s.sucking ? 25 : 0));
      roller.rotation.x = rollA;
      cyc.rotation.z = Math.sin(t * 60) * 0.02 * pw;
    },
  };
}

// ---------- Spiritello VK: il "folletto" a zaino col sacco ----------
function makeSpiritello(): ToolModel {
  const g = new THREE.Group();
  const white = mat(0xf4f4f0, { rough: 0.35 }), green = mat(0x8fd16a, { rough: 0.45 }), fabric = mat(0x9ed97a, { rough: 0.95 }), d = dark(), greyM = mat(0xb9bcc4, { rough: 0.4, metal: 0.3 });
  const bidino = new THREE.Vector3(-HAND[0], -HAND[1], -HAND[2]); // centro di Bidino nel sistema mano
  const pack = group([], { p: [bidino.x, bidino.y + 0.3, bidino.z - 0.36] });
  g.add(pack);
  // base motore
  pack.add(mesh(rbox(0.26, 0.13, 0.2, 0.05, 2), white, { p: [0, 0.0, 0] }));
  for (let i = 0; i < 5; i++) pack.add(mesh(rbox(0.16, 0.012, 0.01, 0.004, 1), green, { p: [0, -0.035 + i * 0.018, -0.1] }, false));
  pack.add(mesh(rbox(0.05, 0.03, 0.02, 0.008, 1), green, { p: [0.08, 0.035, 0.095] }));
  pack.add(mesh(rbox(0.02, 0.022, 0.02, 0.006, 1), mat(0xff5a3a), { p: [0.08, 0.045, 0.1], r: [0.3, 0, 0] }, false));
  const led = ownGlow(0x7dff5a, 2);
  pack.add(mesh(sphere(0.008, 8, 6), led, { p: [-0.08, 0.04, 0.1] }, false));
  // il sacco di stoffa con le cuciture
  const bag = group([], { p: [0, 0.07, 0] });
  pack.add(bag);
  bag.add(mesh(sphere(0.12, 18, 14), fabric, { p: [0, 0.17, 0], s: [1.05, 1.55, 0.82] }));
  bag.add(mesh(torus(0.123, 0.004, 5, 28), white, { p: [0, 0.17, 0], s: [1.03, 1.53, 1], r: [0, PI / 2, 0] }, false));
  bag.add(mesh(torus(0.128, 0.006, 5, 24), green, { p: [0, 0.08, 0], r: [PI / 2, 0, 0], s: [0.98, 0.8, 1] }, false));
  bag.add(decal('sp-logo', 512, 160, labelDraw('Spiritello', { fg: '#ffffff', size: 0.62, italic: true, font: 'Georgia, "Times New Roman", serif', sub: 'VK · aspira & sogna' }), 0.17, 0.055, { p: [0, 0.2, -0.1], r: [0, PI, 0] }));
  bag.add(decal('sp-logo', 512, 160, labelDraw('Spiritello', { fg: '#ffffff', size: 0.62, italic: true, font: 'Georgia, "Times New Roman", serif', sub: 'VK · aspira & sogna' }), 0.17, 0.055, { p: [-0.118, 0.2, 0], r: [0, -PI / 2, 0] }));
  // cappello col manico e attacco del tubo
  pack.add(mesh(lathe([[0.11, 0.0], [0.1, 0.03], [0.06, 0.055], [0.0001, 0.06]], 18), white, { p: [0, 0.41, 0] }));
  pack.add(mesh(torus(0.05, 0.012, 8, 16, PI), white, { p: [0, 0.46, -0.02], r: [0, 0, 0] }));
  pack.add(mesh(cyl(0.03, 0.034, 0.05, 14), green, { p: [-0.05, 0.44, 0.04] }));
  pack.add(mesh(torus(0.032, 0.006, 6, 14), greyM, { p: [-0.05, 0.465, 0.04], r: [PI / 2, 0, 0] }, false));
  // ganci e cavo avvolto
  for (const y of [0.04, 0.38]) pack.add(mesh(rbox(0.07, 0.025, 0.04, 0.008, 1), greyM, { p: [0.0, y, -0.11] }));
  for (let i = 0; i < 6; i++) pack.add(mesh(torus(0.012, 0.006, 4, 10), d, { p: [-0.02 + i * 0.008, 0.21, -0.125], s: [1, 13, 1] }, false));
  pack.add(mesh(cable([[0.03, 0.06, -0.12], [0.07, -0.03, -0.12], [0.06, -0.12, -0.1], [0.08, -0.2, -0.08]], 0.005, 16), d, {}, false));
  pack.add(mesh(rbox(0.022, 0.035, 0.016, 0.005, 1), d, { p: [0.08, -0.215, -0.08] }));
  // cinghie che si agganciano al bordo del secchio
  for (const s of [-1, 1]) {
    pack.add(mesh(rbox(0.035, 0.32, 0.012, 0.005, 1), mat(0x3a4a3a, { rough: 0.9 }), { p: [s * 0.08, 0.28, 0.1], r: [0.35, 0, 0] }));
    pack.add(mesh(torus(0.022, 0.006, 6, 10, PI), greyM, { p: [s * 0.08, 0.43, 0.16], r: [0, PI / 2, 0] }, false));
  }
  // tubo corrugato dallo zaino alla mano, sopra la spalla destra
  const port = new THREE.Vector3(pack.position.x - 0.05, pack.position.y + 0.47, pack.position.z + 0.04);
  g.add(
    mesh(
      ribbedTube(
        [
          [port.x, port.y, port.z],
          [port.x - 0.04, port.y + 0.06, port.z + 0.04],
          [port.x - 0.2, port.y + 0.02, port.z + 0.2],
          [-0.12, 0.1, -0.08],
          [-0.02, 0.06, -0.06],
          [0, 0.03, -0.03],
        ],
        0.02,
        0.03,
        0.2,
        8,
      ),
      mat(0xc9ccd2, { rough: 0.6 }),
    ),
  );
  // impugnatura + tubo rigido + battitappeto
  const A = 0.6;
  const stick = group([], { r: [A, 0, 0] });
  g.add(stick);
  stick.add(mesh(rbox(0.04, 0.045, 0.16, 0.016, 2), white, { p: [0, 0.0, 0.03] }));
  stick.add(mesh(rbox(0.02, 0.03, 0.05, 0.007, 1), green, { p: [0, 0.03, 0.05] }));
  stick.add(mesh(rbox(0.014, 0.02, 0.03, 0.005, 1), mat(0xff5a3a), { p: [0, -0.028, 0.06] }));
  const WL = 0.59;
  stick.add(mesh(cyl(0.017, 0.017, WL - 0.11, 14), metal(0xd8dbe2, 0.2), { p: [0, 0, (0.11 + WL) / 2], r: [PI / 2, 0, 0] }));
  stick.add(mesh(cyl(0.021, 0.021, 0.04, 14), green, { p: [0, 0, 0.36], r: [PI / 2, 0, 0] }));
  stick.add(mesh(cyl(0.024, 0.024, 0.03, 14), white, { p: [0, 0, 0.11], r: [PI / 2, 0, 0] }));
  const head = group([], { p: [0, 0, WL], r: [-A, 0, 0] });
  stick.add(head);
  head.add(mesh(sphere(0.026, 12, 10), greyM));
  head.add(mesh(rbox(0.31, 0.055, 0.14, 0.022, 2), white, { p: [0, -0.04, 0.04] }));
  head.add(mesh(rbox(0.32, 0.03, 0.03, 0.012, 1), green, { p: [0, -0.05, 0.108] }));
  head.add(mesh(rbox(0.2, 0.02, 0.08, 0.008, 1), green, { p: [0, -0.008, 0.02] }));
  head.add(mesh(box(0.26, 0.022, 0.05), glass(0xd0ffd0, 0.35), { p: [0, -0.012, 0.075] }, false));
  const roller = group([], { p: [0, -0.04, 0.07] });
  head.add(roller);
  roller.add(mesh(cyl(0.02, 0.02, 0.27, 12), mat(0x5aa83a, { rough: 0.9 }), { r: [0, 0, PI / 2] }));
  for (let i = 0; i < 5; i++) roller.add(mesh(box(0.27, 0.006, 0.006), white, { p: [0, Math.cos(i * 1.26) * 0.02, Math.sin(i * 1.26) * 0.02] }, false));
  const wheels: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const w = wheel(0.022, 0.016, { tire: 0x2b2a30, rim: 0x8fd16a, bolts: 0, seg: 14, side: s });
    w.g.position.set(s * 0.13, FLOOR - head.position.y * 0 + 0, -0.01);
    head.add(w.g);
    w.g.position.y = -0.052;
    wheels.push(w.spin);
  }
  head.add(decal('sp-head', 256, 64, labelDraw('SPIRITELLO', { fg: '#5aa83a', size: 0.6 }), 0.1, 0.025, { p: [0, -0.02, 0.1105] }));
  const nozzle = nozzleAt(head, [0, -0.04, 0.12]);
  let roll = 0, puff = 0;
  return {
    group: g,
    nozzle,
    mount: 'hand',
    anim(t, dt, s) {
      roll += dt * (s.speed / 0.02 + (s.sucking ? 30 : 0));
      roller.rotation.x = roll;
      for (const w of wheels) w.rotation.x = roll * 0.9;
      puff = damp(puff, s.sucking ? 0.06 + 0.06 * s.power : 0, 5, dt);
      const b = 1 + puff + Math.sin(t * 16) * puff * 0.15;
      bag.scale.set(b, 1 + puff * 0.5, b);
      led.emissiveIntensity = s.sucking ? 3 : 1;
    },
  };
}

// ---------- Kercher NT Pro: bidone industriale giallo-nero, trainato ----------
function makeKercher(): ToolModel {
  const g = new THREE.Group();
  const yellow = mat(0xffc20e, { rough: 0.4 }), black = mat(0x232326, { rough: 0.55 }), steel = metal(0xc8ccd4, 0.25);
  const bid = new THREE.Vector3(-HAND[0], -HAND[1], -HAND[2]);
  const drum = group([], { p: [bid.x - 0.78, FLOOR, bid.z - 0.42] });
  g.add(drum);
  // carrello con ruote pivottanti
  drum.add(mesh(lathe([[0.0001, 0.05], [0.24, 0.05], [0.28, 0.07], [0.29, 0.11], [0.0001, 0.11]], 24), black, {}));
  const casters: THREE.Group[] = [];
  const casterSpin: THREE.Object3D[] = [];
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2;
    const c = group([], { p: [Math.sin(a) * 0.22, 0.05, Math.cos(a) * 0.22] });
    c.add(mesh(cyl(0.012, 0.012, 0.025, 8), steel, { p: [0, -0.005, 0] }));
    c.add(mesh(rbox(0.035, 0.035, 0.03, 0.006, 1), steel, { p: [0, -0.02, -0.01] }));
    const w = wheel(0.026, 0.022, { tire: 0x1e1e22, rim: 0xffc20e, bolts: 0, seg: 12 });
    w.g.position.set(0, -0.024, -0.022);
    c.add(w.g);
    drum.add(c);
    casters.push(c);
    casterSpin.push(w.spin);
  }
  // fusto con costole
  const prof: [number, number][] = [[0.24, 0.1], [0.255, 0.14], [0.26, 0.5], [0.27, 0.53]];
  drum.add(mesh(lathe(prof, 32), yellow, {}));
  for (const y of [0.2, 0.32, 0.44]) drum.add(mesh(torus(0.26, 0.008, 6, 32), yellow, { p: [0, y, 0], r: [PI / 2, 0, 0] }, false));
  drum.add(wrapDecal('kr-haz', 512, 48, hazardDraw('#ffc20e', '#1c1c1c', 24), 0.257, 0.252, 0.04, PI * 2, { p: [0, 0.15, 0] }));
  drum.add(wrapDecal('kr-logo', 512, 128, labelDraw('KERCHER', { fg: '#1c1c1c', size: 0.72, sub: 'NT PRO · WET & DRY' }), 0.2625, 0.2625, 0.09, 1.7, { p: [0, 0.26, 0], r: [0, -0.4, 0] }));
  drum.add(wrapDecal('kr-warn', 128, 128, warnDraw('!'), 0.262, 0.262, 0.06, 0.45, { p: [0, 0.38, 0], r: [0, 1.1, 0] }));
  drum.add(wrapDecal('kr-warn2', 128, 128, warnDraw('⚡'), 0.262, 0.262, 0.06, 0.45, { p: [0, 0.38, 0], r: [0, 1.6, 0] }));
  // testa motore nera
  drum.add(mesh(lathe([[0.27, 0.0], [0.275, 0.03], [0.26, 0.07], [0.2, 0.12], [0.1, 0.14], [0.0001, 0.145]], 28), black, { p: [0, 0.53, 0] }));
  drum.add(mesh(torus(0.1, 0.018, 8, 16, PI), black, { p: [0, 0.66, 0] }));
  for (const s of [-1, 1]) drum.add(mesh(cyl(0.024, 0.03, 0.04, 10), black, { p: [s * 0.1, 0.66, 0] }));
  for (let i = 0; i < 6; i++) drum.add(mesh(box(0.012, 0.006, 0.1), mat(0x101012), { p: [-0.08 + i * 0.03, 0.665, -0.12], r: [0.5, 0, 0] }, false));
  drum.add(mesh(rbox(0.05, 0.03, 0.04, 0.008, 1), yellow, { p: [0.12, 0.62, 0.17], r: [-0.6, 0, 0] }));
  drum.add(mesh(rbox(0.022, 0.018, 0.02, 0.005, 1), mat(0xe02a20), { p: [0.12, 0.64, 0.18], r: [-0.6, 0, 0] }, false));
  const led = ownGlow(0x55ff55, 1.5);
  drum.add(mesh(sphere(0.008, 8, 6), led, { p: [0.07, 0.635, 0.19] }, false));
  // ganci di chiusura in acciaio
  for (const a of [PI / 2, -PI / 2]) {
    const l = group([mesh(rbox(0.05, 0.08, 0.02, 0.006, 1), steel, { p: [0, 0, 0] }), mesh(cyl(0.006, 0.006, 0.06, 6), steel, { p: [0, 0.04, 0.012], r: [0, 0, PI / 2] }, false)], { p: [Math.sin(a) * 0.27, 0.52, Math.cos(a) * 0.27], r: [0, a, 0] });
    drum.add(l);
  }
  // maniglione di spinta
  for (const s of [-1, 1]) drum.add(mesh(cyl(0.012, 0.012, 0.5, 8), steel, { p: [s * 0.12, 0.42, -0.3], r: [0.12, 0, 0] }));
  drum.add(mesh(cyl(0.016, 0.016, 0.3, 10), black, { p: [0, 0.67, -0.33], r: [0, 0, PI / 2] }));
  for (const s of [-1, 1]) drum.add(mesh(rbox(0.04, 0.05, 0.05, 0.01, 1), black, { p: [s * 0.12, 0.13, -0.27] }));
  // tubo di scarico laterale + cavo avvolto
  drum.add(mesh(cable([[0.2, 0.13, -0.15], [0.26, 0.2, -0.08], [0.27, 0.4, -0.02], [0.24, 0.47, 0.06]], 0.014, 16, 8), mat(0x56565c, { rough: 0.7 }), {}, false));
  drum.add(mesh(cyl(0.017, 0.017, 0.03, 10), mat(0xe02a20), { p: [0.24, 0.47, 0.06], r: [0.8, 0, 0.5] }, false));
  for (let i = 0; i < 7; i++) drum.add(mesh(torus(0.045, 0.006, 4, 12), black, { p: [-0.12 - i * 0.004, 0.45, -0.32 - i * 0.004], r: [0, PI / 2 + 0.1, 0] }, false));
  // bocchettone e tubo spesso fino alla mano
  const inlet = new THREE.Vector3(drum.position.x + 0.0, drum.position.y + 0.4, drum.position.z + 0.27);
  drum.add(mesh(cyl(0.05, 0.05, 0.06, 16), black, { p: [0, 0.4, 0.27], r: [PI / 2, 0, 0] }));
  g.add(
    mesh(
      ribbedTube(
        [
          [inlet.x, inlet.y, inlet.z + 0.02],
          [inlet.x, inlet.y + 0.02, inlet.z + 0.2],
          [inlet.x + 0.15, inlet.y + 0.12, inlet.z + 0.35],
          [-0.12, 0.06, -0.25],
          [-0.03, 0.02, -0.12],
          [0, 0, -0.05],
        ],
        0.035,
        0.045,
        0.22,
        10,
      ),
      mat(0x2a2a2e, { rough: 0.7 }),
    ),
  );
  // tubo rigido in acciaio + bocchetta larga a terra
  const A = 0.62;
  const WL = 0.5;
  const stick = group([], { r: [A, 0, 0] });
  g.add(stick);
  stick.add(mesh(cyl(0.04, 0.036, 0.1, 14), black, { p: [0, 0, -0.02], r: [PI / 2, 0, 0] }));
  stick.add(mesh(rbox(0.03, 0.05, 0.06, 0.01, 1), yellow, { p: [0, 0.045, 0.0] }));
  stick.add(mesh(cyl(0.024, 0.024, WL - 0.03, 14), steel, { p: [0, 0, (0.03 + WL) / 2], r: [PI / 2, 0, 0] }));
  stick.add(mesh(cyl(0.03, 0.03, 0.03, 14), black, { p: [0, 0, 0.2], r: [PI / 2, 0, 0] }));
  const head = group([], { p: [0, 0, WL], r: [-A, 0, 0] });
  stick.add(head);
  head.add(mesh(cyl(0.032, 0.03, 0.08, 14), black, { p: [0, -0.03, 0], r: [0.6, 0, 0] }));
  head.add(mesh(rbox(0.6, 0.045, 0.12, 0.018, 2), mat(0x3a3a40, { rough: 0.5 }), { p: [0, -0.08, 0.05] }));
  head.add(mesh(rbox(0.62, 0.016, 0.13, 0.006, 1), yellow, { p: [0, -0.055, 0.05] }));
  head.add(mesh(box(0.58, 0.03, 0.006), mat(0x111114, { rough: 1 }), { p: [0, -0.1, 0.11] }, false));
  head.add(mesh(box(0.58, 0.03, 0.006), mat(0x111114, { rough: 1 }), { p: [0, -0.1, -0.01] }, false));
  for (let i = 0; i < 16; i++) head.add(mesh(box(0.016, 0.022, 0.03), mat(0x8a6a3a, { rough: 1 }), { p: [-0.27 + i * 0.036, -0.1, 0.08] }, false));
  for (const s of [-1, 1]) {
    const w = wheel(0.025, 0.02, { tire: 0x1e1e22, rim: 0xffc20e, bolts: 0, seg: 12, side: s });
    w.g.position.set(s * 0.32, -0.088, 0.0);
    head.add(w.g);
    casterSpin.push(w.spin);
  }
  head.add(decal('kr-haz2', 512, 48, hazardDraw('#ffc20e', '#1c1c1c', 20), 0.56, 0.025, { p: [0, -0.08, 0.1105] }));
  const nozzle = nozzleAt(head, [0, -0.08, 0.13]);
  let roll = 0, swivel = 0;
  return {
    group: g,
    nozzle,
    mount: 'hand',
    anim(t, dt, s) {
      roll += (dt * s.speed) / 0.026;
      for (const w of casterSpin) w.rotation.x = roll;
      swivel = damp(swivel, s.speed > 0.2 ? 0 : Math.sin(t * 0.7) * 0.6, 3, dt);
      casters.forEach((c, i) => (c.rotation.y = swivel * (i % 2 ? 1 : -1)));
      led.emissiveIntensity = s.sucking ? 2.5 + Math.sin(t * 25) * 0.5 : 0.8;
      drum.position.x = bid.x - 0.78 + (s.sucking ? Math.sin(t * 70) * 0.002 * s.power : 0);
    },
  };
}

// ---------- Spazzatrice Duletti: la spazzatrice comunale che Bidino guida ----------
function makeSpazzatrice(): ToolModel {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const white = mat(0xf3f1ea, { rough: 0.4 }), orange = mat(0xff7a1a, { rough: 0.45 }), d = mat(0x2c2d33, { rough: 0.6 }), steel = metal(0xbfc3cc, 0.3), glassM = glass(0xbfe0ff, 0.28), grey = mat(0x6c6f78, { rough: 0.5 });
  // telaio
  body.add(mesh(rbox(1.24, 0.34, 2.7, 0.08, 2), d, { p: [0, 0.42, -0.05] }));
  body.add(mesh(rbox(1.3, 0.1, 2.8, 0.04, 1), grey, { p: [0, 0.6, -0.05] }));
  // cabina
  const cab = group([], { p: [0, 0.65, 0.72] });
  body.add(cab);
  cab.add(mesh(rbox(1.24, 0.42, 1.0, 0.08, 2), white, { p: [0, 0.21, 0] }));
  cab.add(mesh(rbox(1.26, 0.08, 1.02, 0.03, 1), orange, { p: [0, 0.3, 0] }));
  cab.add(mesh(rbox(1.26, 0.1, 1.04, 0.04, 2), white, { p: [0, 1.2, -0.02] }));
  cab.add(mesh(rbox(1.18, 0.04, 0.96, 0.02, 1), orange, { p: [0, 1.27, -0.02] }));
  // montanti
  for (const sx of [-1, 1])
    for (const [z, rx] of [[0.47, -0.12], [-0.46, 0]] as const) cab.add(mesh(rbox(0.06, 0.8, 0.06, 0.02, 1), d, { p: [sx * 0.59, 0.8, z], r: [rx, 0, 0] }));
  // vetri
  cab.add(mesh(box(1.14, 0.76, 0.02), glassM, { p: [0, 0.8, 0.46], r: [-0.12, 0, 0] }, false));
  for (const sx of [-1, 1]) cab.add(mesh(box(0.02, 0.74, 0.88), glassM, { p: [sx * 0.6, 0.8, 0] }, false));
  cab.add(mesh(box(1.14, 0.5, 0.02), glassM, { p: [0, 0.9, -0.48] }, false));
  cab.add(mesh(rbox(1.16, 0.2, 0.03, 0.01, 1), white, { p: [0, 0.5, -0.48] }));
  // porta: maniglia e cerniere
  for (const sx of [-1, 1]) {
    cab.add(mesh(rbox(0.02, 0.03, 0.12, 0.008, 1), steel, { p: [sx * 0.63, 0.5, -0.25] }));
    cab.add(mesh(box(0.012, 0.75, 0.025), d, { p: [sx * 0.615, 0.8, 0.05] }, false));
  }
  // tergicristalli
  for (const sx of [-0.25, 0.25]) cab.add(mesh(box(0.4, 0.015, 0.01), d, { p: [sx, 0.5, 0.5], r: [-0.12, 0, sx > 0 ? 0.5 : 0.4] }, false));
  // interno: sedile, volante, cruscotto
  const seat = new THREE.Object3D();
  seat.name = 'seat';
  seat.position.set(0, 0.65 + 0.33, 0.58);
  body.add(seat);
  cab.add(mesh(rbox(0.5, 0.1, 0.42, 0.04, 2), mat(0x3a3c44, { rough: 0.9 }), { p: [0, 0.27, -0.12] }));
  cab.add(mesh(rbox(0.3, 0.2, 0.3, 0.04, 1), d, { p: [0, 0.12, -0.12] }));
  cab.add(mesh(rbox(0.5, 0.5, 0.1, 0.05, 2), mat(0x3a3c44, { rough: 0.9 }), { p: [0, 0.42, -0.36], r: [-0.12, 0, 0] }));
  cab.add(mesh(rbox(1.1, 0.1, 0.2, 0.03, 2), d, { p: [0, 0.42, 0.36] }));
  for (let i = 0; i < 3; i++) cab.add(mesh(cyl(0.03, 0.03, 0.01, 12), ownGlow([0x5dff8a, 0xffc14a, 0x4ad2ff][i], 1.2), { p: [-0.3 + i * 0.08, 0.475, 0.33], r: [-0.5, 0, 0] }, false));
  const steer = group([], { p: [0, 0.58, 0.24], r: [-0.9, 0, 0] });
  cab.add(steer);
  steer.add(mesh(torus(0.13, 0.016, 8, 24), d));
  steer.add(mesh(box(0.24, 0.02, 0.01), d, {}, false));
  steer.add(mesh(cyl(0.025, 0.025, 0.25, 8), d, { p: [0, 0, -0.13], r: [PI / 2, 0, 0] }));
  cab.add(mesh(rbox(0.12, 0.5, 0.06, 0.02, 1), grey, { p: [0.32, 0.3, 0.2], r: [0.3, 0, 0] }));
  cab.add(mesh(sphere(0.03, 8, 6), mat(0xe02a20), { p: [0.32, 0.56, 0.12] }, false));
  // tetto: lampeggianti e barra luci
  const beacons = [beacon(0xff8a1a, 0.09), beacon(0xff8a1a, 0.09)];
  beacons[0].g.position.set(-0.4, 1.94, 0.85);
  beacons[1].g.position.set(0.4, 1.94, 0.85);
  for (const b of beacons) body.add(b.g);
  body.add(mesh(rbox(0.5, 0.06, 0.12, 0.02, 1), d, { p: [0, 1.95, 1.15] }));
  for (const sx of [-0.15, 0.15]) body.add(mesh(rbox(0.12, 0.05, 0.02, 0.01, 1), mat(0xffffff, { emissive: 0xfff2d0, emissiveIntensity: 0.8 }), { p: [sx, 1.95, 1.215] }, false));
  // specchietti
  for (const sx of [-1, 1]) {
    const m = mirror(sx, 0.2, 1.1);
    m.position.set(sx * 0.62, 1.35, 1.12);
    body.add(m);
  }
  // muso: paraurti, fari, frecce, bocca d'aspirazione
  body.add(mesh(rbox(1.3, 0.16, 0.14, 0.05, 2), d, { p: [0, 0.48, 1.32] }));
  body.add(mesh(rbox(1.2, 0.28, 0.08, 0.04, 2), white, { p: [0, 0.72, 1.24] }));
  for (const sx of [-1, 1]) {
    const h = headlight(0.06);
    h.position.set(sx * 0.42, 0.74, 1.29);
    body.add(h);
    body.add(mesh(rbox(0.08, 0.05, 0.03, 0.01, 1), mat(0xffa020, { emissive: 0xff8a00, emissiveIntensity: 0.6 }), { p: [sx * 0.55, 0.74, 1.28] }, false));
  }
  body.add(decal('du-front', 512, 96, labelDraw('DULETTI', { fg: '#ff7a1a', size: 0.75 }), 0.4, 0.075, { p: [0, 0.74, 1.282] }));
  body.add(mesh(rbox(0.9, 0.12, 0.24, 0.04, 2), d, { p: [0, 0.14, 1.2] }));
  body.add(mesh(box(0.8, 0.07, 0.02), mat(0x0a0a0c, { rough: 1 }), { p: [0, 0.11, 1.325] }, false));
  for (let i = 0; i < 12; i++) body.add(mesh(box(0.05, 0.05, 0.02), mat(0x111114, { rough: 1 }), { p: [-0.33 + i * 0.06, 0.05, 1.31] }, false));
  // spazzole laterali rotanti
  const brushes: THREE.Group[] = [];
  const bristleA = mat(0x2a2a2e, { rough: 0.9 }), bristleB = mat(0xffc21a, { rough: 0.9 });
  for (const sx of [-1, 1]) {
    body.add(mesh(rbox(0.06, 0.06, 0.4, 0.02, 1), grey, { p: [sx * 0.5, 0.25, 1.35], r: [0.4, sx * 0.4, 0] }));
    const bru = group([], { p: [sx * 0.62, 0.09, 1.52] });
    body.add(bru);
    bru.add(mesh(cyl(0.05, 0.05, 0.12, 12), grey, { p: [0, 0.08, 0] }));
    const disc = new THREE.Group();
    bru.add(disc);
    disc.add(mesh(cyl(0.16, 0.18, 0.04, 20), d, { p: [0, 0.0, 0] }));
    disc.add(mesh(cyl(0.06, 0.06, 0.03, 12), orange, { p: [0, 0.03, 0] }, false));
    disc.add(boltRing(5, 0.1, 0.012, steel, { p: [0, 0.02, 0] }));
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      disc.add(mesh(box(0.025, 0.012, 0.2), i % 2 ? bristleA : bristleB, { p: [Math.sin(a) * 0.24, -0.05, Math.cos(a) * 0.24], r: [0, a, 0] }, false).rotateX(0.35));
    }
    brushes.push(disc);
  }
  // tramoggia posteriore
  const hop = group([], { p: [0, 0.65, -0.55] });
  body.add(hop);
  hop.add(mesh(rbox(1.26, 1.0, 1.5, 0.12, 2), white, { p: [0, 0.52, 0] }));
  hop.add(mesh(rbox(1.28, 0.1, 1.52, 0.04, 1), orange, { p: [0, 0.32, 0] }));
  hop.add(mesh(rbox(1.28, 0.04, 1.52, 0.02, 1), orange, { p: [0, 0.42, 0] }));
  for (const sx of [-1, 1]) {
    hop.add(decal('du-side', 512, 160, labelDraw('Duletti', { fg: '#ff7a1a', size: 0.62, italic: true, sub: 'SERVIZIO PULIZIA STRADE' }), 0.8, 0.25, { p: [sx * 0.632, 0.7, 0.05], r: [0, sx * PI / 2, 0] }));
    hop.add(mesh(rbox(0.02, 0.18, 0.45, 0.008, 1), grey, { p: [sx * 0.635, 0.95, 0.4] }));
    for (let i = 0; i < 4; i++) hop.add(mesh(box(0.01, 0.015, 0.4), d, { p: [sx * 0.645, 0.89 + i * 0.04, 0.4] }, false));
  }
  // porta posteriore ribaltabile con strisce
  hop.add(mesh(rbox(1.2, 0.85, 0.06, 0.04, 2), white, { p: [0, 0.5, -0.77] }));
  hop.add(decal('du-chev', 512, 128, hazardDraw('#ff5a1a', '#ffffff', 10), 1.1, 0.22, { p: [0, 0.22, -0.801], r: [0, PI, 0] }));
  hop.add(mesh(cyl(0.035, 0.035, 1.24, 10), steel, { p: [0, 1.0, -0.76], r: [0, 0, PI / 2] }));
  for (const sx of [-1, 1]) {
    hop.add(mesh(cyl(0.025, 0.025, 0.5, 8), steel, { p: [sx * 0.66, 0.6, -0.55], r: [0.6, 0, 0] }));
    hop.add(mesh(cyl(0.04, 0.04, 0.25, 8), d, { p: [sx * 0.66, 0.43, -0.42], r: [0.6, 0, 0] }));
    hop.add(mesh(rbox(0.14, 0.08, 0.03, 0.015, 1), mat(0xe02020, { emissive: 0xc01010, emissiveIntensity: 0.5 }), { p: [sx * 0.45, 0.62, -0.81] }, false));
    hop.add(mesh(rbox(0.06, 0.08, 0.03, 0.015, 1), mat(0xffa020, { emissive: 0xff8a00, emissiveIntensity: 0.4 }), { p: [sx * 0.32, 0.62, -0.81] }, false));
  }
  hop.add(decal('du-plate', 256, 64, labelDraw('BD 001 NO', { bg: '#ffffff', fg: '#1c1c28', border: '#1c1c28', size: 0.55 }), 0.3, 0.07, { p: [0, 0.4, -0.802], r: [0, PI, 0] }));
  // tubo aspirafoglie manuale arrotolato dietro
  hop.add(mesh(ribbedTube([[0.45, 1.02, -0.3], [0.5, 1.2, -0.5], [0.4, 1.2, -0.8], [0.15, 1.05, -0.85], [0.05, 0.8, -0.86], [0.05, 0.55, -0.88]], 0.06, 0.05, 0.2, 12), mat(0x8a8d96, { rough: 0.6 })));
  hop.add(mesh(cyl(0.075, 0.07, 0.12, 14), orange, { p: [0.05, 0.5, -0.88] }));
  hop.add(mesh(torus(0.08, 0.015, 6, 14, PI), steel, { p: [0.05, 0.62, -0.86], r: [0, 0, 0] }, false));
  // tappo acqua, scarico, scaletta
  hop.add(mesh(cyl(0.08, 0.08, 0.06, 14), mat(0x2a7ad8), { p: [-0.35, 1.04, 0.2] }));
  hop.add(mesh(cyl(0.035, 0.035, 0.6, 10), steel, { p: [0.55, 1.2, 0.6] }));
  hop.add(mesh(cyl(0.045, 0.035, 0.06, 10), d, { p: [0.55, 1.52, 0.6], r: [0.4, 0, 0] }));
  for (let i = 0; i < 4; i++) hop.add(mesh(cyl(0.012, 0.012, 0.3, 6), steel, { p: [-0.5, 0.05 + i * 0.16, -0.82], r: [0, 0, PI / 2] }, false));
  for (const sx of [-0.65, -0.35]) hop.add(mesh(cyl(0.014, 0.014, 0.62, 6), steel, { p: [sx, 0.28, -0.82] }, false));
  // gradino laterale cabina
  for (const sx of [-1, 1]) {
    body.add(mesh(rbox(0.16, 0.03, 0.3, 0.01, 1), steel, { p: [sx * 0.6, 0.3, 0.55] }));
    body.add(mesh(cyl(0.015, 0.015, 0.5, 6), steel, { p: [sx * 0.64, 1.0, 0.25] }, false));
  }
  // ruote con parafanghi
  const wheels: THREE.Object3D[] = [];
  for (const [z, sx] of [[0.9, -1], [0.9, 1], [-0.95, -1], [-0.95, 1]] as const) {
    const w = wheel(0.29, 0.22, { tire: 0x26262a, rim: 0xf3f1ea, hub: 0xff7a1a, bolts: 6, seg: 18, side: sx });
    w.g.position.set(sx * 0.56, 0.29, z);
    g.add(w.g);
    wheels.push(w.spin);
    body.add(mesh(torus(0.34, 0.04, 6, 16, PI), d, { p: [sx * 0.6, 0.3, z], r: [0, PI / 2, 0] }, false));
  }
  const nozzle = nozzleAt(g, [0, 0.15, 1.45]);
  let roll = 0, br = 0;
  return {
    group: g,
    nozzle,
    mount: 'ride',
    seat,
    anim(t, dt, s) {
      roll += (dt * s.speed) / 0.29;
      for (const w of wheels) w.rotation.x = roll;
      br += dt * (s.sucking ? 6 + 8 * s.power : 1.5);
      brushes[0].rotation.y = -br;
      brushes[1].rotation.y = br;
      const on = s.sucking || s.speed > 0.1;
      beacons[0].set(on ? Math.max(0, Math.sin(t * 9)) : 0.1, t);
      beacons[1].set(on ? Math.max(0, Math.sin(t * 9 + PI)) : 0.1, t + 0.5);
      body.position.y = s.sucking ? Math.sin(t * 50) * 0.004 : Math.sin(t * 3) * 0.002;
    },
  };
}

// ---------- Turbina T-800: un motore d'aereo al contrario ----------
function makeTurbina(): ToolModel {
  const g = new THREE.Group();
  const chromeM = mat(0xeef1f6, { metal: 0.6, rough: 0.18 }), ti = mat(0xc8ccd4, { metal: 0.4, rough: 0.35 }), d = dark(), bronze = mat(0xc89a6a, { metal: 0.5, rough: 0.35 });
  const eng = group([], { p: [-0.34, 0.04, 0.78] });
  g.add(eng);
  const R = 0.36;
  // gondola: profilo ruotato attorno a Z
  const skin = lathe(
    [
      [R * 0.86, -0.5],
      [R * 0.97, -0.42],
      [R * 1.04, -0.2],
      [R * 1.06, 0.15],
      [R * 1.03, 0.38],
      [R * 0.98, 0.47],
      [R * 0.92, 0.5],
    ],
    36,
  );
  eng.add(mesh(skin, mat(0xe4e8ee, { metal: 0.5, rough: 0.28, side: THREE.DoubleSide }), { r: [PI / 2, 0, 0] }));
  eng.add(mesh(torus(R * 0.93, 0.03, 10, 40), chromeM, { p: [0, 0, 0.5] }));
  eng.add(mesh(cyl(R * 0.91, R * 0.91, 0.36, 32, true), mat(0x8a909a, { metal: 0.3, rough: 0.45, side: THREE.BackSide }), { p: [0, 0, 0.3], r: [PI / 2, 0, 0] }, false));
  eng.add(mesh(cyl(R * 0.9, R * 0.9, 0.02, 32), mat(0x15161a, { rough: 0.8 }), { p: [0, 0, 0.12], r: [PI / 2, 0, 0] }, false));
  // linee dei pannelli + rivetti
  for (const z of [0.18, -0.1, -0.32]) {
    eng.add(mesh(torus(R * 1.055, 0.004, 4, 40), d, { p: [0, 0, z] }, false));
    eng.add(boltRing(24, R * 1.06, 0.006, chromeM, { p: [0, 0, z + 0.02] }, 0, 'z'));
  }
  // anello luminoso dell'aspirazione
  const ringM = ownGlow(0x5ae0ff, 0.2, 0x2a3a44);
  eng.add(mesh(torus(R * 0.88, 0.011, 6, 48), ringM, { p: [0, 0, 0.46] }, false));
  // ventola
  const fan = group([], { p: [0, 0, 0.3] });
  eng.add(fan);
  const sp = canvasTex('tb-spiral', 256, 256, (c, w, h) => {
    c.fillStyle = '#f4f4f4';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#141414';
    c.lineWidth = w * 0.09;
    c.beginPath();
    c.moveTo(0, h);
    c.bezierCurveTo(w * 0.4, h * 0.7, w * 0.7, h * 0.3, w, 0);
    c.stroke();
  });
  fan.add(mesh(new THREE.ConeGeometry(0.085, 0.16, 24, 1), new THREE.MeshStandardMaterial({ map: sp, roughness: 0.3, metalness: 0.2 }), { p: [0, 0, 0.08], r: [PI / 2, 0, 0] }));
  fan.add(mesh(cyl(0.09, 0.09, 0.05, 24), mat(0xf4f4f4, { rough: 0.3 }), { p: [0, 0, -0.02], r: [PI / 2, 0, 0] }));
  const nb = 18;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * PI * 2;
    const bl = group([mesh(box(0.012, 0.24, 0.085), ti, { p: [0, 0.2, 0] })], { r: [0, 0, a] });
    (bl.children[0] as THREE.Mesh).rotation.y = 0.55;
    fan.add(bl);
  }
  // secondo stadio dietro (si intravede)
  const fan2 = group([], { p: [0, 0, 0.16] });
  eng.add(fan2);
  for (let i = 0; i < 24; i++) fan2.add(group([mesh(box(0.008, 0.2, 0.04), bronze, { p: [0, 0.2, 0], r: [0, -0.6, 0] })], { r: [0, 0, (i / 24) * PI * 2] }));
  // ugello di scarico con cono di coda
  eng.add(mesh(lathe([[R * 0.86, 0.0], [R * 0.75, -0.12], [R * 0.62, -0.2]], 32), mat(0x8a7a6a, { metal: 0.8, rough: 0.35, side: THREE.DoubleSide }), { p: [0, 0, -0.5], r: [PI / 2, 0, 0] }, false));
  eng.add(mesh(lathe([[0.0001, -0.2], [0.08, -0.12], [0.12, 0.0]], 18), ti, { p: [0, 0, -0.52], r: [PI / 2, 0, 0] }, false));
  eng.add(mesh(cyl(R * 0.84, R * 0.84, 0.02, 24), mat(0x0c0c0e), { p: [0, 0, -0.5], r: [PI / 2, 0, 0] }, false));
  // pilone in alto con maniglia
  eng.add(mesh(rbox(0.08, 0.14, 0.5, 0.03, 2), mat(0xd8dce4, { metal: 0.7, rough: 0.25 }), { p: [0, R + 0.06, -0.05] }));
  eng.add(mesh(torus(0.09, 0.016, 8, 16, PI), d, { p: [0, R + 0.12, 0.05], r: [0, PI / 2, 0] }));
  for (let i = 0; i < 5; i++) eng.add(mesh(box(0.09, 0.008, 0.04), d, { p: [0, R + 0.13, -0.15 - i * 0.05] }, false));
  // staffa posteriore fino all'impugnatura (la mano è a (0.34, -0.04, -0.78) nel sistema del motore)
  const gripM = mat(0x4a4d56, { metal: 0.4, rough: 0.35 });
  eng.add(mesh(cable([[0.2, 0.22, -0.3], [0.3, 0.2, -0.55], [0.34, 0.06, -0.74], [0.34, -0.04, -0.78]], 0.022, 14, 8), gripM));
  eng.add(mesh(cable([[0.3, -0.12, -0.38], [0.36, -0.12, -0.6], [0.34, -0.06, -0.78]], 0.018, 10, 8), gripM));
  eng.add(mesh(rbox(0.05, 0.16, 0.06, 0.018, 1), mat(0xff7a1a), { p: [0.34, -0.06, -0.8] }));
  eng.add(mesh(rbox(0.02, 0.04, 0.03, 0.008, 1), mat(0xe02a20), { p: [0.34, 0.0, -0.76] }, false));
  // scritte: T-800, pericolo, remove before flight
  eng.add(decal('tb-name', 256, 96, labelDraw('T-800', { fg: '#2a2d34', size: 0.75 }), 0.18, 0.07, { p: [R * 1.065, 0.05, -0.05], r: [0, PI / 2, 0] }));
  eng.add(decal('tb-name', 256, 96, labelDraw('T-800', { fg: '#2a2d34', size: 0.75 }), 0.18, 0.07, { p: [-R * 1.065, 0.05, -0.05], r: [0, -PI / 2, 0] }));
  const danger: (c: CanvasRenderingContext2D, w: number, h: number) => void = (c, w, h) => {
    c.fillStyle = '#e8262a';
    c.beginPath();
    c.moveTo(0, h * 0.15);
    c.lineTo(w / 2, h * 0.95);
    c.lineTo(w, h * 0.15);
    c.lineTo(w * 0.8, h * 0.15);
    c.lineTo(w / 2, h * 0.62);
    c.lineTo(w * 0.2, h * 0.15);
    c.closePath();
    c.fill();
    c.fillStyle = '#e8262a';
    c.font = `900 ${h * 0.14}px ${FONT}`;
    c.textAlign = 'center';
    c.fillText('PERICOLO', w / 2, h * 0.12);
  };
  for (const a of [0.9, -0.9]) {
    const d2 = decal('tb-danger', 256, 256, danger, 0.14, 0.14, { p: [Math.sin(a) * R * 1.05, Math.cos(a) * R * 1.05 * 0.2 + 0.12, 0.3], r: [0, a + (a > 0 ? 0 : 0), 0] });
    d2.position.set(Math.sin(a) * R * 1.06, 0.12, 0.28);
    d2.rotation.set(0, (a > 0 ? 1 : -1) * PI / 2, 0);
    eng.add(d2);
  }
  const tag = group([], { p: [R * 0.6, R * 0.75, 0.52] });
  eng.add(tag);
  tag.add(mesh(torus(0.012, 0.003, 4, 8), chromeM, {}, false));
  const ribbon = decal('tb-rbf', 512, 96, labelDraw('REMOVE BEFORE FLIGHT', { bg: '#d8262a', fg: '#ffffff', size: 0.5, radius: 6 }), 0.045, 0.22, { p: [0, -0.115, 0.004], r: [0, 0, 0.0] });
  ribbon.material = ribbon.material as THREE.MeshStandardMaterial;
  (ribbon.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  // il nastro è verticale: ruoto la texture a 90°
  ribbon.geometry = new THREE.PlaneGeometry(0.22, 0.045).rotateZ(PI / 2);
  tag.add(ribbon);
  const nozzle = nozzleAt(eng, [0, 0, 0.5]);
  let fanA = 0, spd = 0, tagA = 0;
  return {
    group: g,
    nozzle,
    mount: 'hand',
    anim(t, dt, s) {
      spd = damp(spd, s.sucking ? 6 + 46 * s.power : 1.2, 2.5, dt);
      fanA += spd * dt;
      fan.rotation.z = fanA;
      fan2.rotation.z = -fanA * 1.3;
      ringM.emissiveIntensity = s.sucking ? 1.5 + 3.5 * s.power + Math.sin(t * 30) * 0.3 : 0.2;
      tagA = damp(tagA, s.sucking ? 1.2 + Math.sin(t * 23) * 0.25 : Math.sin(t * 2) * 0.12, 6, dt);
      tag.rotation.x = -tagA;
      eng.position.y = 0.04 + (s.sucking ? Math.sin(t * 80) * 0.0025 * s.power : 0);
    },
  };
}

// ---------- Buco Nero Tascabile ----------
function makeBucoNero(): ToolModel {
  const g = new THREE.Group();
  const d = mat(0x24242c, { rough: 0.35, metal: 0.4 }), chromeM = metal(0xd0d4dc, 0.15), orange = mat(0xff7a1a, { rough: 0.4 }), violet = 0x9a5aff;
  // impugnatura e corpo base
  g.add(mesh(rbox(0.04, 0.12, 0.05, 0.016, 2), d, { p: [0, 0.0, -0.02], r: [-0.25, 0, 0] }));
  for (let i = 0; i < 4; i++) g.add(mesh(box(0.042, 0.006, 0.052), mat(0x101014), { p: [0, -0.04 + i * 0.022, -0.012 - i * 0.006], r: [-0.25, 0, 0] }, false));
  g.add(mesh(rbox(0.08, 0.05, 0.2, 0.02, 2), mat(0x3a3a46, { metal: 0.5, rough: 0.3 }), { p: [0, 0.07, 0.04] }));
  g.add(wrapDecal('bn-haz', 256, 32, hazardDraw('#ffc400', '#1c1c1c', 10), 0.041, 0.041, 0.02, PI, { p: [0, 0.07, -0.05], r: [PI / 2, 0, 0] }));
  for (let i = 0; i < 3; i++) g.add(mesh(cyl(0.008, 0.008, 0.01, 10), i === 0 ? orange : ownGlow([0x5dff8a, 0x9a5aff, 0xff3a6a][i], 1.4), { p: [-0.02 + i * 0.02, 0.098, 0.0] }, false));
  g.add(decal('bn-lbl', 256, 64, labelDraw('BNT-1  ⚠', { fg: '#ffc400', size: 0.6 }), 0.09, 0.022, { p: [0.0405, 0.07, 0.04], r: [0, PI / 2, 0] }));
  // forcella che regge il contenimento
  const C = new THREE.Vector3(0, 0.15, 0.3);
  for (const s of [-1, 1]) {
    g.add(mesh(cable([[s * 0.03, 0.08, 0.12], [s * 0.1, 0.1, 0.18], [s * 0.19, C.y, C.z]], 0.012, 12, 8), chromeM));
    g.add(mesh(sphere(0.02, 10, 8), orange, { p: [s * 0.19, C.y, C.z] }));
  }
  g.add(mesh(cable([[0, 0.09, 0.14], [0, 0.03, 0.25], [0, C.y - 0.17, C.z]], 0.008, 12, 6), mat(0x4ad2ff, { emissive: 0x2a8ac0, emissiveIntensity: 0.6 }), {}, false));
  // anelli giroscopici
  const core = group([], { p: [C.x, C.y, C.z] });
  g.add(core);
  const ring1 = new THREE.Group(), ring2 = new THREE.Group();
  core.add(ring1);
  ring1.add(ring2);
  ring1.add(mesh(torus(0.18, 0.012, 8, 48), d));
  ring1.add(mesh(torus(0.18, 0.004, 4, 48), ownGlow(violet, 1.5), { p: [0, 0, 0.012] }, false));
  ring2.add(mesh(torus(0.145, 0.01, 8, 40), chromeM, { r: [PI / 2, 0, 0] }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    ring1.add(mesh(rbox(0.03, 0.03, 0.035, 0.008, 1), orange, { p: [Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0] }, false));
    ring2.add(mesh(sphere(0.01, 8, 6), ownGlow(0xffd27a, 2), { p: [Math.cos(a) * 0.145, 0, Math.sin(a) * 0.145] }, false));
  }
  for (const s of [-1, 1]) ring1.add(mesh(cyl(0.012, 0.012, 0.03, 8), chromeM, { p: [s * 0.19, 0, 0], r: [0, 0, PI / 2] }, false));
  // il buco nero: sfera nera, anello di fotoni, alone, disco di accrescimento
  const hole = new THREE.Group();
  core.add(hole);
  hole.add(mesh(sphere(0.055, 24, 18), new THREE.MeshBasicMaterial({ color: 0x000000 }), {}, false));
  const halo = new THREE.MeshBasicMaterial({ color: violet, transparent: true, opacity: 0.35, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false });
  hole.add(mesh(sphere(0.075, 24, 18), halo, {}, false));
  const photonM = new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const photon = mesh(torus(0.058, 0.003, 4, 48), photonM, {}, false);
  hole.add(photon);
  const diskTex = canvasTex('bn-disk', 256, 256, (c, w, h) => {
    const cx = w / 2, cy = h / 2;
    const gr = c.createRadialGradient(cx, cy, w * 0.2, cx, cy, w * 0.5);
    gr.addColorStop(0, 'rgba(255,250,230,1)');
    gr.addColorStop(0.25, 'rgba(255,190,90,0.95)');
    gr.addColorStop(0.6, 'rgba(230,80,150,0.6)');
    gr.addColorStop(1, 'rgba(120,60,255,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'destination-out';
    c.lineWidth = w * 0.012;
    for (let k = 0; k < 9; k++) {
      c.strokeStyle = `rgba(0,0,0,${0.35 + (k % 3) * 0.15})`;
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (k / 9) * PI * 2 + i * 0.09, r = w * (0.22 + i * 0.007);
        if (i === 0) c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        else c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      c.stroke();
    }
  });
  const diskM = new THREE.MeshBasicMaterial({ map: diskTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const disk = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.16, 48, 1), diskM);
  {
    // uv radiali: la texture è un disco, rimappo le uv della ring sul quadrato
    const p = disk.geometry.attributes.position, uv = disk.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / 0.32, 0.5 + p.getY(i) / 0.32);
  }
  const diskG = group([disk], { r: [PI / 2 - 0.35, 0, 0.2] });
  hole.add(diskG);
  // particelle che spiraleggiano dentro
  const NP = 60;
  const pp = new Float32Array(NP * 3), seeds = Array.from({ length: NP }, (_, i) => ({ a: i * 2.39, r: 0.06 + ((i * 0.61) % 1) * 0.12, y: ((i * 0.37) % 1) - 0.5 }));
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffc27a, size: 0.012, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  diskG.add(pts);
  const nozzle = nozzleAt(core, [0, 0, 0]);
  let spin = 0;
  return {
    group: g,
    nozzle,
    mount: 'hand',
    anim(t, dt, s) {
      const p = s.sucking ? 0.5 + s.power : 0.25;
      spin += dt * p;
      ring1.rotation.set(spin * 1.1, spin * 0.7, 0);
      ring2.rotation.set(0, 0, spin * 2.3);
      disk.rotation.z = -spin * 6;
      halo.opacity = 0.25 + 0.2 * p + Math.sin(t * 6) * 0.05;
      photonM.opacity = 0.6 + 0.4 * Math.sin(t * 11) * 0.5 + 0.2 * p;
      hole.scale.setScalar(1 + (s.sucking ? Math.sin(t * 14) * 0.04 * s.power : 0));
      for (let i = 0; i < NP; i++) {
        const sd = seeds[i];
        sd.a += dt * p * (0.04 / sd.r) * 18;
        sd.r -= dt * p * 0.05;
        if (sd.r < 0.058) {
          sd.r = 0.17;
          sd.a = Math.random() * PI * 2;
        }
        pp[i * 3] = Math.cos(sd.a) * sd.r;
        pp[i * 3 + 1] = Math.sin(sd.a) * sd.r;
        pp[i * 3 + 2] = sd.y * 0.02 * (sd.r / 0.17);
      }
      pg.attributes.position.needsUpdate = true;
    },
  };
}
