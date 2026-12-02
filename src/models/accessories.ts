// Accessori: cappelli e vernici dei personaggi (src/cosmetics.ts), decorazioni dei robot che crescono di livello.
// Tutto va applicato PRIMA di optimizeModel: le parti ferme si fondono con il resto, quelle che girano
// (elica, lampeggiante, spazzola) le scopre l'animazione avvolta qui.
// Unità metri, y in su, fronte +Z (come gli agganci "head" di Bidino e Cingo).
import { THREE, PI, mat, mesh, group, rbox, box, cyl, sphere, torus, cone, lathe } from './kit';
import { ownGlow, beacon, canvasTex } from './tools';
import type { RobotModel } from './robots';

type Anim = (t: number, dt: number, speed: number, sucking: boolean) => void;
type Built = { g: THREE.Group; anim?: Anim };

// ======================= cappelli =======================
const R = 0.12; // raggio della testa per cui sono disegnati (la cupola di Cingo)
const gold = () => mat(0xffc93a, { metal: 0.55, rough: 0.25, emissive: 0x6a4200, emissiveIntensity: 0.35 });
const half = (r: number, ws = 20, hs = 8) => new THREE.SphereGeometry(r, ws, hs, 0, PI * 2, 0, PI / 2);
/** Mezzo disco davanti (visiere, tese). theta 0 = +Z. */
const halfDisc = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 18, 1, false, -PI / 2, PI);

