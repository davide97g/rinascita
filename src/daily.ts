// Sfida del giorno: 3 minuti in un'arena di 60×60 m, uguale per tutti nello stesso giorno (seme = data di Roma).
// Gira in una THREE.Scene a parte, disegnata dallo stesso renderer e dallo stesso composer (si scambia la scena del
// RenderPass): il mondo, il suo salvataggio e i suoi robot non si toccano. Attrezzo fisso per tutti (niente
// potenziamenti, robot o bonus del gioco), stesso risucchio, stesso cestino, isola ecologica al centro.
// Punteggio = kg scaricati (+ bonus combo) + rifiuti d'oro; a fine tempo il cestino non scaricato vale metà.
import * as THREE from 'three';
import type { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { MAT, TRASH } from './data';
import { trashGeometry, trashMaterial } from './models/trash';
import { makeBidino } from './models/bidino';
import { makeTool } from './models/tools';
import { optimizeModel } from './models/optimize';
import { treeVariants } from './models/trees';
import { buildStation } from './props';
import { createFx } from './fx';
import { TOON } from './trashView';
import * as F from './fun';
import { fmtKg } from './format';
import { initAudio, setDrive, setSuck, sfx } from './audio';
import * as B from './dailyBoard';

// ---------- regole ----------
const FULL = 180; // secondi
// ?dailysec=20 accorcia la partita per i test: allora il punteggio non va in classifica (né nel record)
const DURATION = Math.max(5, Math.min(FULL, Number(new URLSearchParams(location.search).get('dailysec')) || FULL));
const HALF = 30; // l'arena va da -30 a +30 m
const GOLD_KG = 60; // ogni rifiuto d'oro vale tanto quanto
const STATION_R = 5;
const SZ = -(HALF - 8); // isola ecologica sul lato nord: ogni scarico è un viaggio
/** Attrezzo fisso, uguale per tutti: un Kercher "da gara" (forza 4) con cestino da 200 kg. */
const LOADOUT = { tool: 'kercher', name: 'Kercher NT Pro', tier: 4, radius: 5, flow: 9, pull: 40, speed: 7, bin: 200 };
const THEMES = [
  { name: 'Il piazzale', ground: '#7a7e84', outer: 0x8fb86a, rail: 0xd8463a, post: 0xf2f2f2, trees: 18 },
  { name: 'Il parco', ground: '#78b955', outer: 0x6aa84a, rail: 0x8a5a32, post: 0x6b4426, trees: 34 },
  { name: 'La spiaggia', ground: '#e6d29c', outer: 0xe0cc92, rail: 0x9a7a52, post: 0x7a5a36, trees: 10 },
] as const;

export type DailyInput = { ix: number; iz: number; suck: boolean; aim: boolean };
export type DailyCtx = {
  renderer: THREE.WebGLRenderer;
  pass: RenderPass; // RenderPass del composer del mondo: gli si cambiano scena e camera
  camera: THREE.PerspectiveCamera; // camera del mondo (per l'aspetto dello schermo)
  cam: { yaw: number; pitch: number; dragAt: number }; // la camera la gira il trascinamento del mondo
  zoom: () => number;
  now: () => number;
  hasPad: boolean;
  low: boolean;
  input: () => DailyInput;
  onEnter: () => void;
  onExit: () => void;
};

type Piece = { kind: number; x: number; z: number; yaw: number; tilt: number; sc: number; alive: boolean; inst: number; gold: boolean };
type Flyer = { kind: number; kg: number; gold: boolean; t: number; pull: number; dur: number; from: THREE.Vector3; q0: THREE.Quaternion; s0: number; spin: THREE.Vector3; free: boolean; dustT: number; obj: THREE.Object3D };
type Phase = 'off' | 'intro' | 'count' | 'run' | 'pause' | 'end' | 'results';

const q = new URLSearchParams(location.search);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** Punteggi in kg interi, col punto delle migliaia ("2.345 kg"): fmtKg arrotonda troppo per una classifica. */
const kgTxt = (kg: number) => `${String(Math.max(0, Math.round(kg))).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} kg`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Generatore pseudo-casuale col seme del giorno (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _m4 = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

export function createDaily(ctx: DailyCtx) {
  let phase: Phase = 'off';
  let day = '';
  let built = '';
  let prevScene: THREE.Object3D | null = null, prevCam: THREE.Camera | null = null;
  let savedYaw = 0, savedPitch = 0;

  // ---------- scena ----------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 600);
  const SKY = new THREE.Color(0xbfe3fb);
  scene.background = SKY;
  scene.fog = new THREE.Fog(SKY, 70, 230);
  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8a7a60, 1.15);
  const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
  sun.position.set(40, 60, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(ctx.low ? 1024 : 2048, ctx.low ? 1024 : 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 200 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(hemi, sun, sun.target);
  const fx = createFx(scene);
  const world = new THREE.Group(); // terreno, recinto e alberi del giorno (rifatti se cambia il giorno)
  scene.add(world);
  const station = buildStation(false);
  station.group.position.set(0, 0, SZ);
  scene.add(station.group);
  const trashRoot = new THREE.Group();
  scene.add(trashRoot);

  // Bidino col suo attrezzo fisso
  const exercise = (anim: (t: number, dt: number, st: any) => void, extra: Record<string, unknown>[] = [{}]) => () => {
    let t = 0;
    for (const x of extra) for (const speed of [0, 4]) for (const sucking of [false, true]) for (let i = 0; i < 6; i++) anim((t += 0.37), 0.05, { speed, sucking, power: sucking ? 1 : 0, ...x });
  };
  const bidino = makeBidino();
  optimizeModel(bidino.group, exercise(bidino.anim, [{ riding: false }]), [bidino.hand, bidino.body]);
  const tool = makeTool(LOADOUT.tool);
  optimizeModel(tool.group, exercise(tool.anim), [tool.nozzle, tool.seat]);
  bidino.hand.add(tool.group);
  scene.add(bidino.group);
  const nozzle = () => tool.nozzle.getWorldPosition(new THREE.Vector3());
  // freccia verso l'isola quando il cestino è quasi pieno
  const arrow = new THREE.Group();
  {
    const am = new THREE.MeshStandardMaterial({ color: 0xffcc33, emissive: 0xffaa00, emissiveIntensity: 0.6, roughness: 0.4 });
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 4), am);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.55;
    arrow.add(head, new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.7), am));
    arrow.visible = false;
    scene.add(arrow);
  }
  // sbuffi di polvere
  const PUFFS = 120;
  const puffMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 1, transparent: true, opacity: 0.75, depthWrite: false }), PUFFS);
  puffMesh.frustumCulled = false;
  for (let i = 0; i < PUFFS; i++) puffMesh.setMatrixAt(i, ZERO);
  scene.add(puffMesh);
  const puffs = Array.from({ length: PUFFS }, () => ({ t: 9, life: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1 }));
  let puffI = 0;
  function dust(p: THREE.Vector3, size: number, n: number) {
    for (let i = 0; i < n; i++) {
      const o = puffs[puffI++ % PUFFS];
      o.t = 0;
      o.life = 0.5 + Math.random() * 0.5;
      o.p.copy(p);
      o.v.set((Math.random() - 0.5) * 2, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 2).multiplyScalar(size);
      o.s = size * (0.4 + Math.random() * 0.5);
    }
  }

  // ---------- arena del giorno ----------
  let pieces: Piece[] = [];
  const inst = new Map<number, THREE.InstancedMesh>(); // rifiuti a terra, uno per tipo
  let theme: (typeof THEMES)[number] = THEMES[0];
  let total0 = 0;

  function pieceMatrix(p: Piece, out: THREE.Matrix4) {
    const t = TRASH[p.kind];
    _e.set(p.tilt, p.yaw, p.tilt * 0.6);
    _q.setFromEuler(_e);
    return out.compose(_v.set(p.x, -t.size * 0.04 + (p.gold ? 0.45 : 0), p.z), _q, _s.setScalar(p.sc));
  }

  /** Genera l'arena dal seme: tema, cumuli di rifiuti misti, tre rifiuti d'oro lontani dall'isola. */
  function build(d: string) {
    built = d;
    const r = rng(B.seedOf(d));
    theme = THEMES[Math.floor(r() * THEMES.length)];
    world.clear();
    for (const im of inst.values()) im.removeFromParent();
    inst.clear();
    // terreno: il piazzale (texture disegnata) dentro un prato/spiaggia grande
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: theme.outer, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.02;
    outer.receiveShadow = true;
    world.add(outer);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 4, HALF * 2 + 4), new THREE.MeshStandardMaterial({ map: groundTexture(r), roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    world.add(ground);
    if (theme.name === 'La spiaggia') {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(600, 300), new THREE.MeshStandardMaterial({ color: 0x2f8fb8, roughness: 0.25, metalness: 0.1 }));
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, 0.01, -HALF - 22 - 150);
      world.add(sea);
    }
    world.add(fence());
    world.add(trees(r));
    // rifiuti: cumuli + roba sparsa; forze 1-4, solo ciò che entra nel cestino
    const byTier: number[][] = [[], [], [], [], []];
    TRASH.forEach((t, i) => t.tier <= 4 && t.kg <= LOADOUT.bin * 0.8 && byTier[t.tier].push(i));
    const tierW = [0, 0.44, 0.3, 0.17, 0.09];
    const pickKind = () => {
      let x = r(), tier = 1;
      for (let k = 1; k <= 4; k++) if ((x -= tierW[k]) <= 0 || k === 4) {
        tier = k;
        break;
      }
      const list = byTier[tier];
      return list[Math.floor(r() * list.length)];
    };
    pieces = [];
    const big: Piece[] = [];
    const place = (x: number, z: number, kind: number, gold = false) => {
      const t = TRASH[kind];
      if (Math.abs(x) > HALF - 2 || Math.abs(z) > HALF - 2 || Math.hypot(x, z - SZ) < STATION_R + 3.5 || Math.hypot(x, z - SZ - 10) < 3) return;
      if (t.tier >= 3 && big.some((b) => Math.hypot(b.x - x, b.z - z) < (TRASH[b.kind].size + t.size) * 0.9)) return;
      const p: Piece = { kind, x, z, yaw: r() * Math.PI * 2, tilt: (r() - 0.5) * (t.tier >= 4 ? 0.12 : 0.5), sc: (0.88 + r() * 0.24) * TOON[t.tier] * (gold ? 1.4 : 1), alive: true, inst: -1, gold };
      pieces.push(p);
      if (t.tier >= 3) big.push(p);
    };
    const piles = 11 + Math.floor(r() * 4);
    for (let i = 0; i < piles; i++) {
      let cx = 0, cz = 0;
      do {
        cx = (r() * 2 - 1) * (HALF - 6);
        cz = (r() * 2 - 1) * (HALF - 6);
      } while (Math.hypot(cx, cz - SZ) < 14);
      const n = 34 + Math.floor(r() * 30), spread = 2.2 + r() * 3.2;
      for (let k = 0; k < n; k++) {
        // gaussiana (Box-Muller): fitto al centro, sfrangiato ai bordi
        const a = r() * Math.PI * 2, d = Math.sqrt(-2 * Math.log(1 - r() * 0.999)) * spread;
        place(cx + Math.cos(a) * d, cz + Math.sin(a) * d, pickKind());
      }
    }
    for (let k = 0; k < 110; k++) place((r() * 2 - 1) * (HALF - 2), (r() * 2 - 1) * (HALF - 2), pickKind());
    // tre rifiuti d'oro, uno per lato lontano dall'isola
    for (let g = 0; g < 3; g++) {
      const a = (g / 3) * Math.PI * 2 + r() * 1.2, rad = HALF - 5 - r() * 4;
      const kinds = [...byTier[2], ...byTier[3]];
      place(Math.max(-HALF + 3, Math.min(HALF - 3, Math.cos(a) * rad * 1.15)), Math.max(-HALF + 3, Math.min(HALF - 3, Math.sin(a) * rad * 1.15)), kinds[Math.floor(r() * kinds.length)], true);
    }
    total0 = pieces.reduce((s, p) => s + (p.gold ? 0 : TRASH[p.kind].kg), 0);
    // un InstancedMesh per tipo (i rifiuti d'oro sono mesh a parte)
    const counts = new Map<number, number>();
    for (const p of pieces) if (!p.gold) p.inst = (counts.set(p.kind, (counts.get(p.kind) || 0) + 1).get(p.kind) || 0) - 1;
    for (const [kind, n] of counts) {
      const im = new THREE.InstancedMesh(trashGeometry(TRASH[kind].id), trashMaterial, n);
      im.castShadow = TRASH[kind].tier >= 3 || !ctx.low; // sul telefono le minuzie senza ombra (metà triangoli)
      im.frustumCulled = false;
      trashRoot.add(im);
      inst.set(kind, im);
    }
    for (const p of pieces)
      if (p.gold) {
        const m = new THREE.Mesh(trashGeometry(TRASH[p.kind].id), fx.goldMat);
        m.castShadow = true;
        m.name = 'gold';
        world.add(m);
        p.inst = world.children.indexOf(m);
      }
  }
  /** Rimette tutti i rifiuti a terra (nuovo tentativo). */
  function resetPieces() {
    for (const p of pieces) {
      p.alive = true;
      if (p.gold) {
        const m = world.children[p.inst];
        m.visible = true;
        pieceMatrix(p, m.matrix).decompose(m.position, m.quaternion, m.scale);
      } else inst.get(p.kind)!.setMatrixAt(p.inst, pieceMatrix(p, _m4));
    }
    for (const im of inst.values()) im.instanceMatrix.needsUpdate = true;
  }
  function hidePiece(p: Piece) {
    p.alive = false;
    if (p.gold) world.children[p.inst].visible = false;
    else {
      const im = inst.get(p.kind)!;
      im.setMatrixAt(p.inst, ZERO);
      im.instanceMatrix.needsUpdate = true;
    }
  }

  function groundTexture(r: () => number) {
    const S = 512, px = S / (HALF * 2 + 4);
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d')!;
    g.fillStyle = theme.ground;
    g.fillRect(0, 0, S, S);
    const at = (m: number) => (m + HALF + 2) * px;
    // macchie e grana
    for (let i = 0; i < 2600; i++) {
      const l = r();
      g.fillStyle = l < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';
      g.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3);
    }
    for (let i = 0; i < 22; i++) {
      g.fillStyle = 'rgba(60,45,30,0.10)';
      g.beginPath();
      g.ellipse(r() * S, r() * S, 10 + r() * 30, 6 + r() * 20, r() * 3, 0, 7);
      g.fill();
    }
    if (theme.name === 'Il piazzale') {
      // stalli del parcheggio
      g.strokeStyle = 'rgba(255,255,255,0.75)';
      g.lineWidth = 2;
      for (const side of [-1, 1])
        for (let x = -HALF + 4; x <= HALF - 4; x += 3) {
          g.beginPath();
          g.moveTo(at(x), at(side * (HALF - 1)));
          g.lineTo(at(x), at(side * (HALF - 6)));
          g.stroke();
        }
    } else if (theme.name === 'Il parco') {
      // vialetti a croce e cerchio attorno all'isola
      g.strokeStyle = '#d9c79a';
      g.lineWidth = 3 * px;
      g.beginPath();
      g.moveTo(at(-HALF - 2), at(0));
      g.lineTo(at(HALF + 2), at(0));
      g.moveTo(at(0), at(-HALF - 2));
      g.lineTo(at(0), at(HALF + 2));
      g.stroke();
      g.beginPath();
      g.arc(at(0), at(0), 9 * px, 0, 7);
      g.stroke();
    } else {
      // battigia: righe di sabbia bagnata
      g.strokeStyle = 'rgba(150,120,70,0.25)';
      g.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        g.beginPath();
        const y = r() * S;
        g.moveTo(0, y);
        g.bezierCurveTo(S * 0.3, y + 10, S * 0.6, y - 10, S, y + 4);
        g.stroke();
      }
    }
    // bordo del cordolo
    g.strokeStyle = 'rgba(40,40,40,0.5)';
    g.lineWidth = 4;
    g.strokeRect(at(-HALF), at(-HALF), HALF * 2 * px, HALF * 2 * px);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  function fence() {
    const g = new THREE.Group();
    const postM = new THREE.MeshStandardMaterial({ color: theme.post, roughness: 0.7 }), railM = new THREE.MeshStandardMaterial({ color: theme.rail, roughness: 0.6 });
    const n = (HALF * 2) / 2.5;
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 1.1, 0.16), postM, n * 4);
    let i = 0;
    for (let k = 0; k < n; k++) {
      const a = -HALF + k * 2.5;
      for (const [x, z] of [[a, -HALF], [HALF, a], [-a, HALF], [-HALF, -a]]) posts.setMatrixAt(i++, _m4.makeTranslation(x, 0.55, z));
    }
    posts.castShadow = true;
    g.add(posts);
    for (const y of [0.45, 0.95])
      for (const [x, z, w, d] of [[0, -HALF, HALF * 2, 0.1], [0, HALF, HALF * 2, 0.1], [-HALF, 0, 0.1, HALF * 2], [HALF, 0, 0.1, HALF * 2]]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), railM);
        m.position.set(x, y, z);
        m.castShadow = true;
        g.add(m);
      }
    return g;
  }
  let treeGeos: ReturnType<typeof treeVariants> | null = null;
  const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  function trees(r: () => number) {
    const g = new THREE.Group();
    treeGeos ||= treeVariants();
    const spots: [number, number, number][] = [];
    for (let i = 0; i < theme.trees; i++) {
      const side = Math.floor(r() * 4), a = (r() * 2 - 1) * (HALF + 10), off = HALF + 5 + r() * 14;
      if (theme.name === 'La spiaggia' && side === 0) continue; // dal lato del mare niente alberi
      const [x, z] = side === 0 ? [a, -off] : side === 1 ? [off, a] : side === 2 ? [a, off] : [-off, a];
      spots.push([x, z, Math.floor(r() * treeGeos.length)]);
    }
    for (let v = 0; v < treeGeos.length; v++) {
      const mine = spots.filter((s) => s[2] === v);
      if (!mine.length) continue;
      const im = new THREE.InstancedMesh(treeGeos[v].geo, treeMat, mine.length);
      mine.forEach(([x, z], k) => im.setMatrixAt(k, _m4.compose(_v.set(x, 0, z), _q.setFromAxisAngle(_v2.set(0, 1, 0), x * 7.1 + z), _s.setScalar(1 + ((x * z) % 0.3)))));
      im.castShadow = true;
      g.add(im);
    }
    return g;
  }

  // ---------- partita ----------
  const P = { x: 0, z: SZ + 10, h: 0, vx: 0, vz: 0, speed: 0 };
  let timeLeft = DURATION, countT = 0, endT = 0;
  let bin = 0, binBonus = 0, banked = 0, goldKg = 0, pieces0 = 0, picked = 0;
  let combo = 0, comboT = 0, bestCombo = 0, frenzy = 0, frenzyCd = 0;
  let unloading = false, unloadGot = 0, unloadFl = 0, fullWarned = false, lastTick = -1;
  let gainAcc = 0, gainAt = 0, shake = 0, fov = 0, toolKick = 0;
  const flyers: Flyer[] = [];
  const flyInst = new Map<number, THREE.InstancedMesh>();
  const camT = new THREE.Vector3();
  const score = () => banked + goldKg;
  const finalScore = () => Math.round(score() + (bin + binBonus) * 0.5);

  function resetRun() {
    if (built !== day) build(day);
    resetPieces();
    flyers.length = 0;
    // si parte davanti all'isola, verso il campo (la camera dietro, fuori dal fascio verde)
    P.x = 0;
    P.z = SZ + 10;
    P.h = 0;
    P.vx = P.vz = P.speed = 0;
    ctx.cam.yaw = Math.PI;
    ctx.cam.pitch = 0.5;
    timeLeft = DURATION;
    bin = binBonus = banked = goldKg = 0;
    picked = 0;
    pieces0 = pieces.length;
    combo = comboT = bestCombo = frenzy = frenzyCd = 0;
    unloading = false;
    unloadGot = 0;
    fullWarned = false;
    lastTick = -1;
    gainAcc = shake = fov = 0;
    document.body.classList.remove('frenzy');
    $('combo').hidden = true;
    camT.set(P.x, 1.4, P.z);
    place();
  }
  function place() {
    bidino.group.position.set(P.x, 0, P.z);
    bidino.group.rotation.y = P.h;
  }

  function launch(p: Piece, g: typeof LOADOUT) {
    const t = TRASH[p.kind];
    hidePiece(p);
    const obj = new THREE.Object3D();
    pieceMatrix(p, _m4).decompose(obj.position, obj.quaternion, obj.scale);
    const d = obj.position.distanceTo(nozzle());
    const easy = g.tier - t.tier >= 2 ? 0.35 : 1;
    const minPull = (t.tier <= 1 ? 0.07 : 0.06 + 0.05 * t.tier) * easy;
    flyers.push({
      kind: p.kind, kg: t.kg, gold: p.gold, t: 0, free: false, dustT: 0, obj,
      pull: p.gold ? 0.2 : Math.max(minPull, Math.min(4, t.kg / Math.max(0.01, g.pull)) * (t.tier <= 1 ? 0 : 1)),
      dur: 0.28 + 0.4 * Math.min(1, d / Math.max(2, g.radius)) + t.tier * 0.06,
      from: obj.position.clone(), q0: obj.quaternion.clone(), s0: obj.scale.x,
      spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14 / (1 + t.tier)),
    });
    dust(obj.position, 0.4 + t.size * 0.8, 3);
  }
  function updateFlyers(dt: number) {
    const target = nozzle();
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i], tr = TRASH[f.kind], m = f.obj;
      f.t += dt;
      if (f.t < f.pull) {
        // resiste: si inclina verso il bocchettone, trema, si stira e si stacca da terra
        const k = f.t / f.pull;
        m.position.copy(f.from);
        _v2.subVectors(target, f.from).setY(0).normalize();
        if (tr.tier <= 1) {
          m.position.y += Math.sin(k * Math.PI) * 0.18;
          m.quaternion.setFromAxisAngle(_v2, Math.sin(k * Math.PI * 2) * 0.6).multiply(f.q0);
          continue;
        }
        const amp = 1 + k * 2.5, sz = 1 + tr.size * 0.3;
        m.position.y += k * k * 0.35 * sz;
        m.position.addScaledVector(_v2, k * k * 0.12 * sz);
        m.position.x += Math.sin(f.t * 61) * 0.02 * amp;
        m.position.z += Math.cos(f.t * 53) * 0.02 * amp;
        _v.set(_v2.z, 0, -_v2.x);
        m.quaternion.setFromAxisAngle(_v, -(k * k * 0.4 + Math.sin(f.t * 38) * 0.05 * amp)).multiply(f.q0);
        const st = 1 + k * 0.14 + Math.sin(f.t * 30) * 0.04 * k;
        m.scale.set(f.s0 / Math.sqrt(st), f.s0 * st, f.s0 / Math.sqrt(st));
        f.dustT -= dt;
        if (f.dustT <= 0) {
          f.dustT = 0.12 - k * 0.07;
          dust(_v.copy(f.from).setY(0.05), 0.25 + tr.size * 0.5, 1);
          sfx.strain(tr.tier, k);
        }
        continue;
      }
      if (!f.free) {
        f.free = true;
        if (tr.tier >= 2) {
          dust(_v.copy(f.from).setY(0.05), 0.4 + tr.size, 2 + tr.tier);
          sfx.rip(MAT[tr.id], tr.tier);
          if (tr.tier >= 4) shake = Math.min(1, shake + 0.06 * tr.tier);
        }
        f.from.copy(m.position);
        f.q0.copy(m.quaternion);
      }
      const k = Math.min(1, (f.t - f.pull) / f.dur);
      const e = k * k * k * 0.85 + k * 0.15;
      m.position.lerpVectors(f.from, target, e);
      m.position.y += Math.sin(k * Math.PI) * (0.6 + f.from.distanceTo(target) * 0.12);
      const ft = f.t - f.pull;
      m.quaternion.copy(f.q0).multiply(_q.setFromEuler(_e.set(f.spin.x * ft, f.spin.y * ft, f.spin.z * ft)));
      const sq = 1 - Math.pow(k, 4) * 0.92;
      m.scale.set(f.s0 * sq, f.s0 * sq * (1 + k * 0.6), f.s0 * sq);
      if (k >= 1) {
        flyers.splice(i, 1);
        arrive(f);
      }
    }
    // disegno: un InstancedMesh per tipo (i pezzi d'oro col loro materiale)
    for (const im of flyInst.values()) im.count = 0;
    for (const f of flyers) {
      const key = f.gold ? -1 - f.kind : f.kind;
      let im = flyInst.get(key);
      if (!im) {
        im = new THREE.InstancedMesh(trashGeometry(TRASH[f.kind].id), f.gold ? fx.goldMat : trashMaterial, 64);
        im.castShadow = true;
        im.frustumCulled = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(im);
        flyInst.set(key, im);
      }
      if (im.count >= 64) continue;
      f.obj.updateMatrix();
      im.setMatrixAt(im.count++, f.obj.matrix);
    }
    for (const im of flyInst.values()) {
      im.visible = im.count > 0;
      if (im.count) im.instanceMatrix.needsUpdate = true;
    }
  }
  function arrive(f: Flyer) {
    const t = TRASH[f.kind];
    if (phase !== 'run' && phase !== 'end') return;
    dust(nozzle(), 0.25 + t.tier * 0.12, 2);
    toolKick = Math.min(1, toolKick + 0.25 + t.tier * 0.1);
    if (f.gold) {
      goldKg += GOLD_KG;
      sfx.treasure();
      fx.confetti(nozzle(), 140, 1);
      popCard(`${t.name} d’oro!`, `+${GOLD_KG} kg di punteggio`);
      return;
    }
    bin += f.kg;
    picked++;
    gainAcc += f.kg;
    combo++;
    comboT = 1.4;
    binBonus += f.kg * F.comboBonus(combo);
    bestCombo = Math.max(bestCombo, combo);
    sfx.hit(MAT[t.id], t.tier, combo);
    comboShow();
    if (combo === F.FRENZY_AT && frenzyCd <= 0) {
      frenzy = 9;
      document.body.classList.add('frenzy');
      popCard('SUPER ASPIRA!', 'portata ×1,5 · flusso ×2 per 9 secondi');
      sfx.reborn();
      fov += 8;
    }
    if (t.tier >= 4) {
      sfx.bigOne();
      shake = Math.min(1, shake + 0.15 * (t.tier - 2));
      if (fov < 6) fov += 1.5 + t.tier * 0.5;
      popCard(t.name, '+' + kgTxt(f.kg));
    }
  }
  let comboShown = 0;
  function comboShow() {
    const el = $('combo');
    el.hidden = combo < 3;
    if (combo < 3) return;
    $('comboN').textContent = '×' + combo;
    $('comboW').textContent = F.comboWord(combo);
    $('comboB').textContent = `+${Math.round(F.comboBonus(combo) * 100)}% punti`;
    if (combo !== comboShown) {
      comboShown = combo;
      el.classList.remove('bump');
      void el.offsetWidth;
      el.classList.add('bump');
    }
    el.classList.toggle('hot', combo >= 25);
    el.classList.toggle('fire', combo >= F.FRENZY_AT);
  }

  // ---------- autopilota per i test (?daily&bot): il pezzo che vale di più vicino, poi a scaricare ----------
  let botGoing = false;
  function botInput(): DailyInput {
    const dS = Math.hypot(P.x, P.z - SZ);
    if (bin >= LOADOUT.bin * 0.85 || (bin > 0 && timeLeft < dS / LOADOUT.speed + 3)) botGoing = true;
    if (botGoing && bin <= 0) botGoing = false;
    let tx = 0, tz = SZ;
    if (!botGoing) {
      let best = -1;
      for (const p of pieces) {
        if (!p.alive) continue;
        const v = (p.gold ? GOLD_KG : TRASH[p.kind].kg + 0.5) / (Math.hypot(p.x - P.x, p.z - P.z) + 4);
        if (v > best && (p.gold || TRASH[p.kind].kg <= LOADOUT.bin - bin)) {
          best = v;
          tx = p.x;
          tz = p.z;
        }
      }
    }
    const dx = tx - P.x, dz = tz - P.z, l = Math.hypot(dx, dz) || 1;
    const go = l > 2 ? 1 : 0.2;
    const sy = Math.sin(ctx.cam.yaw), cy = Math.cos(ctx.cam.yaw), wx = (dx / l) * go, wz = (dz / l) * go;
    return { ix: wx * cy - wz * sy, iz: wx * sy + wz * cy, suck: true, aim: false };
  }

  // ---------- Bidino ----------
  function updatePlayer(dt: number, input: DailyInput, live: boolean) {
    const g = { ...LOADOUT };
    if (frenzy > 0) {
      g.radius *= 1.5;
      g.flow *= 2;
      g.pull *= 2;
    }
    let { ix, iz } = live ? input : { ix: 0, iz: 0 };
    const il = Math.hypot(ix, iz);
    if (il > 1) {
      ix /= il;
      iz /= il;
    }
    const on = live && input.suck;
    const sy = Math.sin(ctx.cam.yaw), cy = Math.cos(ctx.cam.yaw);
    const mx = ix * cy + iz * sy, mz = -ix * sy + iz * cy;
    const sp = g.speed * (on ? 0.8 : 1);
    P.vx += (mx * sp - P.vx) * Math.min(1, dt * 8);
    P.vz += (mz * sp - P.vz) * Math.min(1, dt * 8);
    const lim = HALF - 1.2;
    P.x = Math.max(-lim, Math.min(lim, P.x + P.vx * dt));
    P.z = Math.max(-lim, Math.min(lim, P.z + P.vz * dt));
    P.speed = Math.hypot(P.vx, P.vz);
    let want = P.h;
    if (P.speed > 0.3) want = Math.atan2(P.vx, P.vz);
    if (input.aim && live) want = ctx.cam.yaw + Math.PI;
    let dh = want - P.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    P.h += dh * Math.min(1, dt * 10);
    place();
    // risucchio: come nel mondo (portata davanti a Bidino, flusso = pezzi in volo, il cestino deve avere posto)
    let mine = 0, mineKg = 0;
    for (const f of flyers) if (!f.gold) {
      mine++;
      mineKg += f.kg;
    }
    const full = bin + mineKg >= g.bin * 0.999;
    if (full && bin >= g.bin * 0.98 && !fullWarned) {
      fullWarned = true;
      sfx.cantAfford();
      tip('Cestino pieno! Scaricalo all’isola ecologica (segui la freccia).');
    }
    if (bin < g.bin * 0.5) fullWarned = false;
    const cx = P.x + Math.sin(P.h) * g.radius * 0.45, cz = P.z + Math.cos(P.h) * g.radius * 0.45;
    if (on) {
      const cand: Piece[] = [];
      for (const p of pieces) {
        if (!p.alive) continue;
        const d = Math.hypot(p.x - cx, p.z - cz);
        if (d > g.radius + TRASH[p.kind].size * 0.5) continue;
        if (p.gold) launch(p, g); // l'oro non va nel cestino: entra sempre
        else if (!full) cand.push(p);
      }
      cand.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
      let room = g.flow - mine, space = g.bin - bin - mineKg;
      for (const p of cand) {
        if (room <= 0) break;
        const kg = TRASH[p.kind].kg;
        if (kg > space && (bin + mineKg > 0 || kg > g.bin * 1.5)) continue;
        launch(p, g);
        space -= kg;
        room--;
      }
    }
    fx.setSwirl(on && !full, _v.set(cx, 0, cz), nozzle(), g.radius, frenzy > 0);
    const load = Math.min(1, mine / g.flow);
    setSuck(on, load, 0.5);
    toolKick *= Math.exp(-dt * 8);
    bidino.anim(ctx.now(), dt, { speed: P.speed, sucking: on, riding: false });
    tool.anim(ctx.now(), dt, { speed: P.speed, sucking: on, power: Math.min(1, load + toolKick) });
    // scarico all'isola: il cestino si svuota in ~2 s, i kg (e il bonus combo) diventano punti
    const dS = Math.hypot(P.x, P.z - SZ);
    if (dS < STATION_R && bin > 0 && live) {
      if (!unloading) {
        unloading = true;
        unloadGot = 0;
      }
      const k = Math.min(bin, Math.max(g.bin / 2, 0.5) * dt);
      const bonus = binBonus * (k / bin);
      bin -= k;
      binBonus -= bonus;
      if (bin < 1e-6) bin = binBonus = 0;
      banked += k + bonus;
      unloadGot += k + bonus;
      unloadFl += dt;
      if (unloadFl > 0.12) {
        unloadFl = 0;
        fx.bale(_v.set(P.x, 1.2, P.z), _v2.set((Math.random() - 0.5) * 5.4, 1.9, SZ - 2.6), 0.9);
        sfx.pop(1 + Math.floor(Math.random() * 3));
      }
      if (bin <= 0) finishUnload();
    } else if (unloading) finishUnload();
    arrow.visible = bin >= g.bin * 0.85 && dS >= STATION_R && live;
    if (arrow.visible) {
      arrow.position.set(P.x, 2.4 + Math.sin(ctx.now() * 4) * 0.15, P.z);
      arrow.rotation.y = Math.atan2(-P.x, SZ - P.z);
    }
    (station.beam.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.3 * Math.min(1, bin / g.bin);
    station.ring.scale.setScalar(1 + Math.sin(ctx.now() * 3) * 0.03);
    // il rifiuto d'oro più vicino ha il suo fascio
    let gp: Piece | null = null, gd = 1e9;
    for (const p of pieces) if (p.gold && p.alive) {
      const d = Math.hypot(p.x - P.x, p.z - P.z);
      if (d < gd) {
        gd = d;
        gp = p;
      }
    }
    for (const p of pieces) if (p.gold && p.alive) {
      const m = world.children[p.inst];
      m.position.y = 0.5 + Math.sin(ctx.now() * 2.5 + p.x) * 0.25;
      m.rotation.y = ctx.now() * 1.8 + p.z;
    }
    fx.gold(gp ? _v.set(gp.x, world.children[gp.inst].position.y, gp.z) : null);
  }
  function finishUnload() {
    unloading = false;
    if (unloadGot > 0.5) {
      sfx.upgrade();
      popCard('Scaricato!', '+' + kgTxt(unloadGot) + ' di punteggio');
      fx.confetti(_v.set(P.x, 1, P.z), 50, 0.7);
    }
    unloadGot = 0;
  }

  // ---------- camera ----------
  function updateCamera(dt: number) {
    const base = 5.5 + LOADOUT.radius * 0.7;
    const dist = base * ctx.zoom();
    if (ctx.now() - ctx.cam.dragAt > 1.5 && P.speed > 1 && !ctx.input().aim) {
      let d = P.h + Math.PI - ctx.cam.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      ctx.cam.yaw += d * Math.min(1, dt * 0.8);
    }
    const pitch = ctx.cam.pitch;
    camT.lerp(_v.set(P.x, 1.1 + LOADOUT.radius * 0.08, P.z), Math.min(1, dt * 10));
    const cp = Math.cos(pitch);
    camera.position.set(camT.x + Math.sin(ctx.cam.yaw) * cp * dist, Math.max(0.6, camT.y + Math.sin(pitch) * dist), camT.z + Math.cos(ctx.cam.yaw) * cp * dist);
    if (shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.3;
      camera.position.y += (Math.random() - 0.5) * shake * 0.3;
      shake *= Math.exp(-dt * 6);
    }
    camera.lookAt(camT);
    const wantFov = 55 + fov + (frenzy > 0 ? 6 : 0);
    if (camera.aspect !== ctx.camera.aspect || Math.abs(camera.fov - wantFov) > 0.05) {
      camera.aspect = ctx.camera.aspect;
      camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    }
    fov *= Math.exp(-dt * 3);
  }
  function updatePuffs(dt: number) {
    for (let i = 0; i < PUFFS; i++) {
      const o = puffs[i];
      if (o.t > o.life) {
        if (o.t < 99) {
          puffMesh.setMatrixAt(i, ZERO);
          o.t = 99;
        }
        continue;
      }
      o.t += dt;
      o.p.addScaledVector(o.v, dt);
      o.v.multiplyScalar(1 - dt * 2);
      const k = o.t / o.life;
      puffMesh.setMatrixAt(i, _m4.compose(o.p, _q.identity(), _s.setScalar(o.s * (0.5 + k) * (1 - k * k))));
    }
    puffMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------- HUD e schede ----------
  let el: HTMLElement;
  function mount() {
    if ($('dly')) return;
    const css = document.createElement('style');
    css.textContent = CSS;
    document.head.appendChild(css);
    el = document.createElement('div');
    el.id = 'dly';
    el.hidden = true;
    el.innerHTML = `
      <div class="dly-hud">
        <div class="chip dly-score"><div class="lbl">Punteggio</div><div class="big" id="dlyScore">0 kg</div><div class="sub" id="dlySub"></div></div>
        <div class="dly-clock" id="dlyClock">3:00</div>
        <div class="dly-right">
          <div class="chip bin" id="dlyBin"><div class="lbl">Cestino</div><div class="bar"><i id="dlyBinBar"></i></div><div class="bk" id="dlyBinKg"></div></div>
          <button class="icon-btn" id="dlyQuit">Esci</button>
        </div>
      </div>
      <div class="dly-big" id="dlyBig" hidden></div>
      <div class="dly-tip" id="dlyTip" hidden></div>
      <div class="dly-pop" id="dlyPop" hidden><div class="t"></div><div class="k"></div></div>
      <div class="modal dly-modal" id="dlyCard" hidden><div class="card" id="dlyCardIn"></div></div>
      <pre class="perf" id="dlyPerf" hidden></pre>`;
    document.body.appendChild(el);
    $('dlyQuit').addEventListener('click', () => (phase === 'run' || phase === 'count' ? confirmQuit() : exit()));
    addEventListener('keydown', (e) => {
      if (phase === 'off' || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') phase === 'run' || phase === 'count' ? confirmQuit() : exit();
      if (e.key === 'Enter' && (phase === 'intro' || phase === 'results')) startRun();
    });
    // ingressi: bottone sul titolo e nello shop
    const tb = document.createElement('button');
    tb.className = 'big-btn dly-entry';
    tb.id = 'dlyTitleBtn';
    tb.innerHTML = '<span>Sfida del giorno</span><small id="dlyTitleInfo">3 minuti · classifica di oggi</small>';
    tb.onclick = () => open(false);
    $('play')?.insertAdjacentElement('afterend', tb);
    const sb = document.createElement('button');
    sb.className = 'icon-btn dly-shop';
    sb.id = 'dlyShopBtn';
    sb.innerHTML = '<b>Sfida del giorno</b><small id="dlyShopInfo"></small>';
    sb.onclick = () => open(false);
    $('shopClose')?.insertAdjacentElement('beforebegin', sb);
    void refreshInfo();
  }

  let board: B.Board | null = null;
  async function refreshInfo() {
    const d = B.today();
    await B.flushPending();
    board = await B.fetchBoard(d, 5);
    const loc = B.localDay(d);
    const top = board?.rows[0];
    let line: string;
    if (board) {
      line = top ? `oggi: ${nameOf(top)} ${kgTxt(top.score)}` : 'oggi nessuno: sii il primo!';
      if (board.me?.rank) line += ` · tu ${board.me.rank}° di ${board.total}`;
    } else line = loc.best ? `il tuo record di oggi: ${kgTxt(loc.best)}` : '3 minuti · classifica di oggi';
    for (const id of ['dlyTitleInfo', 'dlyShopInfo']) {
      const e = document.getElementById(id);
      if (e) e.textContent = line;
    }
  }
  const nameOf = (r: B.Row) => r.name || `#${r.tag}`;

  function card(html: string) {
    $('dlyCardIn').innerHTML = html;
    $('dlyCard').hidden = false;
  }
  function boardHtml(b: B.Board | null, mine: number) {
    if (!b) return `<p class="dly-off">Classifica non raggiungibile: conta il tuo record di oggi (${kgTxt(Math.max(mine, B.localDay(day).best))}). Lo mando appena torna la rete.</p>`;
    if (!b.rows.length) return '<p class="dly-off">Ancora nessuno in classifica oggi.</p>';
    const rows = b.rows.map((r) => `<li class="${b.me && b.me.rank === r.rank ? 'me' : ''}"><span>${r.rank}°</span><b>${esc(nameOf(r))}</b><i>${kgTxt(r.score)}</i></li>`).join('');
    const me = b.me?.rank && b.me.rank > b.rows.length ? `<li class="me"><span>${b.me.rank}°</span><b>tu</b><i>${kgTxt(b.me.score)}</i></li>` : '';
    return `<ol class="dly-board">${rows}${me}</ol><p class="dly-tot">${b.total} ${b.total === 1 ? 'giocatore' : 'giocatori'} oggi</p>`;
  }
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  function showIntro() {
    phase = 'intro';
    const loc = B.localDay(day);
    card(`
      <div class="eyebrow">Sfida del giorno · ${B.dayLabel(day)}</div>
      <h2>${theme.name}</h2>
      <p>3 minuti, lo stesso campo per tutti oggi. Aspira e scarica all’isola ecologica in fondo al campo: contano i kg
      scaricati, con il bonus delle combo. A fine tempo il cestino vale metà. Tre rifiuti d’oro: +${GOLD_KG} kg l’uno.</p>
      <p class="dly-load">Per tutti: ${LOADOUT.name} · forza ${LOADOUT.tier} · cestino ${LOADOUT.bin} kg</p>
      ${boardHtml(board, loc.best)}
      ${loc.tries ? `<p class="dly-tot">Il tuo migliore oggi: ${kgTxt(loc.best)} · tentativi ${loc.tries}</p>` : ''}
      <div class="dly-btns"><button class="big-btn" id="dlyGo">Via!</button><button class="ghost" id="dlyBack">Indietro</button></div>`);
    $('dlyGo').onclick = startRun;
    $('dlyBack').onclick = exit;
  }
  function confirmQuit() {
    if (phase !== 'run' && phase !== 'count') return;
    const was = phase;
    phase = 'pause'; // ferma il tempo mentre decide
    card(`<div class="eyebrow">Sfida del giorno</div><h2>Lasci la sfida?</h2><p>Questo tentativo non conta.</p>
      <div class="dly-btns"><button class="big-btn" id="dlyStay">Continua</button><button class="ghost warn" id="dlyLeave">Esci</button></div>`);
    $('dlyStay').onclick = () => {
      $('dlyCard').hidden = true;
      phase = was;
    };
    $('dlyLeave').onclick = exit;
  }
  function startRun() {
    initAudio();
    resetRun();
    $('dlyCard').hidden = true;
    phase = 'count';
    countT = 3.6;
    ctx.renderer.domElement.focus();
  }
  async function finish() {
    phase = 'results';
    $('combo').hidden = true;
    document.body.classList.remove('frenzy');
    const sc = finalScore();
    const half = Math.round((bin + binBonus) * 0.5);
    const ranked = DURATION === FULL;
    const rec = ranked && B.recordLocal(day, sc, bestCombo);
    const loc = B.localDay(day);
    if (rec) fx.confetti(_v.set(P.x, 1.5, P.z), 260, 1.3);
    sfx.reborn();
    const parts = [`scaricati ${kgTxt(banked)}`, goldKg ? `oro +${kgTxt(goldKg)}` : '', half ? `metà cestino +${kgTxt(half)}` : '', `combo max ×${bestCombo}`, `${picked} pezzi`].filter(Boolean).join(' · ');
    const render = (b: B.Board | null, sending: boolean, rank: number | null) => {
      if (phase !== 'results') return;
      const needNick = !B.nick() && !!b;
      card(`
        <div class="eyebrow">Sfida del giorno · ${B.dayLabel(day)}</div>
        <h2>${rec && loc.tries > 1 ? 'Nuovo record!' : 'Tempo!'}</h2>
        <div class="bigv">${kgTxt(sc)}</div>
        <p class="dly-parts">${parts}</p>
        <p class="dly-rank">${sending ? 'Invio alla classifica…' : rank ? `Sei <b>${rank}°</b> di ${b?.total ?? '?'} oggi` : ''}${loc.tries > 1 ? ` · il tuo migliore: ${kgTxt(loc.best)} (conta solo quello)` : ''}</p>
        ${sending ? '' : ranked ? boardHtml(b, sc) : '<p class="dly-off">Partita di prova accorciata: non va in classifica.</p>'}
        ${needNick ? `<form class="dly-nick" id="dlyNick"><label>Il tuo nome in classifica</label><div><input maxlength="16" placeholder="nickname" autocomplete="nickname" /><button class="icon-btn">Salva</button></div></form>` : ''}
        <div class="dly-btns"><button class="big-btn" id="dlyAgain">Riprova</button><button class="ghost" id="dlyBack">Torna al mondo</button></div>`);
      $('dlyAgain').onclick = startRun;
      $('dlyBack').onclick = exit;
      const f = document.getElementById('dlyNick') as HTMLFormElement | null;
      if (f)
        f.onsubmit = async (e) => {
          e.preventDefault();
          const v = (f.querySelector('input') as HTMLInputElement).value;
          if (!v.trim()) return;
          B.setNick(v);
          await new Promise((r) => setTimeout(r, 300));
          const nb = await B.fetchBoard(day, 5);
          render(nb, false, nb?.me?.rank ?? rank);
        };
    };
    render(null, true, null);
    const res = ranked ? await B.submit(day, sc, bestCombo, picked) : null;
    const b = res ? await B.fetchBoard(day, 5) : null;
    board = b;
    render(b, false, b?.me?.rank ?? res?.rank ?? null);
    void refreshInfo();
  }

  function popCard(t: string, k: string) {
    const p = $('dlyPop');
    (p.querySelector('.t') as HTMLElement).textContent = t;
    (p.querySelector('.k') as HTMLElement).textContent = k;
    p.hidden = false;
    p.classList.remove('go');
    void p.offsetWidth;
    p.classList.add('go');
    clearTimeout((popCard as any).t);
    (popCard as any).t = setTimeout(() => (p.hidden = true), 1800);
  }
  function tip(t: string) {
    const e = $('dlyTip');
    e.textContent = t;
    e.hidden = false;
    clearTimeout((tip as any).t);
    (tip as any).t = setTimeout(() => (e.hidden = true), 2600);
  }
  function big(t: string, cls = '') {
    const e = $('dlyBig');
    e.textContent = t;
    e.className = 'dly-big ' + cls;
    e.hidden = false;
    void e.offsetWidth;
    e.classList.add('go');
  }
  function hud() {
    $('dlyScore').textContent = kgTxt(score());
    $('dlySub').textContent = bin > 0 ? `+${kgTxt(bin + binBonus)} nel cestino` : `${pieces0 - picked} rifiuti · ${kgTxt(total0)}`;
    const c = $('dlyClock');
    c.textContent = clock(Math.ceil(timeLeft));
    c.classList.toggle('hot', phase === 'run' && timeLeft <= 30);
    c.classList.toggle('last', phase === 'run' && timeLeft <= 10);
    const k = Math.min(1, bin / LOADOUT.bin);
    $('dlyBinBar').style.width = (k * 100).toFixed(1) + '%';
    $('dlyBinKg').textContent = `${kgTxt(bin)} / ${LOADOUT.bin} kg`;
    $('dlyBin').classList.toggle('full', k >= 0.98);
    $('dlyBin').classList.toggle('warn', k >= 0.85 && k < 0.98);
  }

  // ---------- entrata e uscita ----------
  /** Apre la sfida: scheda di presentazione, o subito il via (`?daily`). */
  function open(now: boolean) {
    if (phase !== 'off') return;
    day = B.today();
    if (built !== day) build(day);
    ctx.onEnter();
    savedYaw = ctx.cam.yaw;
    savedPitch = ctx.cam.pitch;
    resetRun();
    prevScene = ctx.pass.scene;
    prevCam = ctx.pass.camera;
    ctx.pass.scene = scene as unknown as THREE.Scene;
    ctx.pass.camera = camera;
    document.body.classList.add('daily');
    el.hidden = false;
    camera.aspect = ctx.camera.aspect;
    camera.updateProjectionMatrix();
    updateCamera(1);
    hud();
    if (now) startRun();
    else showIntro();
    void refreshInfo().then(() => phase === 'intro' && showIntro());
  }
  function exit() {
    if (phase === 'off') return;
    phase = 'off';
    $('dlyCard').hidden = true;
    el.hidden = true;
    document.body.classList.remove('daily', 'frenzy');
    $('combo').hidden = true;
    setSuck(false, 0, 0.5);
    fx.setSwirl(false, _v, _v, 1, false);
    ctx.pass.scene = prevScene as THREE.Scene;
    ctx.pass.camera = prevCam!;
    ctx.cam.yaw = savedYaw;
    ctx.cam.pitch = savedPitch;
    ctx.onExit();
  }

  // ---------- un frame ----------
  let perfN = 0, perfAt = 0;
  const PERF = q.has('perf');
  let hudAt = 0;
  function update(dt: number, t: number) {
    if (phase === 'pause') dt = 0; // "Lasci la sfida?": tutto fermo
    const live = phase === 'run';
    if (phase === 'count') {
      const before = Math.ceil(countT - 0.6);
      countT -= dt;
      const n = Math.ceil(countT - 0.6);
      if (n !== before && n >= 1) {
        big(String(n));
        sfx.tab();
      }
      if (countT <= 0.6 && before >= 1) {
        big('VIA!', 'via');
        sfx.upgrade();
      }
      if (countT <= 0) phase = 'run';
    } else if (phase === 'run') {
      timeLeft -= dt;
      const sec = Math.ceil(timeLeft);
      if (sec <= 10 && sec !== lastTick && sec > 0) {
        lastTick = sec;
        big(String(sec), 'tick');
        sfx.tab();
      }
      if (timeLeft <= 20 && bin > 0 && Math.ceil(timeLeft) === 20 && lastTick !== 20) {
        lastTick = 20;
        tip('Mancano 20 secondi: scarica il cestino!');
      }
      if (timeLeft <= 0) {
        timeLeft = 0;
        phase = 'end';
        endT = 1.6;
        big('TEMPO!', 'via');
        sfx.bigOne();
        setSuck(false, 0, 0.5);
      }
    } else if (phase === 'end') {
      endT -= dt;
      if (endT <= 0) void finish();
    }
    // combo e frenesia
    if (comboT > 0) {
      comboT -= dt;
      $('comboT').style.width = Math.max(0, (comboT / 1.4) * 100) + '%';
      if (comboT <= 0) {
        combo = 0;
        comboShow();
      }
    }
    if (frenzy > 0) {
      frenzy -= dt;
      if (frenzy <= 0) {
        document.body.classList.remove('frenzy');
        frenzyCd = 25;
      }
    } else if (frenzyCd > 0) frenzyCd -= dt;
    setDrive(frenzy > 0 ? 1 : Math.min(0.85, combo / 70), dt);
    const input = q.has('bot') && live ? botInput() : ctx.input();
    updatePlayer(dt, input, live);
    updateFlyers(dt);
    updatePuffs(dt);
    fx.update(dt);
    updateCamera(dt);
    if (gainAcc > 0 && ctx.now() - gainAt > 0.3) {
      gainAt = ctx.now();
      const v = nozzle().project(camera), r = ctx.renderer.domElement.getBoundingClientRect();
      const fl = document.createElement('div');
      fl.className = 'fl' + (gainAcc >= 50 ? ' big' : '');
      fl.textContent = '+' + fmtKg(gainAcc);
      fl.style.left = r.left + ((v.x + 1) / 2) * r.width + (Math.random() - 0.5) * 40 + 'px';
      fl.style.top = r.top + ((1 - v.y) / 2) * r.height - 30 + 'px';
      $('floaters').appendChild(fl);
      setTimeout(() => fl.remove(), 1000);
      gainAcc = 0;
    }
    if (t - hudAt > 90) {
      hudAt = t;
      hud();
    }
    if (PERF) {
      // stesso conteggio del mondo: fps, draw call e triangoli del frame precedente
      const info = ctx.renderer.info;
      perfN++;
      if (t - perfAt > 1000) {
        const pe = $('dlyPerf');
        pe.hidden = false;
        pe.textContent = `fps ${Math.round((perfN * 1000) / (t - perfAt))}\ncalls ${info.render.calls}\ntris ${Math.round(info.render.triangles / 1000)}k\ninFlight ${flyers.length}`;
        perfN = 0;
        perfAt = t;
      }
      info.autoReset = false;
      info.reset();
    }
  }

  return {
    get active() {
      return phase !== 'off';
    },
    mount,
    open,
    exit,
    update,
    /** Per i test headless. */
    debug: () => ({ phase, day, theme: theme.name, timeLeft, bin, banked, goldKg, score: finalScore(), pieces: pieces.length, total0, picked, combo, bestCombo }),
    skip: (s: number) => (timeLeft = Math.max(0.01, timeLeft - s)),
  };
}

const CSS = `
body.daily .hud, body.daily .dock, body.daily .help, body.daily .trophies, body.daily .toasts, body.daily .banner,
body.daily .card-pop, body.daily .away, body.daily #shopBtnM, body.daily #goBtnM, body.daily .shop, body.daily .ba-modal, body.daily .tut, body.daily .tutp, body.daily .tutr, body.daily .surp, body.daily #perf { display: none !important; }
.dly-hud { position: fixed; z-index: 5; left: 0; right: 0; top: 0; padding: calc(10px + env(safe-area-inset-top, 0px)) var(--side-r) 0 var(--side); display: grid; grid-template-columns: 1fr auto 1fr; gap: 10px; align-items: start; pointer-events: none; }
.dly-score { justify-self: start; }
.dly-score .lbl, .dly-right .lbl { font-size: 10px; font-weight: 900; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-2); }
.dly-score .big { font-family: var(--head); font-size: clamp(22px, 4.2vw, 38px); line-height: 1; font-variant-numeric: tabular-nums; }
.dly-score .sub { font-size: 12px; font-weight: 900; color: var(--green-d); font-variant-numeric: tabular-nums; }
.dly-clock { font-family: var(--head); font-size: clamp(44px, 9vw, 84px); line-height: .9; color: #fff; -webkit-text-stroke: 4px var(--line); paint-order: stroke fill; text-shadow: 0 5px 0 var(--line); font-variant-numeric: tabular-nums; }
.dly-clock.hot { color: var(--yellow); }
.dly-clock.last { color: var(--red); animation: dlyp .5s ease-in-out infinite alternate; }
@keyframes dlyp { to { transform: scale(1.1); } }
.dly-right { justify-self: end; display: grid; gap: 6px; justify-items: end; }
.dly-right .icon-btn { pointer-events: auto; }
.dly-big { position: fixed; z-index: 8; left: 50%; top: 40%; transform: translate(-50%, -50%); font-family: var(--head); font-size: clamp(90px, 22vw, 200px); color: var(--yellow); -webkit-text-stroke: 6px var(--line); paint-order: stroke fill; text-shadow: 0 8px 0 var(--line); pointer-events: none; }
.dly-big.tick { font-size: clamp(70px, 16vw, 140px); color: #fff; opacity: .9; }
.dly-big.via { color: var(--green); }
.dly-big.go { animation: dlyb .9s ease-out forwards; }
@keyframes dlyb { 0% { transform: translate(-50%, -50%) scale(.3); opacity: 0; } 15% { transform: translate(-50%, -50%) scale(1.2); opacity: 1; } 30% { transform: translate(-50%, -50%) scale(1); } 75% { opacity: 1; } 100% { transform: translate(-50%, -60%) scale(.95); opacity: 0; } }
.dly-tip { position: fixed; z-index: 8; left: 50%; transform: translateX(-50%); top: calc(110px + env(safe-area-inset-top, 0px)); background: var(--paper); border: 3px solid var(--line); border-radius: 12px; box-shadow: 0 3px 0 var(--line); padding: 7px 14px; font-weight: 900; font-size: 14px; text-align: center; width: max-content; max-width: 92vw; pointer-events: none; }
.dly-pop { position: fixed; z-index: 7; left: 50%; top: 24%; transform: translateX(-50%); display: grid; justify-items: center; pointer-events: none; text-align: center; }
.dly-pop .t { font-family: var(--head); font-size: clamp(22px, 4vw, 34px); color: #fff; -webkit-text-stroke: 2px var(--line); paint-order: stroke fill; }
.dly-pop .k { font-family: var(--head); font-size: clamp(20px, 4vw, 32px); color: var(--yellow); -webkit-text-stroke: 2px var(--line); paint-order: stroke fill; }
.dly-pop.go { animation: card 1.8s ease-out forwards; }
.dly-modal { z-index: 15; }
.dly-modal .card { max-width: 440px; max-height: calc(100vh - 40px - var(--pad)); overflow-y: auto; gap: 8px; }
.dly-modal p { font-size: 14px; }
.dly-load { font-size: 12.5px !important; color: var(--blue) !important; font-weight: 900 !important; }
.dly-parts { font-size: 12.5px !important; font-weight: 900 !important; }
.dly-rank { color: var(--ink) !important; font-weight: 800 !important; min-height: 1em; }
.dly-off, .dly-tot { font-size: 12.5px !important; }
.dly-board { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; text-align: left; }
.dly-board li { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 8px; align-items: center; background: var(--paper-2); border: 2px solid var(--line); border-radius: 10px; padding: 3px 10px; font-size: 14px; }
.dly-board li span { font-family: var(--head); color: var(--ink-2); }
.dly-board li b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dly-board li i { font-style: normal; font-weight: 900; font-variant-numeric: tabular-nums; }
.dly-board li:first-child { background: #fff1c4; }
.dly-board li.me { background: #dcffd4; }
.dly-btns { display: flex; gap: 10px; justify-content: center; align-items: center; flex-wrap: wrap; margin-top: 4px; }
.dly-btns .ghost { justify-self: auto; }
.dly-nick { display: grid; gap: 4px; font-weight: 900; font-size: 12.5px; }
.dly-nick div { display: flex; gap: 6px; justify-content: center; }
.dly-nick input { font: 800 15px var(--body); border: 3px solid var(--line); border-radius: 10px; padding: 5px 10px; width: 170px; -webkit-user-select: text; user-select: text; }
.dly-entry { display: grid; justify-items: center; gap: 1px; background: var(--green) !important; color: #fff; text-shadow: 0 2px 0 var(--line); font-size: 20px !important; padding: 8px 22px !important; }
.dly-entry small { font-family: var(--body); font-size: 11.5px; font-weight: 900; text-shadow: none; opacity: .95; }
.dly-shop { display: grid; justify-items: center; line-height: 1.1; background: var(--green); color: #fff; padding: 3px 10px; min-width: 0; }
.dly-shop b { font-size: 13px; white-space: nowrap; }
.dly-shop small { font-size: 10px; font-weight: 800; max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 640px) {
  .dly-hud { grid-template-columns: 1fr auto; }
  .dly-clock { grid-column: 1 / -1; grid-row: 2; justify-self: center; font-size: 46px; margin-top: -4px; }
  .dly-score .big { font-size: 22px; }
  .dly-right .bin { min-width: 120px; }
  .dly-tip { top: calc(150px + env(safe-area-inset-top, 0px)); }
  .dly-pop { top: 34%; }
  .phead { gap: 6px; padding-left: 12px; padding-right: 10px; }
  .phead h2 { font-size: 22px; }
  .phead .cash { white-space: nowrap; font-size: 16px; }
  .dly-shop { padding: 3px 7px; }
  .dly-shop b { font-size: 12px; }
  .dly-shop small { max-width: 104px; }
}
`;
