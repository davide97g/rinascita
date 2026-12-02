// I robot automatici che puliscono le zone da soli. Unità metri, origine al centro della base, fronte +Z.
// Budget ~6k triangoli ciascuno (possono essere tanti in scena): rbox con pochi segmenti, ruote leggere.
import { THREE, PI, mat, glass, mesh, group, rbox, box, cyl, sphere, torus, cone, lathe, extrude, xf } from './kit';
import { ownGlow, wheel, beacon, headlight, mirror, ribbedTube, cable, decal, wrapDecal, labelDraw, hazardDraw, recycleDraw, boltRing, dotsDraw } from './tools';

export type RobotState = { speed: number; sucking: boolean };
export type RobotModel = {
  group: THREE.Group;
  nozzle: THREE.Object3D;
  anim(t: number, dt: number, s: RobotState): void;
  /** Quota di volo in metri (droni, dirigibile): il gioco solleva il gruppo di tanto. */
  hover?: number;
};

const nozzleAt = (parent: THREE.Object3D, p: [number, number, number], r: [number, number, number] = [0, 0, 0]) => {
  const n = xf(new THREE.Object3D(), { p, r });
  n.name = 'nozzle';
  parent.add(n);
  return n;
};
const damp = (cur: number, to: number, k: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-k * dt));
const sstep = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const dark = () => mat(0x2a2a30, { rough: 0.6 });
/** Metallo chiaro che resta leggibile anche senza mappa d'ambiente. */
const metal = (c: number, rough = 0.3) => mat(c, { metal: 0.45, rough });
/** rbox per i pezzi grandi, box semplice per i dettagli piccoli (risparmia triangoli). */
const rbx = (w: number, h: number, d: number, r?: number, seg = 1) => (Math.min(w, h, d) < 0.09 ? box(w, h, d) : rbox(w, h, d, r, seg));

export function makeRobot(id: string): RobotModel {
  switch (id) {
    case 'rumba':
      return makeRumba();
    case 'spazzolone':
      return makeSpazzolone();
    case 'apetta':
      return makeApetta();
    case 'camion':
      return makeCamion();
    case 'ruspa':
      return makeRuspa();
    case 'droni':
      return makeDroni();
    case 'dirigibile':
      return makeDirigibile();
    default:
      return makeRumba();
  }
}

// ---------- Rumba: il disco aspirapolvere (scala 2×) ----------
function makeRumba(): RobotModel {
  const g = new THREE.Group();
  const shell = mat(0xeef0f3, { rough: 0.3 }), top = mat(0x3a3e4a, { rough: 0.22, metal: 0.2 }), d = dark(), black = mat(0x4a4e58, { rough: 0.35 });
  const body = new THREE.Group();
  g.add(body);
  body.add(mesh(lathe([[0.0001, 0.025], [0.3, 0.025], [0.335, 0.04], [0.35, 0.07], [0.35, 0.13], [0.335, 0.155], [0.31, 0.165], [0.0001, 0.17]], 40), shell));
  body.add(mesh(cyl(0.29, 0.29, 0.012, 40), top, { p: [0, 0.172, 0] }));
  for (const r of [0.12, 0.2, 0.26]) body.add(mesh(torus(r, 0.0025, 3, 40), mat(0x5a5e6a, { rough: 0.3 }), { p: [0, 0.178, 0], r: [PI / 2, 0, 0] }, false));
  // paraurti anteriore
  body.add(mesh(new THREE.CylinderGeometry(0.356, 0.356, 0.075, 30, 1, true, -PI / 2 - 0.1, PI + 0.2), black, { p: [0, 0.085, 0] }));
  body.add(mesh(new THREE.CylinderGeometry(0.357, 0.357, 0.012, 30, 1, true, -0.5, 1.0), glass(0x2a1a3a, 0.8), { p: [0, 0.1, 0] }, false));
  // pulsante con anello LED
  const ring = ownGlow(0x3ae0ff, 2);
  body.add(mesh(cyl(0.06, 0.065, 0.02, 24), mat(0x22242a, { rough: 0.3 }), { p: [0, 0.185, 0.02] }));
  body.add(mesh(torus(0.068, 0.006, 6, 32), ring, { p: [0, 0.19, 0.02], r: [PI / 2, 0, 0] }, false));
  body.add(decal('rb-clean', 128, 64, labelDraw('CLEAN', { fg: '#e8ecf2', size: 0.55 }), 0.07, 0.035, { p: [0, 0.196, 0.02], r: [-PI / 2, 0, 0] }));
  for (let i = 0; i < 3; i++) body.add(mesh(cyl(0.014, 0.014, 0.008, 10), mat(0x22242a), { p: [-0.05 + i * 0.05, 0.181, 0.13] }, false));
  body.add(mesh(cyl(0.004, 0.004, 0.004, 6), ownGlow(0x5dff6a, 2), { p: [0.11, 0.182, 0.1] }, false));
  // torretta sensore
  body.add(mesh(cyl(0.05, 0.055, 0.035, 18), mat(0x22242a, { rough: 0.3 }), { p: [0, 0.195, -0.14] }));
  body.add(mesh(torus(0.29, 0.006, 4, 48), ownGlow(0x3ae0ff, 0.6), { p: [0, 0.176, 0], r: [PI / 2, 0, 0] }, false));
  const lidar = group([mesh(cyl(0.045, 0.045, 0.02, 16), mat(0xdfe2e8, { rough: 0.3 }), {}), mesh(box(0.03, 0.012, 0.004), ownGlow(0xff3a5a, 1.5), { p: [0, 0, 0.045] }, false)], { p: [0, 0.22, -0.14] });
  body.add(lidar);
  body.add(decal('rb-logo', 256, 64, labelDraw('rumba', { fg: '#e8ecf2', size: 0.8, italic: true }), 0.14, 0.035, { p: [0, 0.1785, 0.2], r: [-PI / 2, 0, 0] }));
  // cassetto della polvere dietro
  body.add(mesh(rbx(0.26, 0.07, 0.06, 0.02, 1), mat(0x2c2e36, { rough: 0.4 }), { p: [0, 0.09, -0.32] }));
  body.add(mesh(box(0.18, 0.035, 0.005), glass(0xc8d8e8, 0.5), { p: [0, 0.095, -0.351] }, false));
  body.add(mesh(rbx(0.06, 0.015, 0.02, 0.005, 1), mat(0x9aa0aa), { p: [0, 0.135, -0.345] }, false));
  for (let i = 0; i < 5; i++) body.add(mesh(box(0.006, 0.04, 0.01), d, { p: [Math.sin(2.2 + i * 0.08) * 0.35, 0.095, Math.cos(2.2 + i * 0.08) * 0.35], r: [0, 2.2 + i * 0.08, 0] }, false));
  // ruote motrici + ruotino
  const wheels: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const w = wheel(0.045, 0.035, { tire: 0x1a1a1e, rim: 0x4a4d56, bolts: 0, seg: 14, side: s });
    w.g.position.set(s * 0.25, 0.045, 0);
    g.add(w.g);
    wheels.push(w.spin);
  }
  g.add(mesh(sphere(0.022, 10, 6), d, { p: [0, 0.022, 0.24] }));
  // spazzola laterale a tre braccia
  const brush = group([], { p: [-0.24, 0.025, 0.24] });
  g.add(brush);
  brush.add(mesh(cyl(0.025, 0.025, 0.015, 12), mat(0xe03a3a), {}));
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI * 2;
    const arm = group([], { r: [0, a, 0] });
    brush.add(arm);
    for (let j = 0; j < 4; j++) arm.add(mesh(box(0.006, 0.004, 0.16), mat(0xff5a4a, { rough: 0.9 }), { p: [(j - 1.5) * 0.007, -0.012, 0.09], r: [0.12, (j - 1.5) * 0.08, 0] }, false));
  }
  const nozzle = nozzleAt(g, [0, 0.03, 0.3]);
  let roll = 0, sp = 0;
  return {
    group: g,
    nozzle,
    anim(t, dt, s) {
      roll += (dt * s.speed) / 0.045;
      for (const w of wheels) w.rotation.x = roll;
      sp += dt * (s.sucking ? 22 : 6);
      brush.rotation.y = sp;
      lidar.rotation.y = t * 5;
      ring.emissiveIntensity = s.sucking ? 1.5 + Math.sin(t * 6) * 1.2 : 0.8 + Math.sin(t * 1.5) * 0.4;
      body.position.y = s.sucking ? Math.abs(Math.sin(t * 30)) * 0.002 : 0;
      body.rotation.z = Math.sin(t * 2.1) * 0.005 * s.speed;
    },
  };
}