function cappellino(): Built {
  const red = mat(0xd8383a, { rough: 0.6 }), white = mat(0xf4f1ea, { rough: 0.6 });
  const g = group([
    mesh(half(R * 1.02), red, { s: [1, 0.72, 1.04] }),
    mesh(halfDisc(R * 0.92, 0.012), red, { p: [0, 0.014, R * 0.62], r: [-0.14, 0, 0], s: [1, 1, 1.05] }),
    mesh(cyl(R * 1.03, R * 1.03, 0.018, 24), white, { p: [0, 0.009, 0] }, false),
    mesh(sphere(0.016, 8, 6), white, { p: [0, R * 0.72, 0] }, false),
    // pannello bianco davanti con la "T" di Trash-Me
    mesh(sphere(R * 0.36, 12, 8), white, { p: [0, R * 0.38, R * 0.72], s: [1, 0.8, 0.35], r: [-0.5, 0, 0] }, false),
    mesh(box(0.05, 0.012, 0.01), red, { p: [0, R * 0.5, R * 0.84], r: [-0.55, 0, 0] }, false),
    mesh(box(0.012, 0.045, 0.01), red, { p: [0, R * 0.38, R * 0.86], r: [-0.55, 0, 0] }, false),
  ]);
  return { g };
}
function elmetto(): Built {
  const orange = mat(0xff8a1a, { rough: 0.32 }), lampM = ownGlow(0xfff2b0, 1.4);
  const g = group([
    mesh(lathe([[R * 1.06, 0], [R * 1.06, 0.02], [R * 1.0, 0.06], [R * 0.82, 0.1], [R * 0.48, 0.128], [0.0001, 0.135]], 24), orange),
    mesh(cyl(R * 1.3, R * 1.34, 0.012, 28), orange, { p: [0, 0.008, 0.012], s: [1, 1, 1.1] }),
    mesh(rbox(0.035, 0.03, R * 1.7, 0.012, 1), orange, { p: [0, 0.118, 0] }, false),
    mesh(cyl(0.026, 0.03, 0.03, 12), mat(0x2a2a30), { p: [0, 0.07, R * 0.98], r: [PI / 2 - 0.35, 0, 0] }, false),
    mesh(cyl(0.02, 0.02, 0.008, 12), lampM, { p: [0, 0.075, R * 1.0 + 0.012], r: [PI / 2 - 0.35, 0, 0] }, false),
  ]);
  return { g };
}
function cuffie(): Built {
  const band = mat(0x2a2a34, { rough: 0.45 }), cup = mat(0x35c8ff, { rough: 0.3 }), pad = mat(0x1c1c22, { rough: 0.8 });
  const g = group([mesh(torus(R * 1.06, 0.013, 6, 24, PI), band, { p: [0, -0.01, 0] })]);
  for (const k of [-1, 1]) {
    g.add(mesh(cyl(0.05, 0.05, 0.035, 18), cup, { p: [k * (R * 1.06 + 0.02), -0.02, 0], r: [0, 0, PI / 2] }));
    g.add(mesh(torus(0.04, 0.012, 6, 16), pad, { p: [k * (R * 1.06 - 0.002), -0.02, 0], r: [0, PI / 2, 0] }, false));
    g.add(mesh(cyl(0.022, 0.022, 0.006, 12), ownGlow(0xff4fa0, 1.2), { p: [k * (R * 1.06 + 0.04), -0.02, 0], r: [0, 0, PI / 2] }, false));
  }
  return { g };
}
function cuoco(): Built {
  const white = mat(0xfbfaf6, { rough: 0.85 });
  const g = group([mesh(cyl(R * 0.92, R * 0.95, 0.07, 22), white, { p: [0, 0.035, 0] })]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    g.add(mesh(sphere(R * 0.5, 12, 8), white, { p: [Math.sin(a) * R * 0.52, 0.12, Math.cos(a) * R * 0.52] }, false));
  }
  g.add(mesh(sphere(R * 0.62, 14, 10), white, { p: [0, 0.16, 0] }, false));
  g.add(mesh(torus(R * 0.94, 0.006, 4, 24), mat(0xd8d4ca), { p: [0, 0.064, 0], r: [PI / 2, 0, 0] }, false));
  return { g };
}
function elica(): Built {
  const cols = [0xe8403a, 0xffcc2a, 0x3a8ae8, 0x4ac25a];
  const g = new THREE.Group();
  cols.forEach((c, i) => g.add(mesh(new THREE.SphereGeometry(R * 1.02, 6, 8, (i * PI) / 2, PI / 2, 0, PI / 2), mat(c, { rough: 0.55 }), { s: [1, 0.8, 1] })));
  g.add(mesh(cyl(R * 1.03, R * 1.03, 0.016, 24), mat(0x2a2a34, { rough: 0.6 }), { p: [0, 0.008, 0] }, false));
  g.add(mesh(cyl(0.006, 0.006, 0.05, 6), mat(0xd0d0d8, { metal: 0.5, rough: 0.3 }), { p: [0, R * 0.8 + 0.02, 0] }, false));
  const prop = group([], { p: [0, R * 0.8 + 0.045, 0] });
  g.add(prop);
  prop.add(mesh(sphere(0.012, 8, 6), mat(0xffcc2a), {}, false));
  for (const k of [-1, 1]) prop.add(mesh(rbox(0.11, 0.006, 0.032, 0.003, 1), mat(k > 0 ? 0xe8403a : 0x3a8ae8, { rough: 0.5 }), { p: [k * 0.06, 0, 0], r: [k * 0.3, 0, 0] }, false));
  let a = 0;
  return {
    g,
    anim(_t, dt, speed) {
      a += dt * (2.5 + speed * 4);
      prop.rotation.y = a;
    },
  };
}
function corona(): Built {
  const au = gold();
  const g = group([
    mesh(new THREE.CylinderGeometry(R * 0.86, R * 0.8, 0.05, 24, 1, true), mat(0xffc93a, { metal: 0.55, rough: 0.25, emissive: 0x6a4200, emissiveIntensity: 0.35, side: THREE.DoubleSide }), { p: [0, 0.03, 0] }),
    mesh(torus(R * 0.81, 0.008, 5, 28), au, { p: [0, 0.006, 0], r: [PI / 2, 0, 0] }, false),
    mesh(torus(R * 0.86, 0.007, 5, 28), au, { p: [0, 0.055, 0], r: [PI / 2, 0, 0] }, false),
  ]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2, r = R * 0.86;
    g.add(mesh(cone(0.02, 0.055, 6), au, { p: [Math.sin(a) * r, 0.082, Math.cos(a) * r] }, false));
    g.add(mesh(sphere(0.011, 8, 6), au, { p: [Math.sin(a) * r, 0.112, Math.cos(a) * r] }, false));
  }
  const gems = [0xff2a4a, 0x2a8aff, 0x3aff7a, 0xff2a4a];
  gems.forEach((c, i) => {
    const a = (i / 4) * PI * 2;
    g.add(mesh(sphere(0.014, 10, 8), mat(c, { rough: 0.1, emissive: c, emissiveIntensity: 0.5 }), { p: [Math.sin(a) * R * 0.86, 0.03, Math.cos(a) * R * 0.86], s: [1, 1, 0.6], r: [0, a, 0] }, false));
  });
  return { g };
}
function cilindro(): Built {
  const black = mat(0x1e1d24, { rough: 0.5 }), red = mat(0xc8283a, { rough: 0.5 });
  const g = group([
    mesh(cyl(R * 1.3, R * 1.3, 0.012, 28), black, { p: [0, 0.006, 0] }),
    mesh(cyl(R * 0.82, R * 0.76, 0.17, 24), black, { p: [0, 0.095, 0] }),
    mesh(cyl(R * 0.78, R * 0.78, 0.03, 24), red, { p: [0, 0.028, 0] }, false),
  ]);
  return { g };
}
function vichingo(): Built {
  const steel = mat(0xa8adb5, { metal: 0.5, rough: 0.3 }), horn = mat(0xf2e6c6, { rough: 0.5 }), band = mat(0x8a5a2a, { rough: 0.6 });
  const g = group([
    mesh(half(R * 1.03, 20, 8), steel, { s: [1, 0.85, 1] }),
    mesh(torus(R * 1.02, 0.014, 6, 28), band, { p: [0, 0.008, 0], r: [PI / 2, 0, 0] }),
    mesh(rbox(0.024, 0.11, R * 2.05, 0.01, 1), band, { p: [0, 0.05, 0], r: [0, 0, 0] }, false),
  ]);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2;
    g.add(mesh(sphere(0.008, 6, 4), steel, { p: [Math.sin(a) * R * 1.05, 0.012, Math.cos(a) * R * 1.05] }, false));
  }
  // corna: pezzi di cono sempre più sottili lungo un arco che sale
  for (const k of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 5; i++) {
      const u = i / 5;
      pts.push(new THREE.Vector3(k * (R * 0.85 + u * 0.09), 0.05 + u * u * 0.12, -u * 0.02));
    }
    for (let i = 0; i < 5; i++) {
      const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
      const r0 = 0.028 * (1 - i / 5) + 0.003, r1 = 0.028 * (1 - (i + 1) / 5) + 0.003;
      const m = mesh(cyl(r1, r0, len * 1.08, 10), horn, {}, false);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.add(m);
    }
  }
  return { g };
}
const HAT_MAKERS: Record<string, () => Built> = { cappellino, elmetto, cuffie, cuoco, elica, corona, cilindro, vichingo };
export function makeHat(id: string): Built | null {
  return HAT_MAKERS[id] ? HAT_MAKERS[id]() : null;
}

