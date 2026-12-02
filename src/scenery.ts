// Lo scenario delle zone (lampioni, muri rotti, casolari, balle di fieno, pioppi, ombrelloni, pontili, palazzi,
// fontane, pini, baite, cactus, palme, rocce, case di fango, lastroni di ghiaccio, gru) e il cielo del tema.
// Dove stanno lo decide worlds.ts; qui i modelli low-poly a colori per vertice, fusi in UNA mesh per riquadro
// di 192 m (una draw call per riquadro inquadrato, il frustum culling di three fa il resto).
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HALF, hash } from './field';
import { groundY } from './terrain';
import { activeTheme, scenery, type Prop, type PropKind } from './worlds';
import { PI, bake, box, cone, cyl, part, sphere } from './models/kit';
import type { TreeVariant } from './models/trees';

// ---------- modelli ----------
type P = THREE.BufferGeometry;
const ico = (r: number, d = 0) => new THREE.IcosahedronGeometry(r, d);
const dode = (r: number) => new THREE.DodecahedronGeometry(r, 0);
/** Prisma triangolare (tetto a capanna): larghezza w, altezza h, profondità d, colmo lungo z. */
function gable(w: number, h: number, d: number) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}
/** Colora a spicchi alterni una geometria (ombrelloni, cabine). */
function stripes(g: P, a: number, b: number, n: number) {
  const ca = new THREE.Color(a), cb = new THREE.Color(b);
  const pos = g.attributes.position, col = g.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const k = Math.floor(((Math.atan2(cz, cx) / (2 * PI)) * n + n) % n) % 2;
    for (let j = 0; j < 3; j++) col.setXYZ(i + j, ...((k ? ca : cb).toArray() as [number, number, number]));
  }
  return g;
}

