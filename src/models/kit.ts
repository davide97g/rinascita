// Kit condiviso per i modelli fatti in codice.
// Due modi di costruire:
//  1) oggetti unici (Bidino, attrezzi, robot): Group di Mesh con mat() — materiali standard condivisi per colore.
//  2) rifiuti instanziati (migliaia): bake([...part()]) fonde tutto in UNA BufferGeometry con colori per vertice
//     e uv nell'atlante delle etichette (brands.ts). Un solo materiale per tutti i rifiuti: trashMaterial.
// Unità: metri. Origine dei modelli: centro della base, appoggiata a y=0, fronte verso +Z.
// Colori: esadecimali sRGB come in un editor; il ColorManagement di three li converte (output sRGB + ACES).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export { THREE };
export const PI = Math.PI;

// ---------- materiali (oggetti unici) ----------
type MatOpts = { rough?: number; metal?: number; emissive?: number; emissiveIntensity?: number; transparent?: boolean; opacity?: number; map?: THREE.Texture | null; flat?: boolean; side?: THREE.Side };
const matCache = new Map<string, THREE.MeshStandardMaterial>();
/** Materiale standard condiviso. rough 0.55 / metal 0 di default: plastica morbida da giocattolo. */
export function mat(color: number, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = JSON.stringify([color, o.rough, o.metal, o.emissive, o.emissiveIntensity, o.transparent, o.opacity, o.map?.uuid, o.flat, o.side]);
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: o.rough ?? 0.55,
      metalness: o.metal ?? 0,
      emissive: o.emissive ?? 0,
      emissiveIntensity: o.emissiveIntensity ?? 1,
      transparent: o.transparent ?? false,
      opacity: o.opacity ?? 1,
      map: o.map ?? null,
      flatShading: o.flat ?? false,
      side: o.side ?? THREE.FrontSide,
    });
    matCache.set(key, m);
  }
  return m;
}
/** Metallo verniciato / cromato. */
export const metal = (color: number, rough = 0.3) => mat(color, { metal: 0.85, rough });
/** Luce che brilla (fari, led, occhio di Bidino): emissive pieno, regge il bloom. */
export const glow = (color: number, intensity = 2) => mat(color, { emissive: color, emissiveIntensity: intensity });
/** Vetro / plastica trasparente. */
export const glass = (color = 0xbfe6ff, opacity = 0.45) => mat(color, { transparent: true, opacity, rough: 0.1 });

/** Mesh con ombre. Posizione/rotazione/scala opzionali. */
export function mesh(geo: THREE.BufferGeometry, m: THREE.Material, t: Xf = {}, cast = true): THREE.Mesh {
  const o = new THREE.Mesh(geo, m);
  o.castShadow = cast;
  o.receiveShadow = true;
  xf(o, t);
  return o;
}
export type Xf = { p?: [number, number, number]; r?: [number, number, number]; s?: number | [number, number, number] };
export function xf<T extends THREE.Object3D>(o: T, t: Xf): T {
  if (t.p) o.position.set(...t.p);
  if (t.r) o.rotation.set(...t.r);
  if (t.s !== undefined) typeof t.s === 'number' ? o.scale.setScalar(t.s) : o.scale.set(...t.s);
  return o;
}
export function group(children: THREE.Object3D[] = [], t: Xf = {}): THREE.Group {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return xf(g, t);
}

// ---------- geometrie ----------
const geoCache = new Map<string, THREE.BufferGeometry>();
const cached = <G extends THREE.BufferGeometry>(key: string, f: () => G): G => {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = f()));
  return g as G;
};
/** Scatola con spigoli arrotondati (r in metri). */
export const rbox = (w: number, h: number, d: number, r = Math.min(w, h, d) * 0.15, seg = 3) =>
  cached(`rb${w},${h},${d},${r},${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) / 2 - 1e-4)));
export const box = (w: number, h: number, d: number) => cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt: number, rb: number, h: number, seg = 16, open = false) =>
  cached(`c${rt},${rb},${h},${seg},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
export const sphere = (r: number, ws = 16, hs = 12) => cached(`s${r},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
export const torus = (r: number, tube: number, rs = 10, ts = 24, arc = PI * 2) =>
  cached(`t${r},${tube},${rs},${ts},${arc}`, () => new THREE.TorusGeometry(r, tube, rs, ts, arc));
export const cone = (r: number, h: number, seg = 16) => cached(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
export const capsule = (r: number, len: number, seg = 8) => cached(`p${r},${len},${seg}`, () => new THREE.CapsuleGeometry(r, len, seg, 16));
/** Tubo lungo una curva (tubi flessibili degli aspirapolvere). */
export const tube = (pts: [number, number, number][], r: number, seg = 32, rs = 10) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rs, false);
/** Solido di rotazione da un profilo [raggio, y] (bottiglie, barattoli, ugelli). */
export const lathe = (profile: [number, number][], seg = 20) =>
  cached(`l${JSON.stringify(profile)},${seg}`, () => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg));
/** Estrusione di una forma 2D (insegne, lettere, profili). */
export function extrude(shape: THREE.Shape, depth: number, bevel = 0.01) {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 });
}

// ---------- rifiuti instanziati: parti fuse in una geometria ----------
/** Rettangolo uv nell'atlante [u0, v0, u1, v1]. WHITE_UV è un pixel bianco: la parte prende solo il colore. */
export type UvRect = [number, number, number, number];
export const WHITE_UV: UvRect = [0.0005, 0.0005, 0.0035, 0.0035];

/**
 * Una parte di un rifiuto: geometria (verrà clonata), colore, trasformazione e, se ha un'etichetta,
 * il rettangolo uv dell'atlante su cui rimappare le uv originali (0..1) della geometria.
 * Senza uv le uv vanno tutte sul pixel bianco.
 */
export function part(geo: THREE.BufferGeometry, color: number, t: Xf = {}, uv: UvRect = WHITE_UV): THREE.BufferGeometry {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  const o = xf(new THREE.Object3D(), t);
  o.updateMatrix();
  g.applyMatrix4(o.matrix);
  if (o.matrix.determinant() < 0) flipWinding(g);
  const n = g.attributes.position.count;
  const c = new THREE.Color(color); // convertito in lineare dal ColorManagement
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const src = g.attributes.uv as THREE.BufferAttribute | undefined;
  const uvs = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const u = src ? src.getX(i) : 0.5, v = src ? src.getY(i) : 0.5;
    uvs[i * 2] = uv[0] + (uv[2] - uv[0]) * u;
    uvs[i * 2 + 1] = uv[1] + (uv[3] - uv[1]) * v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
/** Rigira i triangoli di una geometria non indicizzata (dopo una scala negativa, se no si vede l'interno). */
export function flipWinding(g: THREE.BufferGeometry) {
  if (g.index) {
    const ix = g.index;
    for (let i = 0; i + 2 < ix.count; i += 3) {
      const t = ix.getX(i + 1);
      ix.setX(i + 1, ix.getX(i + 2));
      ix.setX(i + 2, t);
    }
    return;
  }
  const n = g.attributes.position.count;
  for (let i = 0; i + 2 < n; i += 3)
    for (const k of Object.keys(g.attributes)) {
      const a = g.attributes[k] as THREE.BufferAttribute;
      for (let c = 0; c < a.itemSize; c++) {
        const t = a.getComponent(i + 1, c);
        a.setComponent(i + 1, c, a.getComponent(i + 2, c));
        a.setComponent(i + 2, c, t);
      }
    }
}
/** Fonde le parti in una sola geometria pronta per InstancedMesh. */
export function bake(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