// ---------- Spazzolone: robottino in piedi con due spazzoloni rotanti ----------
function makeSpazzolone(): RobotModel {
  const g = new THREE.Group();
  const teal = mat(0x23b2a2, { rough: 0.4 }), tealD = mat(0x178a7e, { rough: 0.45 }), orange = mat(0xff8a2a, { rough: 0.45 }), d = dark(), steel = metal(0xc0c4cc, 0.3), cream = mat(0xf4efe2, { rough: 0.5 });
  const body = new THREE.Group();
  g.add(body);
  // base con paraurti
  body.add(mesh(rbx(0.62, 0.18, 0.62, 0.07, 2), d, { p: [0, 0.2, 0] }));
  body.add(mesh(rbx(0.66, 0.06, 0.66, 0.03, 1), orange, { p: [0, 0.14, 0] }));
  // busto
  body.add(mesh(rbx(0.52, 0.48, 0.46, 0.12, 2), teal, { p: [0, 0.55, -0.02] }));
  body.add(mesh(rbx(0.54, 0.06, 0.48, 0.03, 1), cream, { p: [0, 0.42, -0.02] }));
  body.add(decal('sz-recy', 128, 128, recycleDraw, 0.12, 0.12, { p: [0.18, 0.6, 0.212] }));
  body.add(decal('sz-name', 256, 64, labelDraw('SPAZZOLONE', { fg: '#ffffff', size: 0.6 }), 0.24, 0.06, { p: [-0.06, 0.6, 0.212] }));
  // testa con schermo-faccia
  const head = group([], { p: [0, 0.79, 0] });
  body.add(head);
  head.add(mesh(cyl(0.06, 0.08, 0.06, 12), d, { p: [0, 0.03, 0] }));
  head.add(mesh(rbx(0.44, 0.3, 0.34, 0.1, 2), cream, { p: [0, 0.2, 0] }));
  head.add(mesh(rbx(0.34, 0.2, 0.04, 0.06, 2), mat(0x15202a, { rough: 0.15 }), { p: [0, 0.2, 0.16] }));
  const eyeM = ownGlow(0x6af0ff, 2.2);
  const eyes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const e = mesh(sphere(0.03, 10, 8), eyeM, { p: [s * 0.075, 0.225, 0.182], s: [0.8, 1.2, 0.3] }, false);
    head.add(e);
    eyes.push(e);
  }
  head.add(mesh(torus(0.04, 0.008, 4, 12, PI), eyeM, { p: [0, 0.165, 0.182], r: [0, 0, PI] }, false));
  for (const s of [-1, 1]) {
    head.add(mesh(sphere(0.02, 8, 6), mat(0xff8a9a), { p: [s * 0.13, 0.17, 0.18], s: [1, 0.6, 0.3] }, false));
    head.add(mesh(cyl(0.05, 0.05, 0.04, 14), teal, { p: [s * 0.235, 0.2, 0], r: [0, 0, PI / 2] }));
    head.add(mesh(cyl(0.02, 0.02, 0.02, 10), ownGlow(0xff8a2a, 1.5), { p: [s * 0.26, 0.2, 0], r: [0, 0, PI / 2] }, false));
  }
  const bcn = beacon(0xff8a1a, 0.04);
  bcn.g.position.set(0.1, 0.35, -0.05);
  head.add(bcn.g);
  const ant = group([mesh(cyl(0.006, 0.006, 0.16, 5), d, { p: [0, 0.08, 0] }), mesh(sphere(0.022, 8, 6), orange, { p: [0, 0.17, 0] })], { p: [-0.1, 0.35, -0.04] });
  head.add(ant);
  // braccine che reggono le spazzole
  // contenitore trasparente dietro con dentro i rifiuti
  body.add(mesh(rbx(0.4, 0.4, 0.2, 0.05, 1), glass(0xd8f0ff, 0.35), { p: [0, 0.55, -0.32] }, false));
  body.add(mesh(rbx(0.42, 0.04, 0.22, 0.02, 1), tealD, { p: [0, 0.77, -0.32] }));
  body.add(mesh(torus(0.06, 0.012, 6, 12, PI), steel, { p: [0, 0.79, -0.32] }, false));
  const junk = [0xe84a3a, 0x3a8ae8, 0xf0d040, 0x8a6a4a, 0x5ac85a];
  for (let i = 0; i < 9; i++) body.add(mesh(box(0.06 + (i % 3) * 0.02, 0.04 + (i % 2) * 0.03, 0.05), mat(junk[i % 5]), { p: [-0.13 + (i % 4) * 0.085, 0.39 + Math.floor(i / 4) * 0.06, -0.32 + ((i * 7) % 3) * 0.03 - 0.03], r: [i, i * 0.7, 0] }, false));
  // ruote e ruotino
  const wheels: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const w = wheel(0.14, 0.08, { tire: 0x26262a, rim: 0xff8a2a, bolts: 5, seg: 16, side: s });
    w.g.position.set(s * 0.34, 0.14, -0.05);
    g.add(w.g);
    wheels.push(w.spin);
  }
  g.add(mesh(sphere(0.05, 10, 8), d, { p: [0, 0.05, -0.28] }));
  // spazzoloni frontali
  const brushes: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    body.add(mesh(rbx(0.06, 0.06, 0.3, 0.02, 1), steel, { p: [s * 0.2, 0.18, 0.38], r: [0.3, 0, 0] }));
    const b = group([], { p: [s * 0.22, 0.07, 0.48] });
    body.add(b);
    b.add(mesh(cyl(0.035, 0.035, 0.1, 10), d, { p: [0, 0.05, 0] }));
    const disc = new THREE.Group();
    b.add(disc);
    disc.add(mesh(cyl(0.12, 0.13, 0.05, 18), teal, {}));
    disc.add(mesh(cyl(0.05, 0.05, 0.03, 12), orange, { p: [0, 0.035, 0] }, false));
    disc.add(boltRing(4, 0.085, 0.012, steel, { p: [0, 0.028, 0] }));
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * PI * 2;
      disc.add(mesh(box(0.025, 0.014, 0.13), mat(i % 2 ? 0xf0d040 : 0x2a2a30, { rough: 0.9 }), { p: [Math.sin(a) * 0.17, -0.035, Math.cos(a) * 0.17], r: [0, a, 0.0] }, false).rotateX(0.35));
    }
    brushes.push(disc);
  }
  const nozzle = nozzleAt(g, [0, 0.06, 0.55]);
  let roll = 0, br = 0, blink = 0;
  return {
    group: g,
    nozzle,
    anim(t, dt, s) {
      roll += (dt * s.speed) / 0.14;
      for (const w of wheels) w.rotation.x = roll;
      br += dt * (s.sucking ? 14 : 3);
      brushes[0].rotation.y = -br;
      brushes[1].rotation.y = br;
      blink = (t % 3.2) < 0.12 ? 0.1 : 1;
      for (const e of eyes) e.scale.y = 1.2 * blink * (s.sucking ? 0.75 : 1);
      eyeM.emissiveIntensity = s.sucking ? 3 : 2;
      head.rotation.y = Math.sin(t * 0.7) * 0.15;
      head.rotation.z = Math.sin(t * 1.3) * 0.04;
      body.position.y = s.sucking ? Math.abs(Math.sin(t * 24)) * 0.006 : Math.abs(Math.sin(t * 6)) * 0.004 * Math.min(1, s.speed);
      ant.rotation.z = Math.sin(t * 7) * 0.15;
      bcn.set(s.sucking ? Math.max(0, Math.sin(t * 8)) : 0.1, t);
    },
  };
}