// ======================= vernici =======================
type Paint = { main: number; dark: number; rough?: number; metal?: number; emissive?: number; ei?: number; pattern?: 'camo' | 'stripes' };
const PAINT: Record<string, Paint> = {
  ciliegia: { main: 0xd8303a, dark: 0xa81e2a, rough: 0.28 },
  notte: { main: 0x2a3480, dark: 0x5a2c8a, rough: 0.3 },
  mimetica: { main: 0x6b7a3a, dark: 0x45522a, rough: 0.7, pattern: 'camo' },
  corsa: { main: 0xf4f4f0, dark: 0x2456d6, rough: 0.35, pattern: 'stripes' },
  oro: { main: 0xffd84a, dark: 0xffb21a, rough: 0.18, metal: 0.4, emissive: 0xb87400, ei: 0.55 },
  cromo: { main: 0xf4f8ff, dark: 0xb8c4d4, rough: 0.1, metal: 0.45, emissive: 0x5a6474, ei: 0.6 },
};
/** I colori della carrozzeria da sostituire, per personaggio (principale, scuro). */
const BODY: Record<string, [number, number]> = { bidino: [0xe9b13a, 0xc8902c], cingo: [0x5cc9ad, 0x3a9a86] };

const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** Mimetica: macchie a ciambella di quattro verdi-marroni. */
function camoDraw(c: CanvasRenderingContext2D, w: number, h: number) {
  const r = rng(7);
  c.fillStyle = '#9aae58';
  c.fillRect(0, 0, w, h);
  for (const col of ['#5f7232', '#d2bc82', '#33402a', '#7a9040']) {
    c.fillStyle = col;
    for (let i = 0; i < 14; i++) {
      const x = r() * w, y = r() * h, s = 10 + r() * 26;
      c.beginPath();
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * PI * 2, rr = s * (0.6 + r() * 0.6);
        for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
          if (k === 0) c.moveTo(x + ox + Math.cos(a) * rr, y + oy + Math.sin(a) * rr * 0.7);
        }
        c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.7);
      }
      c.closePath();
      c.fill();
    }
  }
}
/** Strisce da corsa: due bande blu. `wrap` = sulle superfici di rotazione (u = giro, 0 davanti). */
const stripesDraw = (wrap: boolean) => (c: CanvasRenderingContext2D, w: number, h: number) => {
  c.fillStyle = '#f4f4f0';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#2456d6';
  const bands = wrap ? [[-0.055, -0.02], [0.02, 0.055], [0.445, 0.48], [0.52, 0.555]] : [[0.39, 0.46], [0.54, 0.61]];
  for (const [a, b] of bands) {
    const x0 = ((a + 1) % 1) * w;
    c.fillRect(x0, 0, (b - a) * w, h);
    if (a < 0) c.fillRect(0, 0, b * w, h);
  }
  c.fillStyle = '#c82a3a';
  if (!wrap) for (const x of [0.465, 0.53]) c.fillRect(x * w, 0, 0.006 * w, h);
};

