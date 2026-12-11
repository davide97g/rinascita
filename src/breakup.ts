// Smontare: un ingombrante che si stacca da terra non vola intero, si spacca nei suoi pezzi. I pezzi sono la sua
// geometria vera tagliata a blocchi (i triangoli vanno al blocco del loro baricentro), quindi volano via proprio le
// portiere, le ruote, i pannelli di quel modello. Qui solo il taglio (in cache per tipo) e le scintille; il volo dei
// pezzi sta in main.ts accanto a quello dei rifiuti interi.
import * as THREE from 'three';

export type Piece = { geo: THREE.BufferGeometry; offset: THREE.Vector3; r: number };
const cache = new Map<string, Piece[]>();

/** Quanti pezzi per livello di forza del rifiuto (gomme e sedie 3 … container 9). */
export const piecesFor = (tier: number, big: boolean) => (big ? 12 : tier >= 6 ? 9 : tier >= 5 ? 7 : tier >= 4 ? 5 : tier >= 3 ? 3 : 0);

/** Taglia `src` in circa `n` blocchi lungo gli assi più lunghi. Ogni pezzo è centrato sul suo baricentro. */
export function splitGeometry(key: string, src: THREE.BufferGeometry, n: number): Piece[] {
  const k = `${key}:${n}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const g = src.index ? src.toNonIndexed() : src.clone();
  g.computeBoundingBox();
  const bb = g.boundingBox!, size = bb.getSize(new THREE.Vector3());
  // griglia proporzionata alla forma: un'auto si taglia soprattutto in lunghezza, un frigo in altezza
  const dims = [1, 1, 1];
  const ext = [size.x, size.y, size.z];
  while (dims[0] * dims[1] * dims[2] < n) {
    let best = 0;
    for (let a = 1; a < 3; a++) if (ext[a] / dims[a] > ext[best] / dims[best]) best = a;
    dims[best]++;
  }
  const pos = g.getAttribute('position');
  const names = Object.keys(g.attributes);
  const cells = new Map<number, number[]>(); // cella -> indici dei triangoli
  const c = new THREE.Vector3();
  const tri = pos.count / 3;
  for (let t = 0; t < tri; t++) {
    c.set(0, 0, 0);
    for (let v = 0; v < 3; v++) c.x += pos.getX(t * 3 + v), c.y += pos.getY(t * 3 + v), c.z += pos.getZ(t * 3 + v);
    c.multiplyScalar(1 / 3);
    const ix = Math.min(dims[0] - 1, Math.floor(((c.x - bb.min.x) / (size.x || 1)) * dims[0]));
    const iy = Math.min(dims[1] - 1, Math.floor(((c.y - bb.min.y) / (size.y || 1)) * dims[1]));
    const iz = Math.min(dims[2] - 1, Math.floor(((c.z - bb.min.z) / (size.z || 1)) * dims[2]));
    const cell = ix + dims[0] * (iy + dims[1] * iz);
    let l = cells.get(cell);
    if (!l) cells.set(cell, (l = []));
    l.push(t);
  }
  const out: Piece[] = [];
  for (const list of cells.values()) {
    if (list.length < 2 && cells.size > 2) continue; // briciole di un triangolo: non valgono un pezzo
    const geo = new THREE.BufferGeometry();
    for (const name of names) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      const arr = new (a.array.constructor as Float32ArrayConstructor)(list.length * 3 * a.itemSize);
      for (let i = 0; i < list.length; i++)
        for (let v = 0; v < 3; v++) for (let j = 0; j < a.itemSize; j++) arr[(i * 3 + v) * a.itemSize + j] = a.array[(list[i] * 3 + v) * a.itemSize + j];
      geo.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
    }
    geo.computeBoundingBox();
    const offset = geo.boundingBox!.getCenter(new THREE.Vector3());
    geo.translate(-offset.x, -offset.y, -offset.z);
    geo.computeBoundingSphere();
    out.push({ geo, offset, r: geo.boundingSphere!.radius });
  }
  g.dispose();
  cache.set(k, out);
  return out;
}

/** Scintille (metallo, elettronica) e schegge chiare (vetro): punti additivi con gravità, vita breve. */
export function createSparks(scene: THREE.Scene) {
  const N = 400;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), age = new Float32Array(N).fill(9);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute float size; attribute vec3 color; uniform float uPx; varying vec3 vC;
      void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_PointSize = size * uPx * 60. / max(-mv.z, .5); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 q = gl_PointCoord - .5; float r = dot(q, q); if (r > .25) discard; gl_FragColor = vec4(vC * smoothstep(.25, 0., r), 1.); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  scene.add(pts);
  let next = 0;
  const HOT = new THREE.Color(1.6, 0.75, 0.25), GLASS = new THREE.Color(0.8, 1.1, 1.3);
  return {
    burst(at: THREE.Vector3, n: number, kind: 'metal' | 'glass', power = 1) {
      const c = kind === 'metal' ? HOT : GLASS;
      for (let i = 0; i < n; i++) {
        const j = next++ % N;
        pos[j * 3] = at.x; pos[j * 3 + 1] = at.y; pos[j * 3 + 2] = at.z;
        const a = Math.random() * Math.PI * 2, up = 0.3 + Math.random();
        const sp = (2.5 + Math.random() * 5) * power;
        vel[j * 3] = Math.cos(a) * sp; vel[j * 3 + 1] = up * sp; vel[j * 3 + 2] = Math.sin(a) * sp;
        life[j] = 0.25 + Math.random() * 0.5;
        age[j] = 0;
        col[j * 3] = c.r; col[j * 3 + 1] = c.g; col[j * 3 + 2] = c.b;
        size[j] = kind === 'metal' ? 0.05 + Math.random() * 0.05 : 0.07 + Math.random() * 0.06;
      }
    },
    update(dt: number, ground: (x: number, z: number) => number, dpr: number) {
      mat.uniforms.uPx.value = dpr;
      let any = false;
      for (let j = 0; j < N; j++) {
        if (age[j] >= life[j]) {
          if (size[j]) size[j] = 0;
          continue;
        }
        any = true;
        age[j] += dt;
        vel[j * 3 + 1] -= 14 * dt;
        pos[j * 3] += vel[j * 3] * dt; pos[j * 3 + 1] += vel[j * 3 + 1] * dt; pos[j * 3 + 2] += vel[j * 3 + 2] * dt;
        const gy = ground(pos[j * 3], pos[j * 3 + 2]) + 0.02;
        if (pos[j * 3 + 1] < gy) {
          pos[j * 3 + 1] = gy;
          vel[j * 3 + 1] *= -0.3;
          vel[j * 3] *= 0.5;
          vel[j * 3 + 2] *= 0.5;
        }
        const fade = 1 - age[j] / life[j];
        col[j * 3] *= 0.985; col[j * 3 + 1] *= 0.97; col[j * 3 + 2] *= 0.96;
        if (fade < 0.2) size[j] *= 0.9;
      }
      pts.visible = any;
      if (any) {
        g.attributes.position.needsUpdate = true;
        g.attributes.color.needsUpdate = true;
        g.attributes.size.needsUpdate = true;
      }
    },
  };
}