// ---------- Apetta: il motocarro col bidone aspiratore ----------
function makeApetta(): RobotModel {
  const g = new THREE.Group();
  const blue = mat(0x1f7fe8, { rough: 0.35 }), white = mat(0xf4f2ec, { rough: 0.4 }), d = dark(), chrome = metal(0xe8eaee, 0.15), steel = metal(0xbfc4cc, 0.28), red = mat(0xe0382a, { rough: 0.4 }), gl = glass(0xbfe0ff, 0.3), bedM = mat(0x5a7a9a, { rough: 0.5 });
  const body = new THREE.Group();
  g.add(body);
  // cabina tondeggiante
  body.add(mesh(rbx(1.2, 1.15, 0.86, 0.26, 3), blue, { p: [0, 1.0, 0.76] }));
  // portapacchi sul tetto
  for (const s of [-1, 1]) body.add(mesh(cyl(0.015, 0.015, 0.7, 6), d, { p: [s * 0.42, 1.66, 0.76], r: [PI / 2, 0, 0] }, false));
  for (const z of [0.5, 0.76, 1.02]) body.add(mesh(cyl(0.012, 0.012, 0.86, 6), d, { p: [0, 1.66, z], r: [0, 0, PI / 2] }, false));
  for (const sx of [-1, 1]) for (const z of [0.48, 1.04]) body.add(mesh(cyl(0.012, 0.012, 0.1, 5), d, { p: [sx * 0.42, 1.61, z] }, false));
  body.add(mesh(cyl(0.07, 0.07, 0.6, 10), mat(0xc8402a, { rough: 0.9 }), { p: [0.05, 1.74, 0.76], r: [0, 0, PI / 2] }));
  for (const x of [-0.18, 0.28]) body.add(mesh(torus(0.072, 0.008, 4, 10), mat(0xf0d040), { p: [x, 1.74, 0.76], r: [0, PI / 2, 0] }, false));
  body.add(mesh(box(0.98, 0.42, 0.02), gl, { p: [0, 1.3, 1.19], r: [-0.12, 0, 0] }, false));
  for (const s of [-1, 1]) {
    body.add(mesh(box(0.02, 0.36, 0.46), gl, { p: [s * 0.6, 1.3, 0.78] }, false));
    body.add(mesh(box(0.012, 0.72, 0.015), d, { p: [s * 0.605, 1.0, 0.52] }, false));
    body.add(mesh(rbx(0.02, 0.025, 0.09, 0.008, 1), chrome, { p: [s * 0.61, 1.05, 0.6] }, false));
    const m = mirror(s, 0.18, 0.8);
    m.position.set(s * 0.6, 1.2, 1.05);
    body.add(m);
    body.add(mesh(rbx(0.09, 0.06, 0.04, 0.015, 1), mat(0xffa020, { emissive: 0xff8a00, emissiveIntensity: 0.6 }), { p: [s * 0.45, 0.78, 1.18] }, false));
  }
  // muso: faro tondo centrale, baffo cromato, paraurti
  const hl = headlight(0.1);
  hl.position.set(0, 0.84, 1.2);
  body.add(hl);
  body.add(mesh(rbx(0.7, 0.04, 0.03, 0.015, 1), chrome, { p: [0, 0.66, 1.19] }, false));
  body.add(mesh(cyl(0.03, 0.03, 1.1, 10), chrome, { p: [0, 0.5, 1.2], r: [0, 0, PI / 2] }));
  body.add(mesh(box(0.42, 0.015, 0.01), d, { p: [0.05, 1.1, 1.215], r: [-0.12, 0, 0.25] }, false));
  body.add(decal('ap-plate', 256, 64, labelDraw('AP 50 VI', { bg: '#ffffff', fg: '#1c1c28', border: '#1c1c28', size: 0.55 }), 0.2, 0.05, { p: [0, 0.58, 1.19] }));
  // interno: manubrio, sedile, alberello profumato
  body.add(mesh(rbx(0.7, 0.12, 0.35, 0.04, 1), mat(0x3a2a24, { rough: 0.8 }), { p: [0, 0.82, 0.55] }));
  body.add(mesh(torus(0.2, 0.012, 5, 14, PI), d, { p: [0, 1.06, 0.95], r: [-0.8, 0, 0] }, false));
  body.add(mesh(cyl(0.02, 0.02, 0.4, 6), d, { p: [0, 0.92, 1.0], r: [0.4, 0, 0] }, false));
  body.add(mesh(cone(0.03, 0.08, 6), mat(0x3ac85a), { p: [0.2, 1.4, 1.05] }, false));
  // ruota anteriore con forcella e parafango
  const wheels: THREE.Object3D[] = [];
  const fw = wheel(0.2, 0.12, { tire: 0x26262a, rim: 0xe8eaee, bolts: 4, seg: 16 });
  fw.g.position.set(0, 0.2, 1.0);
  g.add(fw.g);
  wheels.push(fw.spin);
  for (const s of [-1, 1]) body.add(mesh(rbx(0.03, 0.3, 0.05, 0.01, 1), d, { p: [s * 0.09, 0.33, 1.0] }));
  body.add(mesh(torus(0.25, 0.04, 6, 14, PI), blue, { p: [0, 0.2, 1.0], r: [0, PI / 2, 0] }, false));
  // telaio + cassone con sponde
  body.add(mesh(rbx(0.9, 0.12, 2.0, 0.03, 1), d, { p: [0, 0.36, -0.45] }));
  body.add(mesh(rbx(1.3, 0.06, 1.55, 0.02, 1), bedM, { p: [0, 0.5, -0.68] }));
  for (const s of [-1, 1]) {
    body.add(mesh(rbx(0.04, 0.3, 1.55, 0.015, 1), blue, { p: [s * 0.63, 0.68, -0.68] }));
    for (let i = 0; i < 6; i++) body.add(mesh(box(0.012, 0.28, 0.025), mat(0x1a6ac8), { p: [s * 0.655, 0.68, -1.35 + i * 0.27] }, false));
    body.add(mesh(cyl(0.01, 0.01, 0.06, 6), chrome, { p: [s * 0.6, 0.83, -1.44], r: [PI / 2, 0, 0] }, false));
  }
  body.add(mesh(rbx(1.3, 0.55, 0.05, 0.02, 1), blue, { p: [0, 0.8, 0.12] }));
  for (let i = 0; i < 5; i++) body.add(mesh(box(1.1, 0.02, 0.02), steel, { p: [0, 0.72 + i * 0.08, 0.15] }, false));
  body.add(mesh(rbx(1.3, 0.3, 0.04, 0.015, 1), blue, { p: [0, 0.68, -1.45] }));
  body.add(decal('ap-plate2', 256, 64, labelDraw('AP 50 VI', { bg: '#ffffff', fg: '#1c1c28', border: '#1c1c28', size: 0.55 }), 0.2, 0.05, { p: [0, 0.62, -1.475], r: [0, PI, 0] }));
  for (const s of [-1, 1]) body.add(mesh(rbx(0.08, 0.08, 0.03, 0.015, 1), mat(0xe02020, { emissive: 0xb01010, emissiveIntensity: 0.5 }), { p: [s * 0.5, 0.72, -1.48] }, false));
  for (const s of [-1, 1]) {
    const w = wheel(0.2, 0.12, { tire: 0x26262a, rim: 0xe8eaee, bolts: 4, seg: 16, side: s });
    w.g.position.set(s * 0.56, 0.2, -0.85);
    g.add(w.g);
    wheels.push(w.spin);
    body.add(mesh(torus(0.25, 0.035, 5, 12, PI), d, { p: [s * 0.56, 0.22, -0.85], r: [0, PI / 2, 0] }, false));
  }
  body.add(mesh(cyl(0.025, 0.03, 0.4, 8), steel, { p: [-0.35, 0.28, -1.3], r: [PI / 2, 0, 0] }, false));
  // il bidone aspiratore
  const drum = group([], { p: [0.05, 0.53, -0.72] });
  body.add(drum);
  drum.add(mesh(cyl(0.33, 0.31, 0.62, 22), steel, { p: [0, 0.31, 0] }));
  for (const y of [0.12, 0.5]) drum.add(mesh(torus(0.335, 0.015, 5, 24), d, { p: [0, y, 0], r: [PI / 2, 0, 0] }, false));
  drum.add(mesh(lathe([[0.34, 0], [0.34, 0.06], [0.25, 0.14], [0.1, 0.17], [0.0001, 0.18]], 22), red, { p: [0, 0.62, 0] }));
  drum.add(mesh(cyl(0.06, 0.06, 0.03, 14), mat(0xffffff), { p: [0.2, 0.74, 0.12], r: [-0.4, 0, 0] }));
  const needle = mesh(box(0.004, 0.045, 0.004), red, { p: [0, 0.02, 0.0] }, false);
  const gauge = group([needle], { p: [0.2, 0.75, 0.135], r: [-0.4 + PI / 2, 0, 0] });
  gauge.rotation.set(-0.4, 0, 0);
  needle.position.set(0, 0.018, 0.017);
  drum.add(gauge);
  drum.add(mesh(cyl(0.05, 0.05, 0.12, 12), d, { p: [-0.08, 0.82, 0.1] }));
  drum.add(mesh(torus(0.08, 0.014, 6, 12, PI), d, { p: [0, 0.8, -0.05] }, false));
  drum.add(wrapDecal('ap-haz', 256, 32, hazardDraw('#ffc400', '#1c1c1c', 12), 0.322, 0.322, 0.05, 1.4, { p: [0, 0.3, 0], r: [0, -PI / 2, 0] }));
  // tubo dal bidone alla bocchetta davanti a destra
  const HX = -0.78;
  g.add(mesh(ribbedTube([[-0.03, 1.4, -0.62], [-0.2, 1.55, -0.4], [-0.62, 1.2, -0.1], [HX, 0.9, 0.3], [HX - 0.04, 0.6, 0.9], [HX, 0.25, 1.3], [HX, 0.14, 1.42]], 0.06, 0.06, 0.14, 8, 2), mat(0x3a3a44, { rough: 0.7 })));
  for (const z of [-0.1, 0.5]) body.add(mesh(torus(0.07, 0.012, 5, 10), steel, { p: [HX + 0.06, 0.85 + (0.3 - z) * 0.2, z], r: [PI / 2, 0, 0] }, false));
  const head = group([], { p: [HX, 0.0, 1.5] });
  g.add(head);
  head.add(mesh(rbx(0.45, 0.07, 0.18, 0.025, 1), d, { p: [0, 0.05, 0] }));
  head.add(mesh(rbx(0.46, 0.02, 0.19, 0.01, 1), mat(0xffc400), { p: [0, 0.08, 0] }));
  head.add(mesh(cyl(0.065, 0.06, 0.08, 12), d, { p: [0, 0.11, -0.06], r: [0.5, 0, 0] }));
  // scopa e pala legate alla sponda, tanica rossa
  body.add(mesh(cyl(0.016, 0.016, 1.4, 6), mat(0xa06a3a), { p: [0.67, 0.75, -0.7], r: [PI / 2, 0, 0] }));
  body.add(mesh(rbx(0.06, 0.12, 0.3, 0.02, 1), mat(0xe0382a), { p: [0.68, 0.75, -1.45], r: [0, 0, 0] }));
  body.add(mesh(rbx(0.22, 0.28, 0.12, 0.03, 1), red, { p: [-0.45, 0.67, -1.25] }));
  body.add(mesh(cyl(0.02, 0.02, 0.05, 8), mat(0xffd84a), { p: [-0.5, 0.83, -1.25] }));
  const nozzle = nozzleAt(head, [0, 0.05, 0.1]);
  let roll = 0;
  return {
    group: g,
    nozzle,
    anim(t, dt, s) {
      roll += (dt * s.speed) / 0.2;
      for (const w of wheels) w.rotation.x = roll;
      body.position.y = Math.sin(t * (s.sucking ? 45 : 18)) * (s.sucking ? 0.006 : 0.003);
      body.rotation.z = Math.sin(t * 1.7) * 0.004 * s.speed;
      needle.parent!.rotation.z = 0;
      gauge.rotation.y = 0;
      needle.rotation.z = s.sucking ? -0.8 + Math.sin(t * 13) * 0.15 : 0.9;
    },
  };
}

