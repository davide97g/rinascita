// Bidino: il robottino-secchio. Corpo a secchio giallo senape ammaccato, un grande occhio-lampada ambra,
// due braccine snodate a pinza, una sola ruota a palla, antenna con la lucina rossa.
// Unità metri (alto ~0,9 m), origine al centro della base, fronte +Z. Internamente è disegnato in "unità vecchie"
// (quelle di src/old/world.ts) dentro un gruppo scalato S.
import { THREE, PI, mat, metal, glass, mesh, group, rbox, cyl, sphere, torus, lathe } from './kit';
import { ownGlow, wrapDecal, recycleDraw, labelDraw, helix, boltRing, decal } from './tools';

export type BidinoState = { speed: number; sucking: boolean; riding: boolean };
export type BidinoModel = {
  group: THREE.Group;
  /** Punto dove si aggancia l'attrezzo: davanti a destra, all'altezza del braccio. +Z avanti, scala 1. */
  hand: THREE.Object3D;
  body: THREE.Object3D;
  /** Punto del cappello (src/models/accessories.ts): in cima al coperchio, y in su, scala 1 (metri). */
  head: THREE.Object3D;
  anim(t: number, dt: number, s: BidinoState): void;
};

const S = 0.5;
const YELLOW = 0xe9b13a, YELLOW_D = 0xc8902c;
const BODY_Y = 0.46; // perno del corpo sopra la forcella (unità vecchie)
const BUCKET_H = 0.82;
const rAt = (y: number) => 0.38 + 0.12 * (y / BUCKET_H); // raggio del secchio alla quota y