function lamp(v: number) {
  const dark = 0x2e3440;
  const p = [
    part(cyl(0.1, 0.14, 4.4, 6), dark, { p: [0, 2.2, 0] }),
    part(cyl(0.16, 0.2, 0.4, 6), dark, { p: [0, 0.2, 0] }),
    part(box(0.08, 0.08, 1.1), dark, { p: [0, 4.35, 0.5] }),
    part(box(0.36, 0.14, 0.5), dark, { p: [0, 4.3, 1.0] }),
    part(box(0.3, 0.05, 0.42), 0xfff1c0, { p: [0, 4.22, 1.0] }),
  ];
  const g = bake(p);
  if (v === 1) g.applyMatrix4(new THREE.Matrix4().makeRotationX(0.22)); // storto
  return g;
}
function wall(v: number) {
  const col = [0xb9775a, 0x9a958c, 0xc29a6a][v], col2 = [0xd8cfc0, 0x7d7a74, 0xa8804f][v];
  const p: P[] = [];
  for (let i = 0; i < 6; i++) {
    const h = 0.5 + hash(i, 700 + v) * 1.5 * (i === 0 || i === 5 ? 0.5 : 1);
    p.push(part(box(1.02, h, 0.38), i % 2 ? col : col2, { p: [-2.5 + i, h / 2 - 0.2, 0] }));
  }
  for (let i = 0; i < 4; i++) p.push(part(box(0.4, 0.2, 0.25), col, { p: [-2 + i * 1.3 + hash(i, 710) * 0.5, 0.05, 0.5 + hash(i, 711) * 0.6], r: [0, hash(i, 712) * 3, 0] }));
  return bake(p);
}
function farm(v: number) {
  const wallC = v ? 0xe7c9a0 : 0xf0e0c4, roof = 0xb4472e;
  const p = [
    part(box(10, 7, 7), wallC, { p: [0, 3.5 - 1, 0] }),
    part(box(10.2, 0.6, 7.2), 0x9a8f80, { p: [0, -0.7, 0] }),
    part(gable(8, 2.6, 11), roof, { p: [0, 6, 0], r: [0, PI / 2, 0] }),
    part(box(0.7, 2, 0.7), 0xa8442c, { p: [2.8, 7.5, 1] }),
    part(box(1.4, 2.4, 0.1), 0x6a4a2e, { p: [-1.5, 1.2 - 1 + 1, 3.52] }),
  ];
  for (const x of [-3.5, 0.8, 3.5]) for (const y of [2.6, 4.8]) {
    if (x === -1.5 && y < 3) continue;
    p.push(part(box(1, 1.2, 0.1), 0x3a3f4a, { p: [x, y, 3.52] }), part(box(0.35, 1.25, 0.12), 0x3f7a3a, { p: [x - 0.7, y, 3.53] }), part(box(0.35, 1.25, 0.12), 0x3f7a3a, { p: [x + 0.7, y, 3.53] }));
    p.push(part(box(1, 1.2, 0.1), 0x3a3f4a, { p: [x, y, -3.52] }));
  }
  // fienile / portico di mattoni accanto
  if (v === 1) {
    p.push(part(box(6, 4.5, 6), 0xb06a48, { p: [8, 2.25 - 0.8, 0] }), part(gable(6.8, 1.8, 6.6), roof, { p: [8, 3.7, 0], r: [0, 0, 0] }));
    p.push(part(box(3.6, 3, 0.1), 0x2b2620, { p: [8, 1.2, 3.02] }));
  } else {
    p.push(part(box(4, 0.25, 4), 0x8a6a4a, { p: [-7, 3, 0] }));
    for (const [x, z] of [[-8.8, -1.8], [-8.8, 1.8], [-5.2, 1.8], [-5.2, -1.8]]) p.push(part(cyl(0.12, 0.12, 3.6, 6), 0x7a5a3a, { p: [x, 1.2, z] }));
  }
  return bake(p);
}
/** Capannone della periferia: lamiera ondulata, tetto basso, portone, un'insegna sbiadita. */
function shed(v: number) {
  const wallC = v ? 0xa9b4bd : 0xc7c2b6, roof = v ? 0x6d7a86 : 0x8a5a48;
  const p: P[] = [part(box(22, 8, 12), wallC, { p: [0, 3, 0] }), part(gable(12.8, 1.6, 22.6), roof, { p: [0, 7, 0], r: [0, PI / 2, 0] })];
  for (let i = 0; i < 12; i++) p.push(part(box(0.18, 7.6, 0.12), i % 2 ? wallC : 0x8d969e, { p: [-10.4 + i * 1.9, 3.2, 6.03] }));
  p.push(part(box(6, 5, 0.15), 0x5b636b, { p: [-4, 2.3, 6.1] }), part(box(6.4, 0.4, 0.3), 0x3a4048, { p: [-4, 4.9, 6.15] }));
  p.push(part(box(7, 1.4, 0.12), v ? 0x2f6fb8 : 0xc8402f, { p: [5, 5.6, 6.12] }));
  for (let i = 0; i < 3; i++) p.push(part(box(1.2, 1.2, 0.08), 0x9fb8c4, { p: [3 + i * 2.2, 3, 6.1] }));
  return bake(p);
}
function bale() {
  const g = cyl(0.8, 0.8, 1.2, 10);
  return bake([part(g, 0xd9b452, { r: [0, 0, PI / 2], p: [0, 0.72, 0] }), part(cyl(0.7, 0.7, 1.22, 10), 0xe8cc78, { r: [0, 0, PI / 2], p: [0, 0.72, 0] })]);
}
function poplar() {
  return bake([
    part(cyl(0.14, 0.24, 4, 6), 0x6b5a46, { p: [0, 1.8, 0] }),
    part(sphere(1, 7, 6), 0x3f7f2e, { p: [0, 6.6, 0], s: [1.15, 4.6, 1.15] }),
    part(sphere(1, 7, 5), 0x5f9e3a, { p: [0.25, 7.6, 0.2], s: [0.85, 3.2, 0.85] }),
  ]);
}
function umbrella(v: number) {
  const [a, b] = [[0xe8402f, 0xfaf5e8], [0x2f7fe8, 0xfaf5e8], [0xf2b632, 0x3aa05a]][v];
  const can = stripes(part(cone(1.5, 0.55, 12), a, { p: [0, 2.35, 0] }), a, b, 12);
  return bake([
    part(cyl(0.035, 0.035, 2.5, 5), 0xe8e8e8, { p: [0, 1.15, 0] }),
    can,
    part(box(0.7, 0.12, 1.8), 0xf4f0e6, { p: [1.0, 0.3, 0.3] }),
    part(box(0.7, 0.12, 0.5), 0xf4f0e6, { p: [1.0, 0.5, -0.55], r: [0.6, 0, 0] }),
    part(box(0.75, 0.02, 1.6), v === 1 ? 0xff7aa8 : 0x48c2d0, { p: [-1.1, 0.03, 0.2] }),
  ]);
}
function pier(v: number) {
  const deck = v ? 0x9aa0a6 : 0x9a7452, pile = v ? 0x6d737a : 0x5a4330;
  const p: P[] = [part(box(v ? 6 : 3, 0.3, 42), deck, { p: [0, 0, 17] })];
  for (let z = -3; z <= 37; z += 4) for (const x of v ? [-2.8, 2.8] : [-1.4, 1.4]) p.push(part(cyl(0.18, 0.18, 6, 6), pile, { p: [x, -3, z] }));
  if (!v) for (const x of [-1.45, 1.45]) p.push(part(box(0.08, 0.08, 42), 0x7a5a3a, { p: [x, 0.9, 17] }));
  if (!v) for (let z = -3; z <= 37; z += 4) for (const x of [-1.45, 1.45]) p.push(part(box(0.1, 0.9, 0.1), 0x7a5a3a, { p: [x, 0.45, z] }));
  if (v) for (let z = 0; z <= 36; z += 6) for (const x of [-2.6, 2.6]) p.push(part(cyl(0.18, 0.22, 0.5, 6), 0x2e3440, { p: [x, 0.4, z] }));
  p.push(...lampParts(0, 0.15, 37.5));
  return bake(p);
}
const lampParts = (x: number, y: number, z: number) => [part(cyl(0.06, 0.08, 3.4, 6), 0x2e3440, { p: [x, y + 1.7, z] }), part(sphere(0.25, 8, 6), 0xfff1c0, { p: [x, y + 3.5, z] })];
function palazzo(v: number) {
  const floors = [6, 8, 4, 5][v];
  const wallC = [0xe2b26a, 0xd9dcdf, 0xb5654a, 0xeab0a4][v], win = 0x2c3442, trim = [0xf4ead8, 0x9aa3ad, 0xe9dcc8, 0xfaf3ea][v];
  const W = 24, FH = 3.2, H = floors * FH;
  const p: P[] = [part(box(W, H + 2, W), wallC, { p: [0, H / 2 - 1, 0] }), part(box(W + 0.8, 0.5, W + 0.8), trim, { p: [0, H + 0.25, 0] })];
  // piano terra: negozi con le tende
  for (let k = 0; k < 4; k++) {
    const a = (k * PI) / 2, c = Math.cos(a), s = Math.sin(a);
    p.push(part(box(W - 2, 2.4, 0.1), 0x3a3530, { p: [s * (W / 2 + 0.02), 1.3, c * (W / 2 + 0.02)], r: [0, a, 0] }));
    p.push(part(box(W - 2, 0.12, 1.3), [0x3a8a4a, 0xc8402f, 0x2f6fb8, 0xe0a030][(k + v) % 4], { p: [s * (W / 2 + 0.6), 2.7, c * (W / 2 + 0.6)], r: [0, a, 0] }));
    for (let f = 1; f < floors; f++) p.push(part(box(W - 2.4, 1.3, 0.12), win, { p: [s * (W / 2 + 0.03), f * FH + 1.5, c * (W / 2 + 0.03)], r: [0, a, 0] }));
    for (let f = 1; f < floors; f++) p.push(part(box(W - 1, 0.18, 0.4), trim, { p: [s * (W / 2 + 0.15), f * FH + 0.65, c * (W / 2 + 0.15)], r: [0, a, 0] }));
  }
  if (v === 2) p.push(part(new THREE.ConeGeometry(W * 0.72, 4, 4, 1), 0xa8442c, { p: [0, H + 2.4, 0], r: [0, PI / 4, 0] }));
  else p.push(part(box(4, 2.4, 4), 0x9aa3ad, { p: [5, H + 1.6, -4] }), part(cyl(1.2, 1.2, 2.2, 8), 0x8a9098, { p: [-6, H + 1.6, 5] }));
  return bake(p);
}
function fountain() {
  return bake([
    part(cyl(2.6, 2.8, 0.7, 16), 0xcfc6b4, { p: [0, 0.2, 0] }),
    part(cyl(2.3, 2.3, 0.1, 16), 0x5ab4d4, { p: [0, 0.5, 0] }),
    part(cyl(0.35, 0.45, 2, 8), 0xcfc6b4, { p: [0, 1.4, 0] }),
    part(cyl(1, 0.5, 0.4, 12), 0xcfc6b4, { p: [0, 2.5, 0] }),
    part(sphere(0.35, 8, 6), 0x9ad8ec, { p: [0, 2.9, 0], s: [1, 1.6, 1] }),
  ]);
}
function pine(v: number) {
  const g = [0x1f4d2e, 0x2a6038, 0x356f42];
  const p: P[] = [part(cyl(0.16, 0.24, 2, 6), 0x5a4535, { p: [0, 0.9, 0] })];
  for (let i = 0; i < 4; i++) {
    const r = 2.1 - i * 0.45, y = 1.9 + i * 1.5;
    p.push(part(cone(r, 2.4, 8), g[i % 3], { p: [0, y + 1.2, 0], r: [0, i * 0.4, 0] }));
    if (v) p.push(part(cone(r * 0.62, 0.9, 8), 0xf2f6fa, { p: [0, y + 1.95, 0], r: [0, i * 0.4, 0] }));
  }
  return bake(p);
}
function chalet(v: number) {
  const wood = v ? 0x8a5a36 : 0x6e4a2e;
  const p = [
    part(box(7.4, 1.6, 6.4), 0x8f8a84, { p: [0, -0.2, 0] }),
    part(box(7, 3.2, 6), wood, { p: [0, 2.2, 0] }),
    part(gable(8.4, 3.4, 7.6), 0x4a3a32, { p: [0, 3.8, 0], r: [0, PI / 2, 0] }),
    part(box(0.8, 2.4, 0.8), 0x8f8a84, { p: [-2, 6, 1.2] }),
    part(box(1.2, 2, 0.1), 0x3a2618, { p: [0, 1.6, 3.02] }),
    part(box(1, 0.9, 0.1), 0xffd27a, { p: [-2.2, 2.6, 3.02] }),
    part(box(1, 0.9, 0.1), 0xffd27a, { p: [2.2, 2.6, 3.02] }),
    part(box(6.6, 0.15, 1.4), wood, { p: [0, 3.6, 3.6] }),
  ];
  for (let i = 0; i < 6; i++) p.push(part(box(0.08, 0.7, 0.08), wood, { p: [-3.2 + i * 1.28, 3.95, 4.25] }));
  return bake(p);
}
function cactus(v: number) {
  const g = 0x4f8a3a, g2 = 0x3f7330;
  if (v === 1) {
    // fico d'india: pale ovali
    const p: P[] = [];
    for (let i = 0; i < 6; i++) p.push(part(sphere(0.55, 8, 6), i % 2 ? g : g2, { p: [Math.sin(i * 2.3) * 0.5, 0.5 + (i % 3) * 0.7, Math.cos(i * 2.3) * 0.3], s: [1, 1.3, 0.3], r: [0, i * 1.1, Math.sin(i) * 0.4] }));
    for (let i = 0; i < 3; i++) p.push(part(sphere(0.1, 5, 4), 0xe8603a, { p: [Math.sin(i * 2.1) * 0.6, 2.1, Math.cos(i * 2.1) * 0.2] }));
    return bake(p);
  }
  return bake([
    part(cyl(0.34, 0.38, 3.6, 8), g, { p: [0, 1.8, 0] }),
    part(sphere(0.34, 8, 5), g, { p: [0, 3.6, 0] }),
    part(cyl(0.2, 0.2, 0.9, 6), g2, { p: [0.6, 1.5, 0], r: [0, 0, PI / 2] }),
    part(cyl(0.2, 0.22, 1.3, 6), g2, { p: [1.0, 2.1, 0] }),
    part(sphere(0.2, 6, 4), g2, { p: [1.0, 2.75, 0] }),
    part(cyl(0.2, 0.2, 0.7, 6), g2, { p: [-0.5, 2.1, 0], r: [0, 0, PI / 2] }),
    part(cyl(0.2, 0.22, 1, 6), g2, { p: [-0.8, 2.6, 0] }),
    part(sphere(0.2, 6, 4), g2, { p: [-0.8, 3.1, 0] }),
  ]);
}
function palm() {
  const p: P[] = [];
  let x = 0, y = 0;
  for (let i = 0; i < 5; i++) {
    const nx = x + 0.12 * i, ny = y + 1.25;
    p.push(part(cyl(0.2 - i * 0.02, 0.24 - i * 0.02, 1.3, 7), i % 2 ? 0x8a6a48 : 0x9a7a55, { p: [(x + nx) / 2, (y + ny) / 2, 0], r: [0, 0, -0.1 * i] }));
    x = nx;
    y = ny;
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    p.push(part(box(0.5, 0.05, 2.6), i % 2 ? 0x3f8a32 : 0x56a83c, { p: [x + Math.cos(a) * 1.1, y - 0.35, Math.sin(a) * 1.1], r: [0, -a + PI / 2, 0.0] }));
  }
  // le foglie cadono: ruoto ogni foglia verso il basso dopo la fusione (più semplice: due anelli)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2 + 0.4;
    p.push(part(box(0.4, 0.05, 1.8), 0x4c9a36, { p: [x + Math.cos(a) * 1.9, y - 0.95, Math.sin(a) * 1.9], r: [0.5 * Math.sin(a), -a + PI / 2, 0.5 * Math.cos(a)] }));
  }
  for (let i = 0; i < 3; i++) p.push(part(sphere(0.15, 6, 4), 0x6a4a2a, { p: [x + Math.cos(i * 2) * 0.25, y - 0.25, Math.sin(i * 2) * 0.25] }));
  return bake(p);
}
function rock(v: number) {
  const c = [0x8d8a84, 0x7c8088, 0xb4704a][v];
  return bake([part(dode(1), c, { p: [0, 0.35, 0], s: [1.4, 0.8, 1.1], r: [0.2, 0.5, 0.1] }), part(dode(0.6), c, { p: [0.9, 0.2, 0.5], r: [0.5, 0.2, 0.3] })]);
}
function adobe(v: number) {
  const mud = v ? 0xc99a64 : 0xd4a872, dark = 0x4a3020;
  const p = [part(box(7, 4, 6), mud, { p: [0, 1.4, 0] }), part(box(7.3, 0.5, 6.3), mud, { p: [0, 3.6, 0] }), part(box(1.2, 2, 0.1), dark, { p: [0.8, 1, 3.02] })];
  for (const x of [-2.2]) p.push(part(box(0.8, 0.8, 0.1), dark, { p: [x, 2.1, 3.02] }));
  for (let i = 0; i < 5; i++) p.push(part(cyl(0.09, 0.09, 0.9, 5), 0x7a5a3a, { p: [-3 + i * 1.5, 3.0, 3.2], r: [PI / 2, 0, 0] }));
  if (v) p.push(part(box(3.5, 2.6, 3.5), mud, { p: [-1.5, 4.6, -1] }), part(box(0.6, 0.6, 0.1), dark, { p: [-1.5, 4.6, 0.77] }));
  return bake(p);
}
function floe() {
  return bake([part(cyl(2, 2.2, 0.35, 7), 0xeef6fb, { s: [1, 1, 0.7] }), part(cyl(1.1, 1.3, 0.5, 6), 0xdfeef7, { p: [0.6, 0.1, 0.2] })]);
}
function crane() {
  const y = 0xf2b632, r = 0xc8402f;
  const p: P[] = [];
  for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) p.push(part(box(0.6, 16, 0.6), y, { p: [x, 8, z] }));
  p.push(part(box(7, 1, 7), y, { p: [0, 16, 0] }), part(box(4, 3, 5), r, { p: [0, 18, -1] }), part(box(1, 1, 30), y, { p: [0, 19, 10] }));
  p.push(part(box(0.1, 10, 0.1), 0x2e3440, { p: [0, 14, 22] }), part(box(2.4, 0.6, 1.4), 0x2e3440, { p: [0, 9, 22] }));
  for (let k = 0; k < 4; k++) p.push(part(box(0.25, 0.25, 9), y, { p: [k < 2 ? -3 : 3, 4 + (k % 2) * 7, 0], r: [k % 2 ? 0.75 : -0.75, 0, 0] }));
  return bake(p);
}
function tent(v: number) {
  const [a, b] = v ? [0x2f7fe8, 0xfaf5e8] : [0xe8402f, 0xfaf5e8];
  const p: P[] = [];
  for (let i = 0; i < 4; i++) p.push(part(box(0.5, 2.2, 2), i % 2 ? a : b, { p: [-0.75 + i * 0.5, 1.1, 0] }));
  p.push(part(gable(2.6, 0.8, 2.4), a, { p: [0, 2.2, 0] }), part(box(0.7, 1.6, 0.05), 0x3a3530, { p: [0, 0.8, 1.02] }));
  return bake(p);
}