// ---------- Camion compattatore a carico posteriore ----------
function makeCamion(): RobotModel {
  const g = new THREE.Group();
  const white = mat(0xf2f1ec, { rough: 0.4 }), green = mat(0x2f9d55, { rough: 0.42 }), greenD = mat(0x23804a, { rough: 0.45 }), d = dark(), grey = mat(0x7a7d86, { rough: 0.5 }), steel = metal(0xc4c8d0, 0.28), gl = glass(0x9ccff0, 0.38);
  const body = new THREE.Group();
  g.add(body);
  // telaio
  body.add(mesh(rbx(1.1, 0.3, 7.4, 0.05, 1), d, { p: [0, 0.85, -0.2] }));
  // cabina
  const cab = group([], { p: [0, 0, 3.35] });
  body.add(cab);
  cab.add(mesh(rbx(2.4, 2.05, 1.4, 0.2, 2), white, { p: [0, 2.0, 0] }));
  cab.add(mesh(rbx(2.42, 0.28, 1.42, 0.06, 1), green, { p: [0, 1.32, 0] }));
  cab.add(mesh(box(2.06, 0.75, 0.03), gl, { p: [0, 2.48, 0.705], r: [-0.04, 0, 0] }, false));
  cab.add(mesh(rbx(2.2, 0.07, 0.28, 0.03, 1), d, { p: [0, 2.94, 0.78], r: [0.2, 0, 0] }));
  for (const s of [-1, 1]) {
    cab.add(mesh(box(0.03, 0.62, 0.78), gl, { p: [s * 1.205, 2.45, 0.15] }, false));
    cab.add(mesh(box(0.012, 1.35, 0.02), d, { p: [s * 1.207, 1.8, -0.35] }, false));
    cab.add(mesh(rbx(0.03, 0.04, 0.16, 0.01, 1), steel, { p: [s * 1.215, 1.95, -0.2] }, false));
    cab.add(mesh(cyl(0.02, 0.02, 0.8, 6), steel, { p: [s * 1.23, 1.9, 0.6] }, false));
    // gradini
    for (const y of [0.72, 0.42]) cab.add(mesh(rbx(0.34, 0.04, 0.5, 0.01, 1), steel, { p: [s * 1.0, y, 0.2] }, false));
    cab.add(mesh(box(0.03, 0.4, 0.5), d, { p: [s * 1.16, 0.6, 0.2] }, false));
    // specchi
    const m = mirror(s, 0.35, 1.8);
    m.position.set(s * 1.2, 2.55, 0.55);
    cab.add(m);
    // fari e frecce
    cab.add(mesh(rbx(0.38, 0.17, 0.05, 0.03, 1), mat(0xfff8e0, { emissive: 0xfff0c0, emissiveIntensity: 0.7, rough: 0.2 }), { p: [s * 0.82, 1.1, 0.7] }, false));
    cab.add(mesh(rbx(0.14, 0.12, 0.05, 0.02, 1), mat(0xffa020, { emissive: 0xff8a00, emissiveIntensity: 0.5 }), { p: [s * 1.1, 1.1, 0.69] }, false));
  }
  // griglia e paraurti
  cab.add(mesh(rbx(1.5, 0.5, 0.05, 0.03, 1), d, { p: [0, 1.6, 0.7] }));
  for (let i = 0; i < 5; i++) cab.add(mesh(box(1.4, 0.03, 0.04), steel, { p: [0, 1.4 + i * 0.1, 0.72] }, false));
  cab.add(decal('cm-badge', 128, 128, recycleDraw, 0.2, 0.2, { p: [0, 1.6, 0.745] }));
  cab.add(mesh(rbx(2.46, 0.3, 0.26, 0.06, 1), grey, { p: [0, 0.9, 0.68] }));
  for (const s of [-1, 1]) cab.add(mesh(box(0.7, 0.012, 0.012), d, { p: [s * 0.45, 2.12, 0.72], r: [0, 0, s * 0.15] }, false));
  // tetto: lampeggianti, barra luci, luci d'ingombro
  const beacons = [beacon(0xff8a1a, 0.12), beacon(0xff8a1a, 0.12)];
  beacons[0].g.position.set(-0.95, 3.02, 0.35);
  beacons[1].g.position.set(0.95, 3.02, 0.35);
  for (const b of beacons) cab.add(b.g);
  for (let i = 0; i < 5; i++) cab.add(mesh(box(0.08, 0.04, 0.04), mat(0xffa020, { emissive: 0xff8a00, emissiveIntensity: 0.5 }), { p: [-0.5 + i * 0.25, 3.04, 0.66] }, false));
  // scarico verticale
  body.add(mesh(cyl(0.07, 0.07, 1.6, 10), steel, { p: [1.12, 2.4, 2.55] }));
  body.add(mesh(cyl(0.09, 0.07, 0.08, 10), d, { p: [1.12, 3.22, 2.55], r: [0.3, 0, 0] }));
  body.add(mesh(rbx(0.2, 0.7, 0.04, 0.02, 1), d, { p: [1.12, 2.1, 2.48] }, false));
  // cassone compattatore
  body.add(mesh(rbx(2.45, 2.3, 4.8, 0.22, 2), green, { p: [0, 2.15, -0.1] }));
  body.add(mesh(rbx(2.48, 0.36, 4.82, 0.06, 1), white, { p: [0, 1.6, -0.1] }));
  body.add(mesh(rbx(2.3, 0.12, 4.6, 0.04, 1), greenD, { p: [0, 3.33, -0.1] }));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) body.add(mesh(box(0.06, 1.42, 0.1), greenD, { p: [s * 1.24, 2.53, -2.2 + i * 0.52] }, false));
    body.add(decal('cm-side', 512, 128, labelDraw('NETTEZZA URBANA', { fg: '#2f9d55', size: 0.55 }), 2.6, 0.32, { p: [s * 1.252, 1.6, -0.1], r: [0, s * PI / 2, 0] }));
    body.add(decal('cm-recy', 128, 128, recycleDraw, 0.95, 0.95, { p: [s * 1.278, 2.55, -0.1], r: [0, s * PI / 2, 0] }));
    // tubi idraulici
    body.add(mesh(cable([[s * 1.1, 1.05, 2.2], [s * 1.25, 1.1, 0.5], [s * 1.25, 1.1, -2.0], [s * 1.25, 1.6, -2.45]], 0.02, 20, 5), d, {}, false));
  }
  body.add(mesh(cyl(0.25, 0.25, 0.8, 14), grey, { p: [0, 1.6, 2.45] }));
  // portellone posteriore (ruota dall'alto)
  const gate = group([], { p: [0, 3.25, -2.5] });
  body.add(gate);
  gate.add(mesh(rbx(2.45, 2.1, 1.3, 0.2, 2), green, { p: [0, -1.05, -0.65] }));
  gate.add(mesh(rbx(2.47, 0.36, 1.32, 0.06, 1), white, { p: [0, -1.65, -0.65] }));
  gate.add(mesh(box(2.0, 0.6, 0.04), mat(0x101012, { rough: 1 }), { p: [0, -1.75, -1.305] }, false));
  gate.add(mesh(rbx(2.2, 0.12, 0.35, 0.03, 1), steel, { p: [0, -2.1, -1.18] }));
  gate.add(decal('cm-chev', 512, 128, hazardDraw('#e8262a', '#ffffff', 10), 2.2, 0.45, { p: [0, -0.5, -1.306], r: [0, PI, 0] }));
  gate.add(decal('cm-warn', 512, 96, labelDraw('NON SALIRE IN MARCIA', { bg: '#ffd400', fg: '#1c1c1c', size: 0.5, radius: 6 }), 0.9, 0.17, { p: [0, -1.05, -1.306], r: [0, PI, 0] }));
  for (const s of [-1, 1]) {
    gate.add(mesh(rbx(0.2, 0.32, 0.04, 0.03, 1), mat(0xe02020, { emissive: 0xb01010, emissiveIntensity: 0.6 }), { p: [s * 1.05, -1.75, -1.3] }, false));
    gate.add(mesh(cyl(0.025, 0.025, 1.2, 6), steel, { p: [s * 1.26, -1.2, -1.25] }, false));
    gate.add(mesh(rbx(0.55, 0.05, 0.36, 0.015, 1), steel, { p: [s * 0.85, -2.65, -1.3] }));
    gate.add(mesh(box(0.04, 0.5, 0.04), d, { p: [s * 0.85, -2.4, -1.12] }, false));
    // pistoni idraulici del portellone
    gate.add(mesh(cyl(0.06, 0.06, 0.8, 8), green, { p: [s * 1.27, -0.6, -0.25], r: [-0.4, 0, 0] }));
    gate.add(mesh(cyl(0.03, 0.03, 0.6, 6), steel, { p: [s * 1.27, -1.15, -0.0], r: [-0.4, 0, 0] }, false));
  }
  const rb = [beacon(0xff8a1a, 0.1), beacon(0xff8a1a, 0.1)];
  rb[0].g.position.set(-1.05, 0.0, -1.1);
  rb[1].g.position.set(1.05, 0.0, -1.1);
  for (const b of rb) gate.add(b.g);
  // alzacassonetti a pettine
  const lifters: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const L = group([], { p: [s * 0.55, -2.1, -1.4] });
    gate.add(L);
    L.add(mesh(cyl(0.06, 0.06, 0.2, 10), d, { r: [0, 0, PI / 2] }));
    L.add(mesh(rbx(0.12, 0.6, 0.1, 0.03, 1), grey, { p: [0, -0.3, -0.04] }));
    L.add(mesh(rbx(0.55, 0.22, 0.08, 0.03, 1), steel, { p: [0, -0.6, -0.1] }));
    for (let i = 0; i < 4; i++) L.add(mesh(box(0.06, 0.12, 0.05), d, { p: [-0.18 + i * 0.12, -0.48, -0.14] }, false));
    lifters.push(L);
  }
  // serbatoio, batteria, protezioni laterali
  body.add(mesh(cyl(0.3, 0.3, 0.9, 16), steel, { p: [-0.95, 0.75, 1.6], r: [PI / 2, 0, 0] }));
  for (const z of [1.3, 1.9]) body.add(mesh(torus(0.305, 0.015, 4, 16), d, { p: [-0.95, 0.75, z] }, false));
  body.add(mesh(rbx(0.5, 0.5, 0.7, 0.04, 1), d, { p: [0.95, 0.75, 1.6] }));
  for (const s of [-1, 1]) for (const y of [0.55, 0.85]) body.add(mesh(rbx(0.04, 0.08, 1.4, 0.01, 1), grey, { p: [s * 1.17, y, 0.5] }, false));
  // ruote: anteriore + tandem posteriore gemellato
  const wheels: THREE.Object3D[] = [];
  for (const [z, w] of [[3.0, 0.36], [-0.8, 0.5], [-2.0, 0.5]] as const)
    for (const s of [-1, 1]) {
      const wh = wheel(0.52, w, { tire: 0x26262a, rim: 0xe8e8ec, hub: 0x2f9d55, bolts: 6, seg: 14, side: s });
      wh.g.position.set(s * (1.2 - w / 2), 0.52, z);
      g.add(wh.g);
      wheels.push(wh.spin);
    }
  for (const s of [-1, 1]) {
    body.add(mesh(rbx(0.6, 0.08, 2.4, 0.03, 1), d, { p: [s * 0.95, 1.1, -1.4] }));
    body.add(mesh(box(0.5, 0.45, 0.02), mat(0x16161a), { p: [s * 0.95, 0.5, -2.65] }, false));
  }
  const nozzle = nozzleAt(gate, [0, -1.7, -1.35], [0, PI, 0]);
  let roll = 0, ph = 0;
  return {
    group: g,
    nozzle,
    anim(t, dt, s) {
      roll += (dt * s.speed) / 0.52;
      for (const w of wheels) w.rotation.x = roll;
      const on = s.sucking || s.speed > 0.1;
      beacons[0].set(on ? Math.max(0, Math.sin(t * 8)) : 0.08, t);
      beacons[1].set(on ? Math.max(0, Math.sin(t * 8 + PI)) : 0.08, t + 0.3);
      rb[0].set(on ? Math.max(0, Math.sin(t * 8 + PI / 2)) : 0.08, t + 0.6);
      rb[1].set(on ? Math.max(0, Math.sin(t * 8 - PI / 2)) : 0.08, t + 0.9);
      // ciclo dell'alzacassonetti: su, svuota, giù
      if (s.sucking) ph = (ph + dt / 3.2) % 1;
      else ph = damp(ph, 0, 3, dt);
      const lift = ph < 0.45 ? sstep(ph / 0.45) : ph < 0.6 ? 1 : 1 - sstep((ph - 0.6) / 0.4);
      for (const L of lifters) L.rotation.x = lift * 2.7 + (ph > 0.45 && ph < 0.6 ? Math.sin(t * 40) * 0.05 : 0);
      body.position.y = s.sucking ? Math.sin(t * 35) * 0.008 : Math.sin(t * 20) * 0.003;
    },
  };
}

