// Pressa e torre: quello che scarichi resta nel mondo.
// - Ogni isola ecologica ha la sua pila di balle compattate (rifiuti pressati e legati con due reggette d'acciaio):
//   cresce coi kg scaricati lì (s.pressed[i]); durante lo scarico le balle volano davvero in cima alla pila.
// - Al rifugio la Torre: balle grosse tre per tre, alta quanto il mondo è pulito (~83 m al 100%), con un faro
//   ambra in cima che buca la polvere e si vede da tutta la mappa. Le torri all'orizzonte (src/atmosphere.ts) le
//   hanno lasciate gli umani; questa la costruisce Bidino.
import * as THREE from 'three';
import { hash } from './field';

// ---------- balle: texture di rifiuti pressati ----------
function baleTexture(seed: number) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const base = ['#9a8f7f', '#8a969b', '#a08a6c', '#8c8874'][seed % 4];
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  // schegge di lattine, cartone, plastica: macchie storte schiacciate in orizzontale
  const cols = ['#c0392b', '#2e6fb5', '#d9d2c0', '#a87c4f', '#3f8a4a', '#e0b23a', '#8e9aa4', '#2b2b2b', '#b8b0a2'];
  for (let i = 0; i < 170; i++) {
    const r = (k: number) => hash(seed * 1000 + i, k);
    g.fillStyle = cols[Math.floor(r(1) * cols.length)];
    g.globalAlpha = 0.7 + r(2) * 0.3;
    g.save();
    g.translate(r(3) * S, r(4) * S);
    g.rotate((r(5) - 0.5) * 0.7);
    g.fillRect(-r(6) * 9 - 2, -r(7) * 3 - 1, r(6) * 18 + 4, r(7) * 6 + 2);
    g.restore();
  }
  g.globalAlpha = 1;
  // pieghe scure
  g.strokeStyle = '#0004';
  g.lineWidth = 1;
  for (let i = 0; i < 26; i++) {
    const y = hash(seed, 200 + i) * S;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(S * 0.3, y + (hash(seed, 300 + i) - 0.5) * 10, S * 0.6, y - 5, S, y + (hash(seed, 400 + i) - 0.5) * 8);
    g.stroke();
  }
  // due reggette d'acciaio
  for (const x of [S * 0.27, S * 0.73]) {
    g.fillStyle = '#2a2724';
    g.fillRect(x - 5, 0, 10, S);
    g.fillStyle = '#9aa0a6';
    g.fillRect(x - 3.5, 0, 7, S);
    g.fillStyle = '#d6dadd';
    g.fillRect(x - 3.5, 0, 1.5, S);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const VARIANTS = 4;
let mats: THREE.MeshStandardMaterial[] | null = null;
export function baleMaterials() {
  return baleMats();
}
function baleMats() {
  if (!mats) mats = Array.from({ length: VARIANTS }, (_, i) => new THREE.MeshStandardMaterial({ map: baleTexture(i + 1), roughness: 0.92, metalness: 0.05 }));
  return mats;
}
const baleGeo = new THREE.BoxGeometry(1, 1, 1);

// ---------- pile alle isole ----------
/** Balle in una pila: una ogni tanto all'inizio, poi sempre più rade (radice), al massimo 3×3×4. */
export const balesFor = (kg: number) => (kg <= 0 ? 0 : Math.min(36, Math.floor(Math.sqrt(kg / 4)) + 1));
const PER = 36, BW = 1.15, BH = 0.85;

type Spot = { x: number; z: number; yaw: number; y0: number };
export function createStacks(spots: Spot[]) {
  const ms = baleMats();
  const root = new THREE.Group();
  const meshes = ms.map((m) => {
    const im = new THREE.InstancedMesh(baleGeo, m, Math.ceil((spots.length * PER) / VARIANTS) + PER);
    im.castShadow = im.receiveShadow = true;
    im.count = 0;
    im.frustumCulled = false;
    root.add(im);
    return im;
  });
  const counts = new Array(spots.length).fill(0);
  const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(BW, BH, BW);
  /** Posto della balla n della pila i (a fianco dell'isola, a destra guardando l'insegna). */
  function slot(i: number, n: number, out: THREE.Vector3) {
    const sp = spots[i];
    const layer = Math.floor(n / 9), k = n % 9;
    const lx = 6.2 + (k % 3) * (BW + 0.08) + (hash(i * 97 + n, 1) - 0.5) * 0.12;
    const lz = -1.2 - Math.floor(k / 3) * (BW + 0.08) + (hash(i * 97 + n, 2) - 0.5) * 0.12;
    const c = Math.cos(sp.yaw), s = Math.sin(sp.yaw);
    out.set(sp.x + lx * c + lz * s, sp.y0 + BH / 2 + layer * (BH + 0.03), sp.z - lx * s + lz * c);
    return out;
  }
  function rebuild() {
    const n = [0, 0, 0, 0];
    for (let i = 0; i < spots.length; i++)
      for (let b = 0; b < counts[i]; b++) {
        const v = (i + b * 3) % VARIANTS;
        slot(i, b, p);
        q.setFromEuler(e.set((hash(i * 31 + b, 3) - 0.5) * 0.05, spots[i].yaw + (hash(i * 31 + b, 4) - 0.5) * 0.18, (hash(i * 31 + b, 5) - 0.5) * 0.05));
        meshes[v].setMatrixAt(n[v]++, mx.compose(p, q, sc));
      }
    meshes.forEach((im, v) => {
      im.count = n[v];
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    });
  }
  return {
    root,
    /** Aggiorna la pila i coi kg scaricati lì; true se è comparsa una balla nuova. */
    set(i: number, kg: number) {
      const c = balesFor(kg);
      if (c === counts[i]) return false;
      const grew = c > counts[i];
      counts[i] = c;
      rebuild();
      return grew;
    },
    setAll(kgs: number[]) {
      for (let i = 0; i < spots.length; i++) counts[i] = balesFor(kgs[i] || 0);
      rebuild();
    },
    /** Dove atterra la prossima balla della pila i. */
    top(i: number, out: THREE.Vector3) {
      return slot(i, Math.min(PER - 1, counts[i]), out);
    },
  };
}

// ---------- la Torre del rifugio ----------
export const TOWER_FLOORS = 56;
const TB = 1.7, TH = 1.45;
export function createTower(x: number, z: number, y0: number) {
  const ms = baleMats();
  const g = new THREE.Group();
  g.position.set(x, y0, z);
  const meshes = ms.map((m) => {
    const im = new THREE.InstancedMesh(baleGeo, m, Math.ceil((TOWER_FLOORS * 9) / VARIANTS) + 9);
    im.castShadow = im.receiveShadow = true;
    im.count = 0;
    im.frustumCulled = false;
    g.add(im);
    return im;
  });
  // basamento di cemento e faro in cima: lampada che si accende (bloom) + alone che non sente la nebbia
  const base = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.5, 6.4), new THREE.MeshStandardMaterial({ color: 0x8c8478, roughness: 0.95 }));
  base.position.y = 0.25;
  base.receiveShadow = true;
  g.add(base);
  const lamp = new THREE.Group();
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.7, 0.6) });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), lampMat);
  bulb.position.y = 1.1;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0x3a3632, metalness: 0.6, roughness: 0.5 }));
  post.position.y = 0.6;
  const haloTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x2 = c.getContext('2d')!;
    const gr = x2.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, '#fff2d0');
    gr.addColorStop(0.25, '#ffc060aa');
    gr.addColorStop(1, '#ff900000');
    x2.fillStyle = gr;
    x2.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.position.y = 1.1;
  halo.scale.setScalar(9);
  lamp.add(post, bulb, halo);
  g.add(lamp);

  let floors = 0, shown = 0, drop = 0;
  const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(TB, TH, TB);
  function rebuild() {
    const n = [0, 0, 0, 0];
    for (let f = 0; f < shown; f++) {
      const turn = f % 2 ? Math.PI / 2 : 0;
      // l'ultimo piano cade dall'alto quando compare
      const dy = f === shown - 1 ? drop * drop * 7 : 0;
      for (let k = 0; k < 9; k++) {
        const ox = ((k % 3) - 1) * (TB + 0.04), oz = (Math.floor(k / 3) - 1) * (TB + 0.04);
        const c = Math.cos(turn), s = Math.sin(turn);
        const jit = (hash(f * 4 + k, 7) - 0.5) * 0.12;
        p.set(ox * c + oz * s + jit, 0.5 + TH / 2 + f * (TH + 0.02) + dy, -ox * s + oz * c + jit);
        q.setFromEuler(e.set(0, turn + (hash(f * 4 + k, 8) - 0.5) * 0.08, 0));
        const v = (f * 2 + k) % VARIANTS;
        meshes[v].setMatrixAt(n[v]++, mx.compose(p, q, sc));
      }
    }
    meshes.forEach((im, v) => {
      im.count = n[v];
      im.instanceMatrix.needsUpdate = true;
    });
    lamp.position.y = 0.5 + shown * (TH + 0.02) + (shown ? drop * drop * 7 : 0);
  }
  rebuild();
  return {
    group: g,
    /** Piani che la torre deve avere per la frazione di mondo pulita (0..1). Almeno 1 appena hai scaricato. */
    target(clean: number, anyUnload: boolean) {
      floors = Math.min(TOWER_FLOORS, Math.max(anyUnload ? 1 : 0, Math.round(clean * TOWER_FLOORS)));
    },
    /** Ogni frame: un piano alla volta, che cade al suo posto. Ritorna true quando un piano si posa. */
    update(dt: number, t: number, dust: number) {
      let landed = false;
      if (drop > 0) {
        drop = Math.max(0, drop - dt * 2.2);
        if (drop === 0) landed = true;
        rebuild();
      } else if (shown < floors) {
        if (floors - shown > 2) shown = floors - 1; // salvataggio caricato: su di colpo, cade solo l'ultimo piano
        shown++;
        drop = 1;
        rebuild();
      } else if (shown > floors) {
        shown = floors;
        rebuild();
      }
      // il faro pulsa piano; più polvere = alone più grande (si deve vedere da lontano)
      const pulse = 0.85 + Math.sin(t * 2.2) * 0.15;
      halo.scale.setScalar((7 + dust * 10 + shown * 0.12) * pulse);
      halo.material.opacity = 0.65 + dust * 0.35;
      lamp.visible = shown > 0;
      return landed;
    },
    height: () => 0.5 + shown * (TH + 0.02),
    floors: () => shown,
  };
}