const near = (a: number, b: number) => Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) + Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) + Math.abs((a & 255) - (b & 255)) < 6;
/** Ridipinge la carrozzeria del personaggio (prima di optimizeModel). */
export function applyPaint(root: THREE.Object3D, charId: string, paintId: string) {
  const p = PAINT[paintId], body = BODY[charId];
  if (!p || !body) return;
  const o = { rough: p.rough, metal: p.metal, emissive: p.emissive, emissiveIntensity: p.ei ?? 1 };
  const main = mat(p.main, o), dark = mat(p.dark, o);
  let patterned: Record<string, THREE.Material> = {};
  if (p.pattern === 'camo') {
    const m = mat(0xffffff, { ...o, map: canvasTex('px-camo', 256, 256, camoDraw) });
    patterned = { LatheGeometry: m, BoxGeometry: m };
  } else if (p.pattern === 'stripes') {
    patterned = {
      LatheGeometry: mat(0xffffff, { ...o, map: canvasTex('px-stripes-wrap', 256, 32, stripesDraw(true)) }),
      BoxGeometry: mat(0xffffff, { ...o, map: canvasTex('px-stripes-box', 256, 32, stripesDraw(false)) }),
    };
  }
  root.traverse((x) => {
    const m = x as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const sm = m.material as THREE.MeshStandardMaterial;
    if (!sm.isMeshStandardMaterial || sm.map || sm.emissiveIntensity > 1.01) return;
    const hex = sm.color.getHex();
    if (near(hex, body[0])) m.material = (m.geometry.attributes.uv && patterned[m.geometry.type]) || main;
    else if (near(hex, body[1])) m.material = dark;
  });
}