// ---------- Ruspa: pala gommata ----------
function makeRuspa(): RobotModel {
  const g = new THREE.Group();
  const Y = mat(0xf5b80a, { rough: 0.4 }), d = dark(), steel = metal(0xc8ccd4, 0.25), chromeM = metal(0xeef0f4, 0.12), gl = glass(0xa8d8f0, 0.32), black = mat(0x1a1a1e, { rough: 0.7 });
  const body = new THREE.Group();
  g.add(body);
  // telaio posteriore e cofano
  body.add(mesh(rbx(1.4, 0.6, 4.0, 0.08, 1), d, { p: [0, 0.85, -0.7] }));
  body.add(mesh(rbx(1.7, 1.05, 2.0, 0.18, 2), Y, { p: [0, 1.6, -1.7] }));
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) body.add(mesh(box(0.02, 0.05, 0.9), black, { p: [s * 0.855, 1.35 + i * 0.09, -1.85] }, false));
  // contrappeso con griglia
  body.add(mesh(rbx(1.9, 0.95, 0.45, 0.14, 2), Y, { p: [0, 1.1, -2.85] }));
  body.add(mesh(rbx(1.3, 0.55, 0.04, 0.03, 1), black, { p: [0, 1.25, -3.08] }));
  for (let i = 0; i < 6; i++) body.add(mesh(box(1.25, 0.03, 0.03), d, { p: [0, 1.02 + i * 0.09, -3.1] }, false));
  for (const s of [-1, 1]) {
    body.add(mesh(rbx(0.16, 0.22, 0.04, 0.03, 1), mat(0xe02020, { emissive: 0xb01010, emissiveIntensity: 0.6 }), { p: [s * 0.78, 1.35, -3.08] }, false));
    body.add(mesh(rbx(0.16, 0.1, 0.04, 0.02, 1), mat(0xffa020, { emissive: 0xff8a00, emissiveIntensity: 0.5 }), { p: [s * 0.78, 1.18, -3.08] }, false));
  }
  body.add(decal('rs-model', 256, 96, labelDraw('966-B', { fg: '#1c1c1c', size: 0.7 }), 0.6, 0.22, { p: [0, 1.85, -3.076], r: [0, PI, 0] }));
  body.add(wrapDecal('rs-haz', 512, 48, hazardDraw('#f5b80a', '#1c1c1c', 16), 0.96, 0.96, 0.12, 0.01, {}));
  // scarico con sportellino + prefiltro
  body.add(mesh(cyl(0.075, 0.075, 0.75, 10), chromeM, { p: [0.45, 2.4, -1.5] }));
  const flap = group([mesh(cyl(0.085, 0.085, 0.015, 10), d, { p: [0, 0, 0.08] })], { p: [0.45, 2.78, -1.58] });
  body.add(flap);
  body.add(mesh(cyl(0.13, 0.13, 0.3, 12), d, { p: [-0.45, 2.25, -1.1] }));
  body.add(mesh(cyl(0.14, 0.11, 0.14, 12), glass(0xd0c090, 0.6), { p: [-0.45, 2.45, -1.1] }, false));
  body.add(mesh(cyl(0.15, 0.15, 0.04, 12), d, { p: [-0.45, 2.54, -1.1] }, false));
  // cabina ROPS
  const cab = group([], { p: [0, 2.1, -0.1] });
  body.add(cab);
  cab.add(mesh(rbx(1.5, 0.5, 1.4, 0.1, 1), Y, { p: [0, 0.0, 0] }));
  cab.add(mesh(rbx(1.6, 0.12, 1.5, 0.05, 1), Y, { p: [0, 1.45, 0] }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cab.add(mesh(rbx(0.08, 1.2, 0.08, 0.02, 1), d, { p: [sx * 0.71, 0.82, sz * 0.66] }));
  cab.add(mesh(box(1.34, 1.1, 0.02), gl, { p: [0, 0.82, 0.68] }, false));
  cab.add(mesh(box(1.34, 1.0, 0.02), gl, { p: [0, 0.82, -0.68] }, false));
  for (const s of [-1, 1]) cab.add(mesh(box(0.02, 1.1, 1.25), gl, { p: [s * 0.71, 0.82, 0] }, false));
  cab.add(mesh(rbx(0.6, 0.15, 0.55, 0.05, 1), mat(0x30323a, { rough: 0.9 }), { p: [0, 0.38, -0.15] }));
  cab.add(mesh(rbx(0.6, 0.6, 0.12, 0.05, 1), mat(0x30323a, { rough: 0.9 }), { p: [0, 0.7, -0.42] }));
  cab.add(mesh(cyl(0.015, 0.015, 0.25, 6), d, { p: [0.35, 0.45, 0.1] }, false));
  cab.add(mesh(sphere(0.035, 8, 6), mat(0xe02020), { p: [0.35, 0.58, 0.1] }, false));
  const bcn = beacon(0xff8a1a, 0.1);
  bcn.g.position.set(0.5, 1.51, -0.5);
  cab.add(bcn.g);
  for (const s of [-1, 1]) {
    const h = headlight(0.07, undefined, 0x2a2a30);
    h.position.set(s * 0.55, 1.42, 0.76);
    cab.add(h);
    const h2 = headlight(0.06, undefined, 0x2a2a30);
    h2.position.set(s * 0.55, 1.42, -0.76);
    h2.rotation.y = PI;
    cab.add(h2);
    cab.add(mesh(rbx(0.03, 0.04, 0.15, 0.01, 1), steel, { p: [s * 0.74, 0.7, 0.2] }, false));
  }
  // scaletta e corrimano a sinistra
  for (let i = 0; i < 4; i++) body.add(mesh(rbx(0.3, 0.035, 0.22, 0.01, 1), steel, { p: [0.95, 0.45 + i * 0.4, -0.45] }, false));
  for (const z of [-0.56, -0.34]) body.add(mesh(cyl(0.015, 0.015, 1.6, 6), d, { p: [1.1, 1.05, z] }, false));
  body.add(mesh(cable([[0.98, 1.8, -0.7], [1.0, 2.4, -0.7], [0.95, 2.9, -0.5], [0.85, 3.1, -0.2]], 0.018, 10, 5), Y, {}, false));
  // parafanghi
  for (const s of [-1, 1]) {
    body.add(mesh(rbx(0.66, 0.08, 1.5, 0.03, 1), Y, { p: [s * 1.03, 1.62, -1.6] }));
    body.add(mesh(rbx(0.66, 0.08, 0.9, 0.03, 1), Y, { p: [s * 1.03, 1.62, 1.1], r: [0.12, 0, 0] }));
  }
  // snodo + telaio anteriore
  body.add(mesh(cyl(0.22, 0.22, 0.5, 12), d, { p: [0, 1.0, 0.55] }));
  body.add(mesh(rbx(1.0, 0.75, 1.5, 0.1, 1), Y, { p: [0, 1.1, 1.15] }));
  for (const s of [-1, 1]) {
    const h = headlight(0.08, undefined, 0x2a2a30);
    h.position.set(s * 0.4, 1.45, 1.92);
    body.add(h);
  }
  // bracci di sollevamento
  const PIV: [number, number, number] = [0, 1.95, 0.8];
  const arms = group([], { p: PIV });
  body.add(arms);
  const AL = 2.4;
  for (const s of [-1, 1]) {
    arms.add(mesh(rbx(0.2, 0.36, AL + 0.3, 0.06, 1), Y, { p: [s * 0.62, 0, AL / 2] }));
    arms.add(mesh(cyl(0.11, 0.11, 0.26, 12), d, { p: [s * 0.62, 0, 0], r: [0, 0, PI / 2] }, false));
    arms.add(boltRing(1, 0, 0.03, steel, { p: [s * 0.76, 0, 0] }));
    // cilindro di sollevamento (sotto il braccio)
    arms.add(mesh(cyl(0.09, 0.09, 0.9, 10), Y, { p: [s * 0.62, -0.35, 0.35], r: [PI / 2 + 0.45, 0, 0] }));
    arms.add(mesh(cyl(0.045, 0.045, 0.8, 8), chromeM, { p: [s * 0.62, -0.2, 0.95], r: [PI / 2 + 0.45, 0, 0] }, false));
  }
  arms.add(mesh(cyl(0.12, 0.12, 1.1, 12), Y, { p: [0, 0, AL * 0.55], r: [0, 0, PI / 2] }));
  arms.add(mesh(rbx(0.22, 0.5, 0.2, 0.05, 1), Y, { p: [0, 0.25, AL * 0.55] }));
  arms.add(mesh(cyl(0.05, 0.05, 1.0, 8), chromeM, { p: [0, 0.4, AL * 0.55 - 0.5], r: [PI / 2 + 0.1, 0, 0] }, false));
  // benna
  const bucket = group([], { p: [0, 0, AL] });
  arms.add(bucket);
  const sh = new THREE.Shape();
  const O: [number, number][] = [[-0.12, 0.55], [-0.28, 0.2], [-0.28, -0.25], [-0.15, -0.5], [0.12, -0.64], [1.2, -0.64]];
  const I: [number, number][] = [[1.2, -0.56], [0.15, -0.56], [-0.08, -0.44], [-0.2, -0.22], [-0.2, 0.18], [-0.06, 0.5]];
  sh.moveTo(...O[0]);
  for (const p of [...O.slice(1), ...I]) sh.lineTo(...p);
  sh.closePath();
  const BW = 2.5;
  bucket.add(mesh(extrude(sh, BW, 0.02), Y, { p: [BW / 2, 0, 0], r: [0, -PI / 2, 0] }));
  const side = new THREE.Shape();
  side.moveTo(...O[0]);
  for (const p of O.slice(1)) side.lineTo(...p);
  side.lineTo(0.95, -0.35);
  side.lineTo(0.2, 0.42);
  side.closePath();
  for (const s of [-1, 1]) bucket.add(mesh(extrude(side, 0.05, 0.01), Y, { p: [s * (BW / 2) + (s > 0 ? 0 : 0.05), 0, 0], r: [0, -PI / 2, 0] }));
  bucket.add(mesh(box(BW, 0.05, 0.14), steel, { p: [0, -0.62, 1.16] }));
  for (let i = 0; i < 8; i++) bucket.add(mesh(cone(0.09, 0.32, 4), steel, { p: [-BW / 2 + 0.16 + (i * (BW - 0.32)) / 7, -0.62, 1.32], r: [PI / 2, PI / 4, 0], s: [1, 1, 0.45] }, false));
  bucket.add(mesh(rbx(BW, 0.1, 0.14, 0.03, 1), Y, { p: [0, 0.55, -0.1] }));
  for (let i = 0; i < 3; i++) bucket.add(mesh(box(0.08, 0.06, 0.9), d, { p: [-0.8 + i * 0.8, -0.66, 0.6] }, false));
  bucket.add(decal('rs-haz2', 512, 48, hazardDraw('#f5b80a', '#1c1c1c', 18), BW * 0.9, 0.1, { p: [0, 0.55, -0.172], r: [0, PI, 0] }));
  // ruote giganti a tasselli
  const wheels: THREE.Object3D[] = [];
  for (const z of [1.1, -1.6])
    for (const s of [-1, 1]) {
      const w = wheel(0.78, 0.62, { tire: 0x232326, rim: 0xf5b80a, hub: 0x3a3a40, lugs: 13, bolts: 8, seg: 18, side: s, rimR: 0.55 });
      w.g.position.set(s * 1.03, 0.78, z);
      g.add(w.g);
      wheels.push(w.spin);
    }
  const nozzle = nozzleAt(bucket, [0, -0.5, 1.3]);
  let roll = 0, ph = 0, armA = 0.6, curl = 0;
  return {
    group: g,
    nozzle,
    anim(t, dt, s) {
      roll += (dt * s.speed) / 0.78;
      for (const w of wheels) w.rotation.x = roll;
      if (s.sucking) ph = (ph + dt / 4) % 1;
      // braccio: giù a raccogliere, su a mostrare il bottino, giù
      const up = s.sucking ? (ph < 0.35 ? 0 : ph < 0.6 ? sstep((ph - 0.35) / 0.25) : ph < 0.8 ? 1 : 1 - sstep((ph - 0.8) / 0.2)) : 0.08;
      armA = damp(armA, 0.62 - up * 1.1, 6, dt);
      curl = damp(curl, s.sucking ? (ph < 0.35 ? 0.0 : -0.5 * up) : -0.1, 6, dt);
      arms.rotation.x = armA;
      bucket.rotation.x = -armA + curl;
      bcn.set(Math.max(0, Math.sin(t * 7)), t);
      flap.rotation.x = -(s.sucking ? 0.6 + Math.abs(Math.sin(t * 25)) * 0.5 : 0.1 + Math.abs(Math.sin(t * 9)) * 0.15);
      body.position.y = Math.sin(t * (s.sucking ? 40 : 22)) * (s.sucking ? 0.01 : 0.004);
    },
  };
}

// ---------- Sciame di droni ----------
function makeDroni(): RobotModel {
  const g = new THREE.Group();
  const shellM = mat(0xffb21a, { rough: 0.35 }), d = dark(), white = mat(0xf2f2f2, { rough: 0.4 }), propM = mat(0x2a2a30, { rough: 0.5, transparent: true, opacity: 0.85 }), hoseM = mat(0x8a8d96, { rough: 0.6 }), steel = metal(0xc8ccd4, 0.25);
  const red = ownGlow(0xff3030, 2), green = ownGlow(0x30ff60, 2);
  const hose = ribbedTube([[0, -0.05, 0], [0.03, -0.4, 0.02], [-0.02, -0.75, 0], [0, -1.0, 0]], 0.035, 0.14, 0.22, 5);
  const OFFS: [number, number, number][] = [[0, 0.4, 0], [1.6, 0.1, 0.9], [-1.6, 0.0, 0.9], [1.5, -0.2, -1.0], [-1.5, 0.2, -1.0], [0, -0.1, 1.9]];
  type Drone = { g: THREE.Group; props: THREE.Object3D[]; hang: THREE.Group; ph: number; base: [number, number, number] };
  const drones: Drone[] = [];
  OFFS.forEach((o, k) => {
    const dg = group([], { p: o });
    g.add(dg);
    // guscio
    dg.add(mesh(sphere(0.2, 12, 8), shellM, { s: [1, 0.45, 1.25] }));
    dg.add(mesh(cyl(0.17, 0.15, 0.06, 14), d, { p: [0, -0.05, 0] }));
    dg.add(mesh(sphere(0.06, 8, 5), glass(0x203040, 0.8), { p: [0, 0.02, 0.22], s: [1.3, 0.8, 0.6] }, false));
    dg.add(mesh(sphere(0.035, 6, 4), d, { p: [0, -0.1, 0.17] }, false));
    dg.add(mesh(cyl(0.012, 0.012, 0.004, 8), ownGlow(0x30c0ff, 2), { p: [0, 0.092, 0] }, false));
    dg.add(decal('dr-num', 64, 64, labelDraw(String(k + 1), { fg: '#1c1c1c', size: 0.8 }), 0.07, 0.07, { p: [0, 0.091, -0.08], r: [-PI / 2, 0, 0] }));
    const props: THREE.Object3D[] = [];
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2, x = Math.sin(a) * 0.36, z = Math.cos(a) * 0.36;
      dg.add(mesh(box(0.035, 0.03, 0.34), d, { p: [x / 2, 0, z / 2], r: [0, a, 0] }, false));
      dg.add(mesh(cyl(0.035, 0.04, 0.07, 8), white, { p: [x, 0.02, z] }, false));
      dg.add(mesh(torus(0.17, 0.008, 3, 10), d, { p: [x, 0.04, z], r: [PI / 2, 0, 0] }, false));
      dg.add(mesh(box(0.03, 0.02, 0.03), z > 0 ? (x > 0 ? green : red) : white, { p: [x * 1.05, -0.02, z * 1.05] }, false));
      const p = group([mesh(box(0.3, 0.006, 0.035), propM, {}, false), mesh(cyl(0.015, 0.015, 0.02, 6), white, {}, false)], { p: [x, 0.065, z] });
      dg.add(p);
      props.push(p);
    }
    // tubo che penzola + ugellino
    const hang = group([], { p: [0, -0.06, 0] });
    dg.add(hang);
    hang.add(mesh(hose, hoseM, {}, false));
    hang.add(mesh(lathe([[0.03, 0], [0.05, -0.05], [0.1, -0.13], [0.1, -0.15]], 12), mat(0xffb21a, { side: THREE.DoubleSide }), { p: [0, -1.0, 0] }, false));
    hang.add(mesh(torus(0.1, 0.008, 4, 14), steel, { p: [0, -1.15, 0], r: [PI / 2, 0, 0] }, false));
    drones.push({ g: dg, props, hang, ph: k * 1.37, base: o });
  });
  const nozzle = nozzleAt(g, [0, -1.2, 0.4], [PI / 2, 0, 0]);
  return {
    group: g,
    nozzle,
    hover: 6,
    anim(t, dt, s) {
      for (const dr of drones) {
        const tt = t + dr.ph;
        dr.g.position.set(dr.base[0] + Math.sin(tt * 0.7) * 0.12, dr.base[1] + Math.sin(tt * 1.6) * 0.12, dr.base[2] + Math.cos(tt * 0.9) * 0.12);
        dr.g.rotation.x = 0.06 * Math.min(1, s.speed / 5) + Math.sin(tt * 1.1) * 0.04;
        dr.g.rotation.z = Math.sin(tt * 1.3) * 0.05;
        dr.g.rotation.y = Math.sin(tt * 0.3) * 0.3;
        dr.props.forEach((p, i) => (p.rotation.y = tt * (i % 2 ? 60 : -60)));
        dr.hang.rotation.x = -dr.g.rotation.x * 2 + Math.sin(tt * 2.1) * 0.06;
        dr.hang.rotation.z = -dr.g.rotation.z * 2 + Math.sin(tt * 1.7) * 0.06;
        dr.hang.scale.y = s.sucking ? 1 + 0.03 * Math.sin(tt * 18) : 1;
      }
      red.emissiveIntensity = green.emissiveIntensity = (t % 1) < 0.5 ? 2.5 : 0.6;
    },
  };
}

