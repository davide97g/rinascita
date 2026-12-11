// Il rifugio di Bidino al centro del mondo e il recinto della prima zona chiusa.
import * as THREE from 'three';
import { ZONES } from './data';
import { zoneDist } from './field';
import { groundY } from './terrain';
import { PI, box, cyl, glow, group, mat, mesh, metal, rbox, sphere } from './models/kit';

function signTexture(lines: string[], bg: string, fg: string, w = 512, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = fg;
  g.lineWidth = 14;
  g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => {
    const size = i === 0 ? h * 0.3 : h * 0.13;
    g.font = `900 ${size}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
    g.fillText(l, w / 2, h * (lines.length === 1 ? 0.5 : i === 0 ? 0.36 : 0.62 + (i - 1) * 0.16), w - 40);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Il rifugio: casetta-container gialla con pannello solare, bidoni del riciclo, insegna TRASH-ME. */
export function buildHome() {
  const g = group();
  const walls = mat(0xf4c542), trim = mat(0x2b3140), white = mat(0xfaf5e8);
  g.add(mesh(rbox(5.2, 2.8, 3.6, 0.25), walls, { p: [0, 1.4, -2] }));
  for (let i = -2; i <= 2; i++) g.add(mesh(box(0.08, 2.6, 3.64), mat(0xe0b032), { p: [i * 1.0, 1.4, -2] }));
  g.add(mesh(rbox(5.6, 0.25, 4.0, 0.08), trim, { p: [0, 2.9, -2] }));
  // porta tonda e oblò
  g.add(mesh(rbox(1.1, 1.9, 0.12, 0.1), mat(0x48c25a), { p: [-1.2, 1.0, -0.15] }));
  g.add(mesh(sphere(0.06), metal(0xdddddd), { p: [-0.8, 1.0, -0.06] }));
  g.add(mesh(cyl(0.45, 0.45, 0.1, 20), trim, { p: [1.0, 1.6, -0.17], r: [PI / 2, 0, 0] }));
  g.add(mesh(cyl(0.36, 0.36, 0.12, 20), glow(0xffd77a, 0.9), { p: [1.0, 1.6, -0.15], r: [PI / 2, 0, 0] }));
  // pannello solare
  const panel = group([mesh(box(3.2, 0.08, 1.8), mat(0x2a4a8a, { rough: 0.25, metal: 0.4 })), mesh(box(3.3, 0.06, 1.9), metal(0xcfd6e0), { p: [0, -0.05, 0] })], { p: [0, 3.5, -2.3], r: [-0.35, 0, 0] });
  g.add(panel);
  g.add(mesh(cyl(0.05, 0.05, 0.7), metal(0x9aa0aa), { p: [-1.2, 3.1, -2.3] }), mesh(cyl(0.05, 0.05, 0.7), metal(0x9aa0aa), { p: [1.2, 3.1, -2.3] }));
  // insegna
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.1), new THREE.MeshStandardMaterial({ map: signTexture(['TRASH-ME'], '#ffcc33', '#1f2430', 512, 160), roughness: 0.6 }));
  sign.position.set(0.6, 2.35, -0.17);
  sign.scale.setScalar(0.62);
  g.add(sign);
  // bidoni del riciclo
  [0x3aa0ff, 0xffcc33, 0x48c25a, 0x8a6a4a].forEach((c, i) => {
    const b = group([mesh(rbox(0.7, 1.0, 0.7, 0.08), mat(c), { p: [0, 0.5, 0] }), mesh(rbox(0.76, 0.12, 0.76, 0.05), mat(0x2b3140), { p: [0, 1.04, 0] })], { p: [3.4 + (i % 2) * 0.85, 0, -3 + Math.floor(i / 2) * 0.9] });
    g.add(b);
  });
  // tappeto d'ingresso e lampione
  g.add(mesh(rbox(1.6, 0.05, 1.0, 0.02), white, { p: [-1.2, 0.03, 0.6] }));
  const lamp = group([mesh(cyl(0.06, 0.08, 3.2, 8), trim, { p: [0, 1.6, 0] }), mesh(sphere(0.22, 12, 8), glow(0xffe0a0, 1.6), { p: [0, 3.3, 0] })], { p: [-3.4, 0, 0.4] });
  g.add(lamp);
  return g;
}

/** Recinto da cantiere sul bordo della zona `r`: paletti bianco-rossi, nastro, cartelli ogni tanto. */
export function buildFence(r: number, nextName: string, curName: string, unlock: number) {
  const g = new THREE.Group();
  const pts: [number, number][] = [];
  const circ = 2 * PI * r, n = Math.floor(circ / 3.2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2;
    // raggio vero per cui la distanza "zonale" vale r
    let d = r;
    for (let k = 0; k < 4; k++) d = d * (r / zoneDist(Math.cos(a) * d, Math.sin(a) * d));
    pts.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  const postG = new THREE.CylinderGeometry(0.07, 0.08, 1.3, 6);
  postG.translate(0, 0.65, 0);
  const posts = new THREE.InstancedMesh(postG, mat(0xf2f2f2), pts.length);
  const bands = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.085, 0.22, 6), mat(0xe8402f), pts.length * 2);
  const tapeG = new THREE.BoxGeometry(1, 0.12, 0.02);
  const tape = new THREE.InstancedMesh(tapeG, mat(0xff5a3a, { side: THREE.DoubleSide }), pts.length * 2);
  const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  pts.forEach(([x, z], i) => {
    const y = groundY(x, z);
    posts.setMatrixAt(i, m.compose(v.set(x, y, z), qq.identity(), sc.set(1, 1, 1)));
    bands.setMatrixAt(i * 2, m.compose(v.set(x, y + 0.45, z), qq, sc));
    bands.setMatrixAt(i * 2 + 1, m.compose(v.set(x, y + 1.0, z), qq, sc));
    const [x2, z2] = pts[(i + 1) % pts.length];
    const y2 = groundY(x2, z2);
    const len = Math.hypot(x2 - x, z2 - z), ang = Math.atan2(z2 - z, x2 - x);
    qq.setFromAxisAngle(up, -ang);
    for (let k = 0; k < 2; k++) {
      const h = k ? 1.05 : 0.6;
      tape.setMatrixAt(i * 2 + k, m.compose(v.set((x + x2) / 2, (y + y2) / 2 + h - Math.abs(Math.sin(i)) * 0.05, (z + z2) / 2), qq, sc.set(len, 1, 1)));
    }
    qq.identity();
  });
  for (const im of [posts, bands, tape]) {
    im.castShadow = true;
    im.receiveShadow = true;
    g.add(im);
  }
  // cartelli
  const tex = signTexture(['ZONA CHIUSA', nextName.toUpperCase(), `pulisci ${Math.round(unlock * 100)}% di ${curName.toLowerCase()}`], '#ffcc33', '#1f2430');
  const signMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide });
  const signs = Math.max(6, Math.floor(circ / 60));
  for (let i = 0; i < signs; i++) {
    const [x, z] = pts[Math.floor((i / signs) * pts.length)];
    const y = groundY(x, z);
    const s = group([mesh(cyl(0.06, 0.06, 2.2, 6), metal(0x8a9098), { p: [0, 1.1, 0] }), new THREE.Mesh(new THREE.PlaneGeometry(2, 1), signMat)], { p: [x, y, z] });
    s.children[1].position.y = 2.0;
    s.rotation.y = Math.atan2(-x, -z);
    g.add(s);
  }
  g.userData.zone = ZONES.findIndex((z) => z.name === nextName);
  return g;
}

/** Isola ecologica: piazzola con i cassoni colorati, tettoia, insegna SCARICO, anello a terra e faro visibile da lontano. */
const beamMat = new THREE.MeshBasicMaterial({ color: 0x7dff8a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
const ringMat = new THREE.MeshBasicMaterial({ color: 0x7dff8a, transparent: true, opacity: 0.55, depthWrite: false });
let stationSign: THREE.Texture | null = null;
export function buildStation(home: boolean) {
  const g = group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.3, 5, 48), ringMat);
  ring.rotation.x = -PI / 2;
  ring.position.y = 0.08;
  g.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 80, 16, 1, true), beamMat);
  beam.position.y = 40;
  g.add(beam);
  if (!home) {
    g.add(mesh(rbox(8, 0.25, 6, 0.1), mat(0x9aa3ad), { p: [0, 0.12, -1] }));
    const cols = [0x3aa0ff, 0xffcc33, 0x48c25a, 0x8a6a4a];
    cols.forEach((c, i) => {
      const x = -2.7 + i * 1.8;
      g.add(mesh(rbox(1.6, 1.5, 2.2, 0.12), mat(c), { p: [x, 1.0, -2.6] }));
      g.add(mesh(rbox(1.66, 0.14, 2.26, 0.05), mat(0x2b3140), { p: [x, 1.8, -2.6], r: [-0.25, 0, 0] }));
      g.add(mesh(box(1.0, 0.5, 0.05), mat(0xfaf5e8), { p: [x, 1.05, -1.48] }));
    });
    for (const x of [-3.8, 3.8]) g.add(mesh(cyl(0.08, 0.08, 3.4, 8), metal(0x8a9098), { p: [x, 1.8, -3.9] }), mesh(cyl(0.08, 0.08, 3.4, 8), metal(0x8a9098), { p: [x, 1.8, -1.2] }));
    g.add(mesh(rbox(8.4, 0.18, 3.4, 0.06), mat(0x48c25a), { p: [0, 3.55, -2.55] }));
    if (!stationSign) stationSign = signTexture(['SCARICO', 'isola ecologica'], '#48c25a', '#ffffff', 512, 200);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.25), new THREE.MeshStandardMaterial({ map: stationSign, roughness: 0.6 }));
    sign.position.set(0, 4.35, -1.0);
    g.add(sign);
    g.add(mesh(box(3.4, 1.4, 0.1), mat(0x2b3140), { p: [0, 4.35, -1.07] }));
  }
  return { group: g, beam, ring };
}