/** Cappello e vernice su un personaggio appena costruito. Ritorna l'animazione in più (l'elica) se c'è. */
export function dressChar(m: { group: THREE.Group; head?: THREE.Object3D }, charId: string, hatId: string, paintId: string): Anim | undefined {
  applyPaint(m.group, charId, paintId);
  const hat = hatId && m.head ? makeHat(hatId) : null;
  if (!hat) return;
  hat.g.scale.setScalar(charId === 'bidino' ? 1.2 : 1);
  m.head!.add(hat.g);
  // il germoglio di Bidino e il lampeggiante di Cingo starebbero dentro il cappello
  for (const n of ['sprout', 'beacon']) {
    const o = m.group.getObjectByName(n);
    if (o) o.visible = false;
  }
  return hat.anim;
}

// ======================= robot che crescono =======================
/** Scala del robot al livello (1..5): +6% a livello. */
export const robotScale = (lvl: number) => 1 + 0.06 * (lvl - 1);
const badgeDraw = (lvl: number) => (c: CanvasRenderingContext2D, w: number, h: number) => {
  const au = lvl >= 4;
  const cx = w / 2, cy = h / 2, r = w * 0.4;
  // scudo tondo con bordo
  c.beginPath();
  c.arc(cx, cy, r + 6, 0, PI * 2);
  c.fillStyle = '#1f2430';
  c.fill();
  const gr = c.createLinearGradient(0, cy - r, 0, cy + r);
  gr.addColorStop(0, au ? '#ffe680' : '#f4f6fa');
  gr.addColorStop(1, au ? '#e09a1a' : '#9aa4b4');
  c.beginPath();
  c.arc(cx, cy, r, 0, PI * 2);
  c.fillStyle = gr;
  c.fill();
  c.fillStyle = '#1f2430';
  c.font = `900 ${Math.round(r * 1.15)}px system-ui, "Arial Black", sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(lvl), cx, cy + r * 0.08);
  // stelline sotto
  c.fillStyle = au ? '#fff3b0' : '#ffffff';
  c.strokeStyle = '#1f2430';
  c.lineWidth = 3;
  const n = lvl - 1;
  for (let i = 0; i < n; i++) {
    const x = cx + (i - (n - 1) / 2) * 22, y = cy + r + 2;
    c.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -PI / 2 + (k * PI) / 5, rr = k % 2 ? 4.5 : 10;
      c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    c.closePath();
    c.stroke();
    c.fill();
  }
};
const _ray = new THREE.Raycaster();
/** Quota della superficie del modello sotto (x, z), dall'alto. */
function topAt(root: THREE.Object3D, x: number, z: number, from: number): number | null {
  _ray.set(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0));
  const hits = _ray.intersectObject(root, true).filter((h) => (h.object as THREE.Mesh).isMesh && (h.object as THREE.Mesh).material && !((h.object as THREE.Mesh).material as THREE.Material).transparent);
  return hits.length ? hits[0].point.y : null;
}

/**
 * Livello del robot (1..5): più grande, distintivo col numero, finiture cromate (oro dal 4), lampeggiante dal 3,
 * alettone dal 4, seconda coppia di spazzole al 5. Da chiamare prima di optimizeModel.
 */
export function decorateRobot(m: RobotModel, lvl: number): RobotModel {
  if (lvl <= 1) return m;
  const g = m.group;
  g.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(g);
  const size = bb.getSize(new THREE.Vector3());
  const flies = !!m.hover;
  const k = Math.max(0.35, Math.min(size.x, size.z)); // taglia per i pezzi aggiunti
  const spins: ((t: number, dt: number, sp: number, suck: boolean) => void)[] = [];
  // finiture: i metalli diventano cromo lucido (oro dal livello 4)
  const trim = lvl >= 4 ? gold() : mat(0xeef2f8, { metal: 0.6, rough: 0.14, emissive: 0x1a1e24, emissiveIntensity: 1 });
  g.traverse((x) => {
    const mm = x as THREE.Mesh;
    if (!mm.isMesh || Array.isArray(mm.material)) return;
    const sm = mm.material as THREE.MeshStandardMaterial;
    if (sm.isMeshStandardMaterial && sm.metalness >= 0.3 && !sm.map && !sm.transparent && sm.emissiveIntensity <= 1.01) mm.material = trim;
  });
  // lampeggiante in cima
  if (lvl >= 3) {
    const top = flies ? bb.max.y : topAt(g, 0, bb.getCenter(new THREE.Vector3()).z, bb.max.y + 1) ?? bb.max.y;
    const bc = beacon(lvl >= 4 ? 0xffb21a : 0x2a9aff, Math.max(0.05, k * 0.09));
    bc.g.position.set(0, top - 0.005, flies ? 0 : bb.getCenter(new THREE.Vector3()).z);
    g.add(bc.g);
    spins.push((t, _dt, _sp, suck) => bc.set(suck ? 1 : 0.35, t));
  }
  // alettone sul retro (solo chi va per terra)
  if (lvl >= 4 && !flies) {
    const z = bb.min.z + size.z * 0.12;
    const y = topAt(g, 0, z, bb.max.y + 1) ?? bb.max.y * 0.8;
    const wing = group([], { p: [0, y, z] });
    const carbon = mat(0x23252c, { rough: 0.4 }), au = trim;
    const w = size.x * 0.82, hh = Math.max(0.05, k * 0.09);
    wing.add(mesh(rbox(w, Math.max(0.02, k * 0.035), Math.max(0.08, k * 0.16), 0.01, 1), carbon, { p: [0, hh, 0], r: [0.12, 0, 0] }));
    for (const sx of [-1, 1]) {
      wing.add(mesh(box(0.025 * Math.max(1, k * 2), hh, 0.03 * Math.max(1, k * 2)), au, { p: [sx * w * 0.3, hh / 2, 0] }, false));
      wing.add(mesh(box(0.012 * Math.max(1, k * 2), hh * 0.9, Math.max(0.1, k * 0.2)), au, { p: [sx * w / 2, hh, 0] }, false));
    }
    g.add(wing);
  }
  // seconda coppia di spazzole rotanti davanti
  if (lvl >= 5 && !flies) {
    const bristle = mat(0xffd23a, { rough: 0.9 }), hub = mat(0x2a2a30, { rough: 0.6 });
    for (const sx of [-1, 1]) {
      const r = Math.max(0.1, Math.min(0.4, k * 0.17));
      const b = group([], { p: [sx * size.x * 0.36, 0.035, bb.max.z - r * 1.1] });
      const spin = new THREE.Group();
      b.add(spin);
      spin.add(mesh(cyl(r * 0.35, r * 0.4, 0.04, 12), hub, {}, false));
      spin.add(mesh(cyl(r * 0.12, r * 0.12, 0.05, 8), trim, { p: [0, 0.02, 0] }, false));
      // setole a raggiera: ognuna nel suo spicchio, punta verso fuori e un po' in giù
      for (let i = 0; i < 12; i++) spin.add(group([mesh(cone(Math.max(0.01, r * 0.08), r, 4), bristle, { p: [0, -0.015, r * 0.55], r: [PI / 2 + 0.12, 0, 0] }, false)], { r: [0, (i / 12) * PI * 2, 0] }));
      spins.push((_t, dt, sp, suck) => (spin.rotation.y += dt * sx * (suck || sp > 0.2 ? 14 : 2)));
      g.add(b);
    }
  }
  // distintivo col numero sopra la testa (sprite: sempre rivolto alla camera)
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex('robot-badge-' + lvl, 128, 128, badgeDraw(lvl)), transparent: true, depthWrite: false }));
  const bs = Math.max(0.3, Math.min(1.6, Math.max(size.x, size.z) * 0.32));
  sp.scale.setScalar(bs);
  sp.position.set(0, bb.max.y + bs * 0.75 + (lvl >= 3 ? k * 0.12 : 0), flies ? 0 : bb.getCenter(new THREE.Vector3()).z);
  sp.renderOrder = 5;
  g.add(sp);
  g.scale.setScalar(robotScale(lvl));
  const base = m.anim;
  return {
    ...m,
    anim(t, dt, s) {
      base(t, dt, s);
      for (const f of spins) f(t, dt, s.speed, s.sucking);
      sp.position.y += 0; // il distintivo segue il gruppo
    },
  };
}