/** Secchio: profilo ruotato con un'ammaccatura spinta dentro. */
function bucketGeo(): THREE.BufferGeometry {
  const prof: [number, number][] = [[0.0001, 0], [0.33, 0], [0.37, 0.012]];
  for (let i = 1; i <= 10; i++) {
    const y = (i / 10) * BUCKET_H;
    prof.push([rAt(y) + Math.sin((i / 10) * PI) * 0.008, y]);
  }
  const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 40);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const dent = new THREE.Vector3(Math.sin(0.75) * 0.47, 0.6, Math.cos(0.75) * 0.47);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const d = v.distanceTo(dent);
    if (d < 0.14) {
      const k = Math.cos((d / 0.14) * (PI / 2)) ** 2 * 0.045;
      const n = new THREE.Vector3(v.x, 0, v.z).normalize();
      v.addScaledVector(n, -k);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

export function makeBidino(): BidinoModel {
  const g = new THREE.Group();
  const root = group([], { s: S });
  g.add(root);
  const yellow = mat(YELLOW, { rough: 0.45 }), yellowD = mat(YELLOW_D, { rough: 0.5 });
  const steel = metal(0xb8b2a4, 0.35), chrome = metal(0xe6e2d8, 0.2), dark = mat(0x2a2630, { rough: 0.6 }), rubber = mat(0x26232b, { rough: 0.9 });

  // ---------- ruota a palla + forcella ----------
  const base = new THREE.Group();
  root.add(base);
  const wheelG = group([], { p: [0, 0.2, 0] });
  base.add(wheelG);
  wheelG.add(mesh(sphere(0.2, 16, 12), rubber));
  wheelG.add(mesh(torus(0.196, 0.03, 6, 24), rubber, { r: [0, PI / 2, 0] }));
  for (const k of [-1, 1]) wheelG.add(mesh(torus(0.18, 0.012, 4, 20), mat(0x3a3640, { rough: 0.9 }), { p: [k * 0.075, 0, 0], r: [0, PI / 2, 0] }, false));
  for (const k of [-1, 1]) {
    wheelG.add(mesh(cyl(0.085, 0.085, 0.03, 16), yellowD, { p: [k * 0.19, 0, 0], r: [0, 0, PI / 2] }));
    wheelG.add(boltRing(5, 0.055, 0.012, chrome, { p: [k * 0.207, 0, 0] }, 0, 'x'));
    wheelG.add(mesh(sphere(0.025, 8, 6), chrome, { p: [k * 0.207, 0, 0] }, false));
  }
  // forcella a U
  base.add(mesh(rbox(0.56, 0.05, 0.16, 0.02, 2), steel, { p: [0, 0.43, 0] }));
  for (const k of [-1, 1]) {
    base.add(mesh(rbox(0.04, 0.27, 0.11, 0.015, 1), steel, { p: [k * 0.255, 0.3, 0] }));
    base.add(mesh(cyl(0.04, 0.04, 0.03, 12), dark, { p: [k * 0.275, 0.2, 0], r: [0, 0, PI / 2] }));
    base.add(mesh(cyl(0.015, 0.015, 0.04, 6), chrome, { p: [k * 0.295, 0.2, 0], r: [0, 0, PI / 2] }, false));
  }
  // molla di sospensione + paraspruzzi
  base.add(mesh(helix(0.07, 0.06, 3, 0.012), chrome, { p: [0, 0.43, 0] }, false));
  base.add(mesh(torus(0.23, 0.02, 6, 20, PI), yellowD, { p: [0, 0.2, 0], r: [0, PI / 2, 0], s: [1, 1, 1] }, false));

  // ---------- corpo (si piega in avanti) ----------
  const body = group([], { p: [0, BODY_Y, 0] });
  root.add(body);
  const shake = new THREE.Group();
  body.add(shake);
  shake.add(mesh(bucketGeo(), yellow));
  // costole del secchio
  for (const y of [0.16, 0.7]) shake.add(mesh(torus(rAt(y) + 0.004, 0.018, 5, 32), yellow, { p: [0, y, 0], r: [PI / 2, 0, 0] }, false));
  // fondo scuro
  shake.add(mesh(cyl(0.34, 0.3, 0.05, 24), dark, { p: [0, -0.005, 0] }));
  // bordo arrotolato + coperchio a cupola
  shake.add(mesh(torus(rAt(BUCKET_H) + 0.01, 0.035, 6, 36), yellowD, { p: [0, BUCKET_H, 0], r: [PI / 2, 0, 0] }));
  shake.add(mesh(lathe([[0.49, 0.0], [0.42, 0.03], [0.28, 0.075], [0.12, 0.105], [0.0001, 0.11]], 36), yellowD, { p: [0, BUCKET_H, 0] }));
  shake.add(mesh(cyl(0.1, 0.11, 0.03, 20), steel, { p: [0, BUCKET_H + 0.115, 0] }));
  shake.add(boltRing(6, 0.075, 0.012, chrome, { p: [0, BUCKET_H + 0.13, 0] }, 0.3));
  // rivetti
  shake.add(boltRing(16, rAt(0.77) + 0.004, 0.014, chrome, { p: [0, 0.77, 0] }, 0.1));
  shake.add(boltRing(14, rAt(0.08) + 0.004, 0.014, chrome, { p: [0, 0.08, 0] }, 0.1));

  // manico del secchio (ribaltato all'indietro)
  const handle = group([], { p: [0, 0.74, 0] });
  shake.add(handle);
  for (const k of [-1, 1]) {
    shake.add(mesh(cyl(0.045, 0.045, 0.03, 12), yellowD, { p: [k * (rAt(0.74) + 0.012), 0.74, 0], r: [0, 0, PI / 2] }));
    shake.add(mesh(sphere(0.016, 8, 6), chrome, { p: [k * (rAt(0.74) + 0.03), 0.74, 0] }, false));
  }
  const bail = group([], { r: [-1.05, 0, 0] });
  handle.add(bail);
  bail.add(mesh(torus(rAt(0.74) + 0.03, 0.012, 6, 32, PI), chrome, {}, false));
  bail.add(mesh(cyl(0.03, 0.03, 0.2, 10), mat(0xa0683a, { rough: 0.7 }), { p: [0, rAt(0.74) + 0.03, 0], r: [0, 0, PI / 2] }));

  // ---------- occhio-lampada ----------
  const eyeG = group([], { p: [0, 0.47, rAt(0.47) - 0.01], r: [-0.12, 0, 0] });
  shake.add(eyeG);
  eyeG.add(mesh(cyl(0.235, 0.25, 0.08, 32), mat(0x3a3440, { rough: 0.4, metal: 0.3 }), { p: [0, 0, 0.03], r: [PI / 2, 0, 0] }));
  eyeG.add(mesh(torus(0.215, 0.03, 8, 32), chrome, { p: [0, 0, 0.075] }));
  eyeG.add(boltRing(8, 0.215, 0.012, mat(0x3a3440, { metal: 0.5, rough: 0.3 }), { p: [0, 0, 0.1] }, PI / 8, 'z'));
  const eyeM = ownGlow(0xffc44a, 1.4, 0xffd27a);
  const irisM = ownGlow(0xff9a1a, 1.2, 0xffa040);
  eyeG.add(mesh(cyl(0.19, 0.19, 0.01, 32), eyeM, { p: [0, 0, 0.075], r: [PI / 2, 0, 0] }, false));
  eyeG.add(mesh(torus(0.12, 0.022, 6, 32), irisM, { p: [0, 0, 0.082] }, false));
  eyeG.add(mesh(cyl(0.07, 0.07, 0.01, 24), mat(0xfff6dc, { emissive: 0xfff0c8, emissiveIntensity: 1.6 }), { p: [0, 0, 0.083], r: [PI / 2, 0, 0] }, false));
  eyeG.add(mesh(sphere(0.035, 10, 8), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1.5 }), { p: [-0.07, 0.08, 0.1], s: [1, 1, 0.4] }, false));
  eyeG.add(mesh(sphere(0.018, 8, 6), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1.5 }), { p: [-0.11, 0.03, 0.1], s: [1, 1, 0.4] }, false));
  eyeG.add(mesh(sphere(0.2, 18, 8), glass(0xfff4e0, 0.18), { p: [0, 0, 0.07], s: [1, 1, 0.32] }, false));
  // palpebra-visiera
  const lid = group([], { p: [0, 0, 0.06] });
  eyeG.add(lid);
  lid.add(mesh(torus(0.24, 0.04, 8, 24, PI), yellowD, { p: [0, 0, 0.0], s: [1, 1, 1.2] }));
  // guance
  for (const k of [-1, 1]) shake.add(mesh(sphere(0.045, 10, 6), mat(0xff8a7a, { rough: 0.7 }), { p: [k * 0.28, 0.33, rAt(0.33) - 0.12], s: [1, 0.55, 0.3], r: [0, k * 0.65, 0] }, false));

  // ---------- adesivi, griglia, targhetta ----------
  shake.add(wrapDecal('bd-recycle', 128, 128, recycleDraw, rAt(0.54) + 0.004, rAt(0.36) + 0.004, 0.18, 0.4, { p: [0, 0.45, 0], r: [0, -PI / 2 - 0.25, 0] }));
  shake.add(wrapDecal('bd-num', 256, 128, labelDraw('B-1', { fg: '#3a2a1a', size: 0.8 }), rAt(0.31) + 0.003, rAt(0.19) + 0.003, 0.12, 0.6, { p: [0, 0.25, 0], r: [0, -0.95, 0] }));
  // griglia di ventilazione sul retro
  const back = group([], { p: [0, 0.42, 0], r: [0, PI, 0] });
  shake.add(back);
  back.add(mesh(rbox(0.3, 0.22, 0.06, 0.03, 2), dark, { p: [0, 0, rAt(0.42) - 0.02] }));
  for (let i = 0; i < 5; i++) back.add(mesh(rbox(0.26, 0.018, 0.03, 0.008, 1), steel, { p: [0, -0.08 + i * 0.04, rAt(0.42) + 0.012] }, false));
  for (const [x, y] of [[-0.13, 0.09], [0.13, 0.09], [-0.13, -0.09], [0.13, -0.09]]) back.add(mesh(sphere(0.012, 6, 4), chrome, { p: [x, y, rAt(0.42) + 0.012] }, false));
  back.add(decal('bd-plate', 256, 64, labelDraw('TRASH-ME  MK·I', { bg: '#b8a070', fg: '#3a2a1a', size: 0.5, radius: 8 }), 0.2, 0.05, { p: [0, 0.2, rAt(0.62) + 0.006], r: [-0.14, 0, 0] }));
  const battLed = ownGlow(0x5dff6a, 1.5);
  back.add(mesh(sphere(0.014, 8, 6), battLed, { p: [0.08, -0.22, rAt(0.2) + 0.01] }, false));

  // ---------- antenna con molla ----------
  const ant = group([], { p: [0.2, BUCKET_H + 0.045, -0.14] });
  shake.add(ant);
  ant.add(mesh(cyl(0.045, 0.055, 0.05, 12), dark, { p: [0, 0.02, 0] }));
  ant.add(mesh(helix(0.022, 0.12, 5, 0.006), chrome, { p: [0, 0.04, 0] }, false));
  ant.add(mesh(cyl(0.012, 0.012, 0.32, 6), dark, { p: [0, 0.32, 0] }));
  ant.add(mesh(cyl(0.024, 0.02, 0.03, 10), chrome, { p: [0, 0.48, 0] }, false));
  const bulbM = ownGlow(0xff3a2a, 2.2);
  ant.add(mesh(sphere(0.055, 14, 10), bulbM, { p: [0, 0.54, 0] }, false));
  ant.add(mesh(sphere(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff5a3a, transparent: true, opacity: 0.18, depthWrite: false }), { p: [0, 0.54, 0] }, false));

  // germoglio (il ricordo del vecchio Bidino)
  const sprout = group([], { p: [-0.14, BUCKET_H + 0.06, 0.1] });
  sprout.name = 'sprout'; // col cappello si nasconde
  shake.add(sprout);
  // aggancio del cappello: centro del coperchio a cupola, scala annullata (il cappello è in metri)
  const head = group([], { p: [0, BUCKET_H + 0.1, 0], s: 1 / S });
  head.name = 'head';
  shake.add(head);
  sprout.add(mesh(cyl(0.03, 0.035, 0.04, 10), mat(0x6a4a2a), {}));
  sprout.add(mesh(cyl(0.008, 0.01, 0.12, 5), mat(0x5aa83a), { p: [0, 0.07, 0] }));
  for (const k of [-1, 1]) sprout.add(mesh(sphere(0.045, 8, 6), mat(0x7cd04a, { rough: 0.6 }), { p: [k * 0.045, 0.13, 0], r: [0, 0, k * 0.45], s: [1.3, 0.35, 0.8] }, false));

  // ---------- braccia ----------
  type Arm = { sh: THREE.Group; el: THREE.Group; fingers: THREE.Group[]; side: number };
  const UP = 0.26, FORE = 0.24;
  const makeArm = (side: number): Arm => {
    const y = 0.6, x = side * (rAt(0.6) + 0.03);
    // spallaccio imbullonato
    shake.add(mesh(cyl(0.085, 0.085, 0.04, 16), yellowD, { p: [x - side * 0.02, y, 0.04], r: [0, 0, PI / 2] }));
    shake.add(boltRing(6, 0.06, 0.01, chrome, { p: [x, y, 0.04] }, 0, 'x'));
    const sh = group([], { p: [x + side * 0.02, y, 0.04] });
    shake.add(sh);
    sh.add(mesh(sphere(0.055, 12, 10), steel));
    sh.add(mesh(cyl(0.026, 0.024, UP, 8), chrome, { p: [0, -UP / 2, 0] }));
    sh.add(mesh(cyl(0.034, 0.034, 0.05, 10), yellowD, { p: [0, -0.06, 0] }, false));
    // pistoncino idraulico
    sh.add(mesh(cyl(0.012, 0.012, UP * 0.6, 6), dark, { p: [0, -UP * 0.45, -0.035] }, false));
    // cavo dalla spalla al gomito
    sh.add(mesh(cyl(0.008, 0.008, UP * 0.7, 5), mat(0xd04a3a, { rough: 0.6 }), { p: [side * 0.03, -UP * 0.5, 0.0] }, false));
    const el = group([], { p: [0, -UP, 0] });
    sh.add(el);
    el.add(mesh(sphere(0.045, 10, 8), dark));
    el.add(mesh(cyl(0.018, 0.018, 0.1, 8), chrome, { r: [0, 0, PI / 2] }, false));
    el.add(mesh(cyl(0.022, 0.02, FORE, 8), chrome, { p: [0, -FORE / 2, 0] }));
    // polso + pinza
    const wr = group([], { p: [0, -FORE, 0] });
    el.add(wr);
    wr.add(mesh(cyl(0.04, 0.036, 0.05, 12), yellowD, { p: [0, -0.01, 0] }));
    wr.add(mesh(torus(0.04, 0.008, 5, 14), dark, { p: [0, -0.035, 0], r: [PI / 2, 0, 0] }, false));
    const fingers: THREE.Group[] = [];
    for (const k of [-1, 1]) {
      const f = group([], { p: [k * 0.022, -0.04, 0] });
      wr.add(f);
      f.add(mesh(sphere(0.016, 8, 6), steel, {}, false));
      f.add(mesh(cyl(0.011, 0.014, 0.07, 6), steel, { p: [k * 0.01, -0.035, 0], r: [0, 0, k * 0.25] }, false));
      f.add(mesh(cyl(0.008, 0.011, 0.05, 6), steel, { p: [k * 0.005, -0.085, 0], r: [0, 0, -k * 0.45] }, false));
      f.add(mesh(sphere(0.012, 6, 4), mat(0xff7a2a, { rough: 0.8 }), { p: [-k * 0.006, -0.108, 0] }, false));
      fingers.push(f);
    }
    return { sh, el, fingers, side };
  };
  const armR = makeArm(-1), armL = makeArm(1);
  // mano: in fondo all'avambraccio destro, ruotata perché +Z guardi avanti, scala annullata
  const hand = group([], { p: [0, -FORE - 0.06, 0], r: [PI / 2, 0, 0], s: 1 / S });
  hand.name = 'hand';
  armR.el.add(hand);

  // ---------- animazione ----------
  let roll = 0, lean = 0, suck = 0, ride = 0;
  let antX = 0, antZ = 0, antVX = 0, antVZ = 0, prevSpeed = 0, bailA = 0, bailV = 0;
  const setArm = (a: Arm, pitch: number, elbow: number, splay: number, grip: number) => {
    a.sh.rotation.set(pitch, 0, splay);
    a.el.rotation.x = elbow;
    a.fingers.forEach((f, i) => (f.rotation.z = (i ? -1 : 1) * -grip));
  };
  const anim = (t: number, dt: number, s: BidinoState) => {
    dt = Math.min(dt, 0.1);
    const k = (rate: number) => 1 - Math.exp(-rate * dt);
    suck += ((s.sucking ? 1 : 0) - suck) * k(8);
    ride += ((s.riding ? 1 : 0) - ride) * k(10);
    const sp = s.riding ? 0 : s.speed;
    // ruota
    base.visible = ride < 0.5;
    roll += (dt * sp) / (0.2 * S);
    wheelG.rotation.x = roll;
    // corpo: si piega con la velocità, saltella, vibra quando aspira
    lean += (Math.min(0.16, sp * 0.025) + suck * 0.05 - lean) * k(5);
    body.rotation.x = lean * (1 - ride);
    body.position.y = BODY_Y * (1 - ride) + Math.abs(Math.sin(t * (6 + sp * 1.5))) * Math.min(0.03, sp * 0.006) * (1 - ride);
    shake.position.set(suck * Math.sin(t * 61) * 0.006, suck * Math.sin(t * 47) * 0.005, 0);
    // braccia
    const sw = Math.sin(t * (3 + sp)) * Math.min(0.35, sp * 0.06);
    if (ride > 0.5) {
      setArm(armR, -0.7, -0.75, 0.12, 0.25);
      setArm(armL, -0.7, -0.75, -0.12, 0.25);
    } else {
      setArm(armR, -0.35 - suck * 0.08 + Math.sin(t * 2) * 0.015, -1.22 + suck * 0.08, 0, 0.15);
      setArm(armL, -0.25 - sw - suck * 0.85, -0.35 - suck * 0.75, 0.25 - suck * 0.15 + Math.sin(t * 1.7) * 0.03, 0.3 - suck * 0.25);
    }
    // occhio: più acceso e "concentrato" quando aspira
    eyeM.emissiveIntensity = 1.3 + suck * 1.6 + Math.sin(t * 2.3) * 0.08 + suck * Math.sin(t * 30) * 0.2;
    irisM.emissiveIntensity = 1.1 + suck * 2;
    lid.rotation.z = 0;
    lid.position.y = -suck * 0.05;
    // antenna: molla smorzata spinta dall'accelerazione
    const acc = (sp - prevSpeed) / Math.max(dt, 1e-3);
    prevSpeed = sp;
    antVX += (-antX * 120 - antVX * 6 - acc * 0.25 + (suck ? Math.sin(t * 40) * 3 * suck : 0)) * dt;
    antVZ += (-antZ * 120 - antVZ * 6 + Math.sin(t * 5.3) * sp * 0.4) * dt;
    antX += antVX * dt;
    antZ += antVZ * dt;
    ant.rotation.set(-0.08 + antX, 0, antZ);
    bulbM.emissiveIntensity = 1.6 + Math.max(0, Math.sin(t * 3)) * 2.5;
    battLed.emissiveIntensity = 1 + 0.8 * Math.sin(t * 1.3);
    // manico che dondola
    bailV += (-(bailA - acc * 0.004) * 60 - bailV * 4) * dt;
    bailA += bailV * dt;
    bail.rotation.x = -1.05 + bailA;
  };
  anim(0, 0.016, { speed: 0, sucking: false, riding: false });
  return { group: g, hand, body, head, anim };
}