// ---------- Dirigibile aspirante ----------
function makeDirigibile(): RobotModel {
  const g = new THREE.Group();
  const white = mat(0xf4f2ec, { rough: 0.5 }), teal = mat(0x2ab0b0, { rough: 0.45 }), d = dark(), steel = metal(0xc8ccd4, 0.3), orange = mat(0xff7a1a, { rough: 0.45 }), gl = glass(0x9ad0f0, 0.5);
  const L = 10, R = 3.2;
  const env = (z: number) => {
    const u = z / L; // -1 coda .. 1 muso
    const k = u > 0 ? Math.pow(1 - Math.pow(u, 2.4), 0.5) : Math.pow(1 - Math.pow(-u, 1.8), 0.62);
    return Math.max(0.0001, R * k);
  };
  const profile = (z0: number, z1: number, n: number, s = 1): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const z = z0 + ((z1 - z0) * i) / n;
      out.push([env(z) * s, z]);
    }
    return out;
  };
  const envM = (p: [number, number][], m: THREE.Material, seg = 32) => mesh(new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), seg), m, { r: [PI / 2, 0, 0] });
  const ship = new THREE.Group();
  g.add(ship);
  ship.add(envM(profile(-L, -6.5, 5), teal));
  ship.add(envM(profile(-6.5, 7.6, 12), white));
  ship.add(envM(profile(7.6, L, 5), teal));
  // fasce scritte sui fianchi (porzione dell'involucro, un filo più grande)
  for (const s of [-1, 1]) {
    const draw = (c: CanvasRenderingContext2D, w: number, h: number) => {
      c.translate(w / 2, h / 2);
      c.rotate((s > 0 ? 1 : -1) * (PI / 2));
      c.fillStyle = '#2ab0b0';
      c.fillRect(-h / 2, -w * 0.48, h, w * 0.1);
      c.fillRect(-h / 2, w * 0.38, h, w * 0.1);
      c.fillStyle = '#1c3a4a';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `900 ${w * 0.5}px "Arial Black", Arial, sans-serif`;
      c.fillText('TRASH-ME', 0, 0);
    };
    const band = new THREE.LatheGeometry(profile(-5.5, 6.5, 12, 1.006).map(([x, y]) => new THREE.Vector2(x, y)), 6, s > 0 ? PI / 2 - 0.42 : -PI / 2 - 0.42, 0.84);
    const m = new THREE.Mesh(band, decal('db-band' + s, 256, 1024, draw, 1, 1).material);
    m.rotation.x = PI / 2;
    ship.add(m);
  }
  // stecche del muso + gancio d'ormeggio
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    const pts: [number, number, number][] = [];
    for (let j = 0; j <= 6; j++) {
      const z = 8.2 + j * 0.3;
      const r = env(z) * 1.01;
      pts.push([Math.cos(a) * r, Math.sin(a) * r, z]);
    }
    ship.add(mesh(cable(pts, 0.05, 8, 4), d, {}, false));
  }
  ship.add(mesh(cone(0.25, 0.4, 10), steel, { p: [0, 0, L + 0.05], r: [PI / 2, 0, 0] }, false));
  // impennaggi a croce con timoni
  const fins: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2;
    const fin = group([], { r: [0, 0, a] });
    ship.add(fin);
    const sh = new THREE.Shape();
    sh.moveTo(-9.0, 0.9);
    sh.lineTo(-6.3, 0.9);
    sh.lineTo(-8.0, 3.6);
    sh.lineTo(-9.0, 3.6);
    sh.closePath();
    // la forma è nel piano XY: X = lungo lo scafo; la porto su Z
    const fm = mesh(extrude(sh, 0.12, 0.04), white, { p: [-0.06, 0, 0], r: [0, PI / 2, 0] });
    fm.rotation.set(0, -PI / 2, 0);
    fm.position.set(0.06, 0, 0);
    fin.add(fm);
    const rud = group([mesh(rbx(0.1, 2.6, 0.9, 0.04, 1), orange, { p: [0, 0, -0.45] })], { p: [0, 2.25, -9.0] });
    fin.add(rud);
    fin.add(mesh(sphere(0.1, 8, 6), i === 1 ? ownGlow(0x30ff60, 3) : i === 3 ? ownGlow(0xff3030, 3) : ownGlow(0xffffff, 2), { p: [0, 3.65, -8.7] }, false));
    fins.push(rud);
  }
  // gondola
  const gon = group([], { p: [0, -R - 0.55, 0.6] });
  ship.add(gon);
  gon.add(mesh(rbx(1.7, 1.2, 4.2, 0.45, 2), white, {}));
  gon.add(mesh(rbx(1.72, 0.18, 4.22, 0.08, 1), teal, { p: [0, -0.35, 0] }));
  gon.add(mesh(sphere(0.85, 16, 10), white, { p: [0, 0, 2.0], s: [1, 0.7, 0.8] }));
  gon.add(mesh(sphere(0.86, 16, 10, ), gl, { p: [0, 0.1, 2.05], s: [0.95, 0.5, 0.78] }, false));
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) gon.add(mesh(rbx(0.04, 0.35, 0.45, 0.1, 1), mat(0x9ad0f0, { emissive: 0xffe0a0, emissiveIntensity: 0.25, rough: 0.15 }), { p: [s * 0.86, 0.15, -1.5 + i * 0.7] }, false));
  for (const z of [-1.4, 1.4]) for (const s of [-1, 1]) gon.add(mesh(cyl(0.04, 0.04, 0.9, 6), steel, { p: [s * 0.6, 0.85, z], r: [0, 0, s * 0.3] }, false));
  // motori con eliche
  const props: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    gon.add(mesh(rbx(1.4, 0.14, 0.4, 0.05, 1), white, { p: [s * 1.4, 0.1, -0.6] }));
    const pod = group([], { p: [s * 2.2, 0.1, -0.6] });
    gon.add(pod);
    pod.add(mesh(capsule2(0.35, 1.2), white, { r: [PI / 2, 0, 0] }));
    pod.add(mesh(torus(0.36, 0.04, 5, 18), teal, { p: [0, 0, -0.3] }, false));
    for (let i = 0; i < 4; i++) pod.add(mesh(box(0.02, 0.08, 0.5), d, { p: [Math.cos(i * 0.4 - 0.6) * 0.36, Math.sin(i * 0.4 - 0.6) * 0.36, 0.1] }, false));
    pod.add(mesh(cone(0.16, 0.3, 12), orange, { p: [0, 0, -1.05], r: [-PI / 2, 0, 0] }, false));
    const pr = group([], { p: [0, 0, -1.0] });
    pod.add(pr);
    for (let k = 0; k < 3; k++) pr.add(group([mesh(box(0.14, 0.85, 0.03), d, { p: [0, 0.45, 0], r: [0, 0.4, 0] }, false)], { r: [0, 0, (k * 2 * PI) / 3] }));
    pr.add(mesh(torus(0.9, 0.03, 4, 24), mat(0xffffff, { transparent: true, opacity: 0.25 }), {}, false));
    props.push(pr);
  }
  // tubo aspirante che penzola
  const hang = group([], { p: [0, -0.6, 0.3] });
  gon.add(hang);
  hang.add(mesh(cyl(0.4, 0.45, 0.4, 14), d, { p: [0, -0.1, 0] }));
  hang.add(mesh(ribbedTube([[0, -0.2, 0], [0.2, -5, -0.3], [-0.3, -10, -0.6], [0.2, -15, -0.6], [0, -19, -0.3]], 0.22, 1.0, 0.18, 8), mat(0x8a8d96, { rough: 0.6 })));
  const bell = group([], { p: [0, -19, -0.3] });
  hang.add(bell);
  bell.add(mesh(lathe([[0.25, 0.2], [0.3, 0], [0.7, -0.6], [1.2, -1.0], [1.25, -1.1]], 20), mat(0xff7a1a, { rough: 0.45, side: THREE.DoubleSide }), {}, false));
  const ringM = ownGlow(0x5ae0ff, 0.3, 0x2a3a44);
  bell.add(mesh(torus(1.22, 0.06, 6, 28), ringM, { p: [0, -1.1, 0], r: [PI / 2, 0, 0] }, false));
  bell.add(boltRing(10, 0.32, 0.05, steel, { p: [0, 0.05, 0] }));
  const nozzle = nozzleAt(bell, [0, -1.1, 0], [PI / 2, 0, 0]);
  let pa = 0;
  return {
    group: g,
    nozzle,
    hover: 25,
    anim(t, dt, s) {
      pa += dt * (8 + s.speed * 2);
      for (const p of props) p.rotation.z = pa;
      ship.rotation.z = Math.sin(t * 0.4) * 0.02;
      ship.rotation.x = Math.sin(t * 0.3) * 0.015;
      ship.position.y = Math.sin(t * 0.5) * 0.3;
      for (const f of fins) f.rotation.x = Math.sin(t * 0.6) * 0.15;
      hang.rotation.x = Math.sin(t * 0.45) * 0.04 - Math.min(0.15, s.speed * 0.02);
      hang.rotation.z = Math.sin(t * 0.37) * 0.04;
      ringM.emissiveIntensity = s.sucking ? 3 + Math.sin(t * 9) : 0.3;
      bell.scale.setScalar(s.sucking ? 1 + Math.sin(t * 12) * 0.02 : 1);
    },
  };
}
/** Capsula lungo Y (gondole dei motori). */
function capsule2(r: number, len: number) {
  return new THREE.CapsuleGeometry(r, len, 3, 10);
}
