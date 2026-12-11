// Gli edifici veri di un luogo (PlaceData.bld): muri estrusi all'altezza di OpenStreetMap e tetti piatti
// triangolati, colori da intonaco italiano. Una mesh per riquadro da 256 m (culling), tutta in vertex color.
import * as THREE from 'three';
import { hash } from '../field';
import { insideBld, type Bld } from './bld';

const WALLS = [0xe9d6ad, 0xdcab72, 0xcd7d55, 0xf0e4c9, 0xe8bd90, 0xf2d99f, 0xd9c6b2, 0xbf6a45, 0xe6cfc2, 0xcfd6c4];
const ROOF = new THREE.Color(0xa4512f), FLAT = new THREE.Color(0x8d8780);

export function createBuildings(list: Bld[], groundY: (x: number, z: number) => number) {
  const root = new THREE.Group();
  root.name = 'edifici';
  const TILE = 256;
  const tiles = new Map<number, Bld[]>();
  for (const b of list) {
    const k = Math.floor(b.cx / TILE + 8) * 100 + Math.floor(b.cz / TILE + 8);
    let a = tiles.get(k);
    if (!a) tiles.set(k, (a = []));
    a.push(b);
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  // finestre e persiane disegnate nello shader sui muri: wuv = (metri lungo il muro, metri da terra), w.z = seme
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 wuv;\nvarying vec3 vWuv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWuv = wuv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWuv;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vWuv.y > 0.0) {
          float fu = fract(vWuv.x / 3.3), fv = fract((vWuv.y - 0.4) / 3.1);
          float win = step(0.3, fu) * step(fu, 0.7) * step(0.28, fv) * step(fv, 0.82) * step(2.6, vWuv.y) * step(vWuv.y, vWuv.z - 1.2);
          float door = step(0.38, fu) * step(fu, 0.62) * step(vWuv.y, 2.4) * step(0.72, fract(vWuv.x / 13.1));
          vec3 shut = mix(vec3(0.16, 0.3, 0.16), vec3(0.42, 0.24, 0.12), step(0.5, fract(vWuv.z * 7.13)));
          float side = step(0.3, fu) * step(fu, 0.36) + step(0.64, fu) * step(fu, 0.7);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.08, 0.09, 0.11), shut, side), win);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.13, 0.08), door);
          diffuseColor.rgb *= 1.0 - 0.18 * step(vWuv.y, 0.9); // zoccolo
        }`,
      );
  };
  const wall = new THREE.Color(), shade = new THREE.Color();
  let tris = 0;
  for (const group of tiles.values()) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], wuv: number[] = [];
    const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, u = 0, v = -1, top = 0) => {
      pos.push(x, y, z);
      nor.push(nx, ny, nz);
      col.push(c.r, c.g, c.b);
      wuv.push(u, v, top);
    };
    for (const b of group) {
      // piede: il punto più basso sotto il perimetro, il tetto all'altezza vera sopra la media
      let lo = Infinity, sum = 0, n = 0;
      const r0 = b.rings[0];
      for (let i = 0; i < r0.length; i += 2) {
        const y = groundY(r0[i], r0[i + 1]);
        lo = Math.min(lo, y);
        sum += y;
        n++;
      }
      const y0 = lo - 0.4, y1 = sum / n + b.h;
      const seed = hash(Math.round(b.cx * 3), Math.round(b.cz * 3));
      wall.setHex(WALLS[Math.floor(seed * WALLS.length)]).convertSRGBToLinear();
      let run = 0;
      for (const r of b.rings) {
        const m = r.length / 2;
        for (let i = 0; i < m; i++) {
          const j = (i + 1) % m;
          const ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1];
          const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
          if (len < 0.05) continue;
          let nx = dz / len, nz = -dx / len;
          if (insideBld(b, (ax + bx) / 2 + nx * 0.08, (az + bz) / 2 + nz * 0.08)) (nx = -nx), (nz = -nz);
          // un filo di luce diversa per lato, come l'intonaco al sole
          shade.copy(wall).multiplyScalar(0.92 + 0.12 * hash(i, Math.round(seed * 1e6)));
          const top = y1, bot = y0;
          // due triangoli, girati verso fuori
          // (B-A)×(C-A) punta verso (-dz, dx): se la normale va di là l'ordine è A,B,C, altrimenti al contrario
          const same = nx * -dz + nz * dx > 0;
          const A: [number, number, number] = [ax, bot, az], B: [number, number, number] = [bx, bot, bz], Cc: [number, number, number] = [bx, top, bz], D: [number, number, number] = [ax, top, az];
          const quad = same ? [A, B, Cc, A, Cc, D] : [A, Cc, B, A, D, Cc];
          // u lungo il muro (continuo sul perimetro), v da terra: le finestre si allineano ai piani veri
          const gy = groundY((ax + bx) / 2, (az + bz) / 2);
          for (const v of quad) push(v[0], v[1], v[2], nx, 0, nz, shade, run + (v === B || v === Cc ? len : 0), v[1] - gy, top - gy);
          run += len;
        }
      }
      // tetto
      const contour = [], holes: THREE.Vector2[][] = [];
      for (let i = 0; i < r0.length; i += 2) contour.push(new THREE.Vector2(r0[i], r0[i + 1]));
      for (let k = 1; k < b.rings.length; k++) {
        const h: THREE.Vector2[] = [];
        for (let i = 0; i < b.rings[k].length; i += 2) h.push(new THREE.Vector2(b.rings[k][i], b.rings[k][i + 1]));
        holes.push(h);
      }
      const all = contour.concat(...holes);
      let faces: number[][];
      try {
        faces = THREE.ShapeUtils.triangulateShape(contour, holes);
      } catch {
        continue;
      }
      const roof = b.h > 22 ? FLAT : ROOF;
      shade.copy(roof).multiplyScalar(0.78 + hash(Math.round(b.cz * 5), Math.round(b.cx * 5)) * 0.4); // coppi vecchi e nuovi
      for (const f of faces) {
        const a = all[f[0]], c = all[f[1]], d = all[f[2]];
        // verso l'alto: in x/z con z verso sud l'ordine giusto è quello che dà normale +y
        const cross = (c.x - a.x) * (d.y - a.y) - (c.y - a.y) * (d.x - a.x);
        const tri = cross < 0 ? [a, c, d] : [a, d, c];
        for (const v of tri) push(v.x, y1, v.y, 0, 1, 0, shade);
      }
    }
    if (!pos.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('wuv', new THREE.Float32BufferAttribute(wuv, 3));
    geo.computeBoundingSphere();
    tris += pos.length / 9;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  root.userData = { tris, buildings: list.length };
  return root;
}