const BUILDERS: Record<PropKind, (v: number) => P> = {
  lamp, wall, farm, bale, shed, poplar, umbrella, pier, palazzo, fountain, pine, chalet, cactus, palm, rock, adobe, floe, crane, tent,
};
/** Quanto è largo il piede (per appoggiare gli edifici sul pendio senza che galleggino). */
const FOOT: Partial<Record<PropKind, number>> = { shed: 9, farm: 5, palazzo: 11, chalet: 3.5, adobe: 3.5, fountain: 2.5, wall: 2.5, crane: 3, tent: 1.2 };

// ---------- costruzione ----------
const TILE = 192;
export function createScenery() {
  const T = activeTheme();
  const { props } = scenery();
  const geos = new Map<string, { pos: Float32Array; nor: Float32Array; col: Float32Array; idx: ArrayLike<number> }>();
  const geoOf = (k: PropKind, v: number) => {
    const key = k + v;
    let g = geos.get(key);
    if (!g) {
      const src = BUILDERS[k](v);
      src.deleteAttribute('uv');
      const m = mergeVertices(src, 1e-4);
      g = { pos: m.attributes.position.array as Float32Array, nor: m.attributes.normal.array as Float32Array, col: m.attributes.color.array as Float32Array, idx: m.index!.array };
      geos.set(key, g);
    }
    return g;
  };
  // raggruppa per riquadro
  const tiles = new Map<number, Prop[]>();
  for (const p of props) {
    const k = Math.floor((p.x + HALF + 512) / TILE) * 100 + Math.floor((p.z + HALF + 512) / TILE);
    let a = tiles.get(k);
    if (!a) tiles.set(k, (a = []));
    a.push(p);
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const root = new THREE.Group();
  const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const snow = new THREE.Color(0xf4f8fc);
  let tris = 0;
  for (const list of tiles.values()) {
    let nv = 0, ni = 0;
    for (const p of list) {
      const g = geoOf(p.k, p.v);
      nv += g.pos.length / 3;
      ni += g.idx.length;
    }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let ov = 0, oi = 0;
    for (const p of list) {
      const g = geoOf(p.k, p.v);
      let y = p.y ?? groundY(p.x, p.z);
      const foot = FOOT[p.k];
      if (foot && p.y === undefined) {
        // sul pendio: appoggia al punto più basso del piede (le fondamenta scendono sotto terra)
        const f = foot * p.s;
        for (const [dx, dz] of [[-f, -f], [f, -f], [-f, f], [f, f]]) y = Math.min(y, groundY(p.x + dx, p.z + dz));
      }
      m.compose(v.set(p.x, y - 0.05, p.z), q.setFromAxisAngle(UP, p.yaw), sc.setScalar(p.s));
      nm.getNormalMatrix(m);
      const tint = 0.88 + hash(Math.round(p.x * 7), Math.round(p.z * 7)) * 0.24;
      const n = g.pos.length / 3;
      for (let i = 0; i < n; i++) {
        v.fromArray(g.pos, i * 3).applyMatrix4(m).toArray(pos, (ov + i) * 3);
        v.fromArray(g.nor, i * 3).applyMatrix3(nm).normalize().toArray(nor, (ov + i) * 3);
        let r = g.col[i * 3] * tint, gg = g.col[i * 3 + 1] * tint, b = g.col[i * 3 + 2] * tint;
        if (T.snow && v.y > 0.55 && p.k !== 'floe') {
          // neve sui tetti, sulle chiome e sulle cime
          const k = Math.min(1, (v.y - 0.55) / 0.35) * 0.85;
          r += (snow.r - r) * k;
          gg += (snow.g - gg) * k;
          b += (snow.b - b) * k;
        }
        col[(ov + i) * 3] = r;
        col[(ov + i) * 3 + 1] = gg;
        col[(ov + i) * 3 + 2] = b;
      }
      for (let i = 0; i < g.idx.length; i++) idx[oi + i] = g.idx[i] + ov;
      ov += n;
      oi += g.idx.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    tris += ni / 3;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  root.userData = { tris, props: props.length, tiles: tiles.size };
  return root;
}

// ---------- alberi del tema (nature.ts) ----------
/** Varianti di albero del tema: pesi per specie (worlds.ts) più palme e cactus del deserto. */
export function themeTrees(list: TreeVariant[]): TreeVariant[] {
  const T = activeTheme();
  const out = list.map((t) => ({ ...t, weight: t.weight * (T.trees[t.species] ?? 1) })).filter((t) => t.weight > 0);
  if (T.trees.palm) out.push({ name: 'palma', species: 'palm', weight: T.trees.palm, geo: palm() });
  if (T.trees.cactus) out.push({ name: 'cactus', species: 'cactus', weight: T.trees.cactus, geo: cactus(0) }, { name: 'fico d’india', species: 'cactus', weight: T.trees.cactus * 0.5, geo: cactus(1) });
  return out.length ? out : list;
}

// ---------- cielo del tema ----------
/** Colori del cielo, della nebbia e della luce emisferica del tema (main.ts li crea, qui si cambiano). */
export function applySky(top: THREE.Color, hor: THREE.Color, fog: THREE.Fog | null, hemi: THREE.HemisphereLight) {
  const T = activeTheme();
  top.set(T.sky[0]);
  hor.set(T.sky[1]);
  fog?.color.copy(hor);
  hemi.color.set(T.hemi[0]);
  hemi.groundColor.set(T.hemi[1]);
}
