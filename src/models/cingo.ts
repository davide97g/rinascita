// Cingo: il compattatore cingolato. Cassone basso e largo verde menta con portellone crema a griglia, bocca del
// cassone aperta in alto (ci finisce il mucchio di rifiuti) con la piastra della pressa che mastica, due cingoli ovali
// con ruote portanti e maglie che scorrono. Testa a cupola crema su un collo a periscopio, sul retro: UNA visiera
// avvolgente e dietro il vetro un solo occhio a pillola che scorre a destra e sinistra. Lampeggiante arancione di
// sicurezza sulla cupola (si accende quando aspira), antenna a molla, braccia telescopiche con pinze a morsa.
// Unità metri (alto ~0,95 m col lampeggiante), origine al centro della base a terra, fronte +Z. Niente gruppo
// scalato: disegnato direttamente in metri.
import { THREE, PI, mat, metal, glass, mesh, group, rbox, box, cyl, sphere, torus, lathe } from './kit';
import { ownGlow, decal, labelDraw, hazardDraw, boltRing, beacon, rrect, HAND } from './tools';

export type CingoState = { speed: number; sucking: boolean; riding: boolean };
export type CingoModel = {
  group: THREE.Group;
  /** Punto dove si aggancia l'attrezzo: davanti a destra (-X), all'altezza del braccio. +Z avanti, scala 1. */
  hand: THREE.Object3D;
  /** La parte che molleggia (sopra i cingoli). */
  body: THREE.Object3D;
  /** Punto del mucchio: scala 0,5 come il corpo di Bidino, la sua y=0,84 cade sulla bocca del cassone. */
  pile: THREE.Object3D;
  /** Punto del cappello (src/models/accessories.ts): in cima alla cupola, y in su, scala 1. */
  head: THREE.Object3D;
  anim(t: number, dt: number, s: CingoState): void;
};

// palette: menta, crema, arancio sicurezza, grafite
const MINT = 0x5cc9ad, MINT_D = 0x3a9a86, CREAM = 0xf2e6c6, ORANGE = 0xff7a26, GRAPH = 0x2b3036;

// ---------- cingoli ----------
const TX = 0.215; // centro del cingolo in x
const TW = 0.12; // larghezza del cingolo
const TZ = 0.165; // semi-distanza tra i centri delle ruote motrici
const TY = 0.092; // quota degli assi
const TR = 0.083; // raggio del percorso delle maglie (centro maglia)
const LOOP = 4 * TZ + 2 * PI * TR; // lunghezza del giro
const NLINK = 26;

/** Punto e angolo sul percorso ovale (s in metri, 0 = inizio del tratto alto, dietro). Sopra le maglie vanno avanti. */
function trackAt(s: number): [number, number, number] {
  s = ((s % LOOP) + LOOP) % LOOP;
  const top = 2 * TZ, arc = PI * TR;
  if (s < top) return [-TZ + s, TY + TR, 0]; // tratto alto: avanti
  s -= top;
  if (s < arc) {
    const a = s / TR; // arco davanti: scende
    return [TZ + Math.sin(a) * TR, TY + Math.cos(a) * TR, a];
  }
  s -= arc;
  if (s < top) return [TZ - s, TY - TR, PI]; // tratto basso: indietro
  s -= top;
  const a = s / TR; // arco dietro: sale
  return [-TZ - Math.sin(a) * TR, TY - Math.cos(a) * TR, PI + a];
}

/** Scritta a stampino con i ponticelli tagliati. */
const stencilDraw = (text: string, fg: string) => (c: CanvasRenderingContext2D, w: number, h: number) => {
  const font = (sz: number) => `900 ${sz}px "Stencil", "Stencil Std", Impact, "Arial Black", sans-serif`;
  c.fillStyle = fg;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let sz = h * 0.8;
  c.font = font(sz);
  const tw = c.measureText(text).width;
  if (tw > w * 0.9) c.font = font((sz = (sz * w * 0.9) / tw));
  c.fillText(text, w / 2, h * 0.54);
  c.globalCompositeOperation = 'destination-out';
  c.fillRect(0, h * 0.5, w, h * 0.05);
  c.globalCompositeOperation = 'source-over';
};
/** Targhetta posteriore. */
const plateDraw = (c: CanvasRenderingContext2D, w: number, h: number) => {
  c.fillStyle = '#f2e6c6';
  rrect(c, 3, 3, w - 6, h - 6, 10);
  c.fill();
  c.strokeStyle = '#2b3036';
  c.lineWidth = 4;
  rrect(c, 8, 8, w - 16, h - 16, 7);
  c.stroke();
  labelDraw('C-2 · TRASH-ME', { fg: '#2b3036', size: 0.5 })(c, w, h);
};

export function makeCingo(): CingoModel {
  const g = new THREE.Group();
  const mint = mat(MINT, { rough: 0.42 }), mintD = mat(MINT_D, { rough: 0.5 }), cream = mat(CREAM, { rough: 0.5 }), orange = mat(ORANGE, { rough: 0.45 });
  const graph = mat(GRAPH, { rough: 0.6 }), rubber = mat(0x24262b, { rough: 0.9 }), steel = metal(0xb9bcc2, 0.3), chrome = metal(0xe6e8ee, 0.18);

  // ======================= cingoli (fermi col telaio, non molleggiano) =======================
  const base = new THREE.Group();
  g.add(base);
  const links: THREE.Mesh[] = [];
  const wheels: { o: THREE.Object3D; r: number }[] = [];
  const linkGeo = box(TW, 0.02, 0.036);
  for (const sx of [-1, 1]) {
    const tg = group([], { p: [sx * TX, 0, 0] });
    base.add(tg);
    // maglie (si muovono lungo l'ovale)
    for (let i = 0; i < NLINK; i++) {
      const l = mesh(linkGeo, rubber, {}, i % 2 === 0);
      tg.add(l);
      links.push(l);
    }
    // ruote motrici (davanti e dietro): dentatura e coprimozzo arancione
    for (const z of [-TZ, TZ]) {
      const w = group([], { p: [0, TY, z] });
      tg.add(w);
      w.add(mesh(cyl(0.07, 0.07, TW * 0.8, 12), graph, { r: [0, 0, PI / 2] }));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * PI * 2;
        w.add(mesh(box(TW * 0.3, 0.022, 0.024), graph, { p: [0, Math.cos(a) * 0.07, Math.sin(a) * 0.07], r: [-a, 0, 0] }, false));
      }
      w.add(mesh(cyl(0.046, 0.05, 0.014, 12), orange, { p: [sx * TW * 0.44, 0, 0], r: [0, 0, PI / 2] }, false));
      for (let k = 0; k < 4; k++) w.add(mesh(box(0.006, 0.05, 0.008), graph, { p: [sx * TW * 0.5, 0, 0], r: [(k * PI) / 4, 0, 0] }, false)); // razze del coprimozzo
      w.add(mesh(cyl(0.013, 0.013, 0.01, 8), graph, { p: [sx * TW * 0.51, 0, 0], r: [0, 0, PI / 2] }, false));
      wheels.push({ o: w, r: 0.07 });
    }
    // ruote portanti in basso + rullo di ritorno in alto
    for (const [z, y, r] of [[-0.08, 0.048, 0.034], [0, 0.048, 0.034], [0.08, 0.048, 0.034], [0, 0.152, 0.02]] as const) {
      const w = group([], { p: [0, y, z] });
      tg.add(w);
      w.add(mesh(cyl(r, r, TW * 0.66, 12), mat(0x8d9096, { rough: 0.45, metal: 0.4 }), { r: [0, 0, PI / 2] }));
      w.add(mesh(cyl(r * 0.55, r * 0.55, TW * 0.72, 8), cream, { r: [0, 0, PI / 2] }, false));
      w.add(mesh(box(TW * 0.74, r * 0.28, r * 0.28), graph, {}, false)); // tacca che fa vedere il giro
      wheels.push({ o: w, r });
    }
    // longherone interno menta che tiene gli assi
    tg.add(mesh(box(0.016, 0.05, 2 * TZ), mintD, { p: [-sx * TW * 0.42, TY, 0] }));
  }
  const placeLinks = (s: number) => {
    const step = LOOP / NLINK;
    for (let i = 0; i < links.length; i++) {
      const [z, y, a] = trackAt(s + (i % NLINK) * step);
      links[i].position.set(0, y, z);
      links[i].rotation.x = a;
    }
  };

  // ======================= corpo (molleggia sopra i cingoli) =======================
  const BODY_Y = 0.2;
  const body = group([], { p: [0, BODY_Y, 0] });
  g.add(body);
  const shake = new THREE.Group();
  body.add(shake);
  // scafo basso grafite tra i cingoli + assi
  shake.add(mesh(rbox(0.29, 0.12, 0.4, 0.03, 1), graph, { p: [0, -0.04, 0] }));
  for (const sx of [-1, 1]) shake.add(mesh(cyl(0.02, 0.02, 0.05, 8), steel, { p: [sx * 0.155, -0.1, 0], r: [0, 0, PI / 2] }, false));
  // cassone menta, basso e largo
  const BW = 0.42, BH = 0.3, BD = 0.48, BTOP = 0.36;
  shake.add(mesh(rbox(BW, BH, BD, 0.05, 2), mint, { p: [0, BTOP - BH / 2, 0] }));
  // fascia arancione in basso + paraurti con strisce di pericolo
  shake.add(mesh(rbox(BW + 0.014, 0.036, BD + 0.014, 0.016, 1), orange, { p: [0, 0.07, 0] }));
  shake.add(mesh(rbox(BW - 0.02, 0.05, 0.05, 0.02, 1), graph, { p: [0, 0.02, BD / 2 + 0.005] }));
  shake.add(decal('cg-hazard', 256, 32, hazardDraw('#ff7a26', '#2b3036', 12), BW - 0.07, 0.03, { p: [0, 0.02, BD / 2 + 0.031] }));
  // bocca del cassone aperta: fondo scuro e bordo crema svasato
  const OW = 0.34, OD = 0.3, OZ = 0.075; // apertura (centro in z)
  shake.add(mesh(box(OW, 0.01, OD), mat(0x1c1f23, { rough: 0.9 }), { p: [0, BTOP + 0.001, OZ] }, false));
  const rimH = 0.04, rimT = 0.03, RY = BTOP + rimH / 2 - 0.012;
  for (const sx of [-1, 1]) shake.add(mesh(rbox(rimT, rimH, OD + rimT * 2, 0.012, 1), cream, { p: [sx * (OW / 2 + rimT / 2), RY, OZ], r: [0, 0, -sx * 0.25] }));
  shake.add(mesh(rbox(OW + 0.02, rimH, rimT, 0.012, 1), cream, { p: [0, RY, OZ + OD / 2 + rimT / 2], r: [0.25, 0, 0] }));
  shake.add(mesh(rbox(OW + 0.02, rimH, rimT, 0.012, 1), cream, { p: [0, RY, OZ - OD / 2 - rimT / 2], r: [-0.25, 0, 0] }));
  // denti della pressa sul bordo davanti
  for (let i = 0; i < 5; i++) shake.add(mesh(box(0.028, 0.018, 0.016), steel, { p: [-0.12 + i * 0.06, BTOP + rimH - 0.004, OZ + OD / 2 + rimT / 2 + 0.004] }, false));
  // la pressa: piastra dentro il cassone che mastica quando aspira
  const ram = group([], { p: [0, BTOP + 0.012, OZ] });
  shake.add(ram);
  ram.add(mesh(box(OW - 0.02, 0.012, OD - 0.02), steel, {}, false));
  for (const sx of [-1, 1]) ram.add(mesh(box(0.012, 0.006, OD - 0.04), graph, { p: [sx * 0.08, 0.008, 0] }, false));

  // portellone del compattatore davanti: pannello crema, griglia, cerniere, maniglia arancione
  const hatch = group([], { p: [0, 0.09, BD / 2] }); // cerniera in basso
  shake.add(hatch);
  hatch.add(mesh(rbox(0.28, 0.2, 0.03, 0.025, 1), cream, { p: [0, 0.105, 0.008] }));
  hatch.add(mesh(box(0.21, 0.1, 0.012), graph, { p: [0, 0.1, 0.022] }));
  for (let i = 0; i < 4; i++) hatch.add(mesh(box(0.2, 0.012, 0.012), steel, { p: [0, 0.066 + i * 0.024, 0.028] }, false));
  hatch.add(mesh(box(0.11, 0.018, 0.018), orange, { p: [0, 0.18, 0.034] }));
  for (const sx of [-1, 1]) hatch.add(mesh(box(0.014, 0.014, 0.03), orange, { p: [sx * 0.05, 0.18, 0.022] }, false));
  for (const [x, y] of [[-0.12, 0.025], [0.12, 0.025], [-0.12, 0.185], [0.12, 0.185]]) hatch.add(mesh(sphere(0.007, 5, 3), chrome, { p: [x, y, 0.024] }, false));
  for (const sx of [-1, 1]) shake.add(mesh(cyl(0.015, 0.015, 0.06, 8), steel, { p: [sx * 0.1, 0.09, BD / 2 + 0.01], r: [0, 0, PI / 2] }, false));
  // fari ai lati del portellone
  const lampM = ownGlow(0xfff2c8, 0.6, 0xfff6e0);
  for (const sx of [-1, 1]) {
    shake.add(mesh(cyl(0.03, 0.03, 0.02, 14), graph, { p: [sx * 0.175, 0.25, BD / 2 + 0.002], r: [PI / 2, 0, 0] }));
    shake.add(mesh(cyl(0.022, 0.022, 0.01, 14), lampM, { p: [sx * 0.175, 0.25, BD / 2 + 0.012], r: [PI / 2, 0, 0] }, false));
  }

  // fianchi: pannello crema con "CINGO" a stampino
  for (const sx of [-1, 1]) {
    const side = group([], { p: [sx * (BW / 2 + 0.002), 0.24, -0.125], r: [0, (sx * PI) / 2, 0] });
    shake.add(side);
    side.add(mesh(box(0.19, 0.08, 0.008), cream, {}));
    side.add(decal('cg-name', 256, 96, stencilDraw('CINGO', '#2b6e62'), 0.18, 0.068, { p: [0, 0, 0.0045] }));
    for (const [x, y] of [[-0.086, 0.03], [0.086, 0.03], [-0.086, -0.03], [0.086, -0.03]]) side.add(mesh(sphere(0.006, 5, 3), chrome, { p: [x, y, 0.005] }, false));
  }
  // retro: griglia di sfiato, targhetta, fanalini, led batteria
  const back = group([], { r: [0, PI, 0] });
  shake.add(back);
  back.add(mesh(box(0.24, 0.09, 0.016), graph, { p: [0, 0.17, BD / 2] }));
  for (let i = 0; i < 3; i++) back.add(mesh(box(0.21, 0.012, 0.012), steel, { p: [0, 0.145 + i * 0.026, BD / 2 + 0.01] }, false));
  back.add(decal('cg-plate', 256, 64, plateDraw, 0.18, 0.045, { p: [0, 0.27, BD / 2 + 0.002] }));
  const tailM = ownGlow(0xff3a2a, 1.2);
  for (const sx of [-1, 1]) back.add(mesh(box(0.04, 0.025, 0.012), tailM, { p: [sx * 0.165, 0.27, BD / 2 + 0.002] }, false));
  const battLed = ownGlow(0x5dff8a, 1.5);
  back.add(mesh(sphere(0.01, 8, 6), battLed, { p: [0.1, 0.1, BD / 2 + 0.006] }, false));

  // ---------- antenna a molla sull'angolo dietro a sinistra ----------
  const ant = group([], { p: [0.17, BTOP, -0.205] });
  shake.add(ant);
  ant.add(mesh(cyl(0.02, 0.026, 0.024, 10), graph, { p: [0, 0.012, 0] }));
  for (let i = 0; i < 4; i++) ant.add(mesh(torus(0.011, 0.0035, 4, 10), chrome, { p: [0, 0.03 + i * 0.013, 0], r: [PI / 2 + 0.15, 0, 0] }, false)); // molla
  ant.add(mesh(cyl(0.005, 0.005, 0.22, 5), graph, { p: [0, 0.19, 0] }));
  const tipM = ownGlow(ORANGE, 0.4, ORANGE);
  ant.add(mesh(sphere(0.02, 10, 8), tipM, { p: [0, 0.31, 0] }, false));

  // ---------- testa a cupola su collo a periscopio (sul retro) ----------
  const neck = group([], { p: [0, BTOP, -0.165] });
  shake.add(neck);
  neck.add(mesh(cyl(0.06, 0.068, 0.03, 16), graph, { p: [0, 0.015, 0] }));
  neck.add(mesh(cyl(0.034, 0.034, 0.07, 12), steel, { p: [0, 0.065, 0] }));
  neck.add(mesh(torus(0.036, 0.006, 5, 14), orange, { p: [0, 0.1, 0], r: [PI / 2, 0, 0] }, false));
  const neckUp = group([], { p: [0, 0.1, 0] }); // stadio interno che sale e scende
  neck.add(neckUp);
  neckUp.add(mesh(cyl(0.026, 0.026, 0.09, 12), chrome, { p: [0, 0.015, 0] }));
  const head = group([], { p: [0, 0.055, 0] });
  neckUp.add(head);
  const HR = 0.12; // raggio della cupola
  const HC = HR * 0.75; // centro della cupola sopra il perno
  // gonna menta + cupola crema
  head.add(mesh(lathe(Array.from({ length: 6 }, (_, i): [number, number] => { const a = (i / 5) * (PI / 2); return [Math.max(0.0001, Math.sin(a) * HR * 1.02), HC - Math.cos(a) * HC]; }), 20), mint, {}));
  head.add(mesh(lathe([[HR * 1.02, HC], ...Array.from({ length: 6 }, (_, i): [number, number] => { const a = ((i + 1) / 6) * (PI / 2); return [Math.max(0.0001, Math.cos(a) * HR), HC + Math.sin(a) * HR * 0.92]; })], 20), cream, {}));
  head.add(mesh(torus(HR * 1.02, 0.009, 4, 24), mintD, { p: [0, HC, 0], r: [PI / 2, 0, 0] }, false));
  // UNA visiera avvolgente (fascia curva sul davanti della cupola) con un solo occhio a pillola che ci scorre dietro
  const VA = 2.0, VH = 0.07, VY = HC + 0.02; // apertura angolare, altezza, quota
  const band = (r: number, h: number, arc: number) => new THREE.CylinderGeometry(r, r, h, 18, 1, true, -arc / 2, arc);
  head.add(mesh(band(HR * 1.03, VH + 0.022, VA + 0.18), graph, { p: [0, VY, 0] }));
  head.add(mesh(band(HR * 1.045, VH, VA), mat(0x0e1a1f, { rough: 0.25, metal: 0.2, side: THREE.DoubleSide }), { p: [0, VY, 0] }, false));
  const eyeM = ownGlow(0x22e6c8, 1.8, 0x7ff5e2);
  const eye = group([], { p: [0, VY, 0] }); // gira attorno all'asse y: l'occhio scivola dentro la visiera
  head.add(eye);
  const eyeS = group([], {});
  eye.add(eyeS);
  eyeS.add(mesh(band(HR * 1.052, 0.042, 0.62), eyeM, {}, false));
  for (const sx of [-1, 1]) eyeS.add(mesh(sphere(0.021, 12, 8), eyeM, { p: [Math.sin(sx * 0.31) * HR * 1.03, 0, Math.cos(sx * 0.31) * HR * 1.03], r: [0, sx * 0.31, 0], s: [1, 1, 0.3] }, false));
  eyeS.add(mesh(sphere(0.008, 8, 6), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1.6 }), { p: [Math.sin(-0.18) * HR * 1.06, 0.01, Math.cos(-0.18) * HR * 1.06], s: [1, 1, 0.4] }, false));
  head.add(mesh(band(HR * 1.065, VH, VA), glass(0xd8fff6, 0.14), { p: [0, VY, 0] }, false));
  // palpebra-serranda menta: una fascia sopra la visiera che scende
  const lid = group([], { p: [0, VY + VH / 2 + 0.01, 0] });
  head.add(lid);
  lid.add(mesh(band(HR * 1.075, 0.024, VA + 0.25), mintD, {}));
  // "orecchie": manopole arancioni del periscopio
  for (const sx of [-1, 1]) {
    head.add(mesh(cyl(0.03, 0.03, 0.022, 14), orange, { p: [sx * HR * 1.0, HC, -0.01], r: [0, 0, PI / 2] }));
    head.add(mesh(cyl(0.012, 0.012, 0.03, 8), graph, { p: [sx * HR * 1.06, HC, -0.01], r: [0, 0, PI / 2] }, false));
  }
  // guance
  for (const sx of [-1, 1]) head.add(mesh(sphere(0.018, 8, 5), mat(0xff9a86, { rough: 0.7 }), { p: [Math.sin(sx * 0.62) * HR * 0.99, HC - 0.035, Math.cos(sx * 0.62) * HR * 0.99], r: [0, sx * 0.62, 0], s: [1, 0.5, 0.3] }, false));
  // lampeggiante arancione sulla cupola: si accende quando aspira
  const bc = beacon(ORANGE, 0.032);
  bc.g.position.set(0, HC + HR * 0.9, -0.01);
  bc.g.name = 'beacon'; // col cappello si nasconde
  head.add(bc.g);
  // aggancio del cappello: sulla cupola, gira e si piega con la testa
  const hatAt = group([], { p: [0, HC + HR * 0.8, 0] });
  hatAt.name = 'head';
  head.add(hatAt);

  // ---------- braccia telescopiche con pinza a morsa ----------
  type Arm = { sh: THREE.Group; tele: THREE.Group; jaws: THREE.Group[] };
  // la mano destra cade su HAND (sistema di Bidino, già in metri): spalla allineata in x e y
  const SH_Y = HAND[1] - BODY_Y, SH_Z = 0.0, REACH = HAND[2] - SH_Z;
  const makeArm = (side: number, x: number): Arm => {
    shake.add(mesh(cyl(0.042, 0.042, 0.014, 12), orange, { p: [side * (BW / 2 + 0.006), SH_Y, SH_Z], r: [0, 0, PI / 2] }));
    shake.add(boltRing(5, 0.031, 0.006, chrome, { p: [side * (BW / 2 + 0.014), SH_Y, SH_Z] }, 0, 'x'));
    const sh = group([], { p: [x, SH_Y, SH_Z] });
    shake.add(sh);
    sh.add(mesh(sphere(0.03, 10, 8), steel));
    // manicotto esterno menta
    sh.add(mesh(cyl(0.024, 0.026, REACH * 0.5, 12), mint, { p: [0, 0, REACH * 0.28], r: [PI / 2, 0, 0] }));
    sh.add(mesh(torus(0.025, 0.005, 5, 12), orange, { p: [0, 0, REACH * 0.53] }, false));
    // stadio interno che esce
    const tele = group([], {});
    sh.add(tele);
    tele.add(mesh(cyl(0.016, 0.016, REACH * 0.42, 10), chrome, { p: [0, 0, REACH * 0.62], r: [PI / 2, 0, 0] }));
    // polso + morsa a due ganasce
    const wr = group([], { p: [0, 0, REACH - 0.035] });
    tele.add(wr);
    wr.add(mesh(cyl(0.026, 0.022, 0.03, 12), orange, { r: [PI / 2, 0, 0] }));
    wr.add(mesh(box(0.06, 0.022, 0.014), graph, { p: [0, 0, 0.018] }, false));
    const jaws: THREE.Group[] = [];
    for (const k of [-1, 1]) {
      const j = group([], { p: [k * 0.024, 0, 0.022] });
      wr.add(j);
      j.add(mesh(box(0.01, 0.024, 0.042), steel, { p: [k * 0.003, 0, 0.019] }, false));
      j.add(mesh(box(0.016, 0.024, 0.01), steel, { p: [-k * 0.004, 0, 0.037] }, false));
      j.add(mesh(box(0.008, 0.026, 0.012), orange, { p: [-k * 0.011, 0, 0.037] }, false));
      jaws.push(j);
    }
    return { sh, tele, jaws };
  };
  const armR = makeArm(-1, HAND[0]);
  const armL = makeArm(1, -HAND[0]);
  // mano: in fondo alla pinza destra, assi allineati al corpo (+Z avanti), scala 1
  const hand = group([], { p: [0, 0, REACH] });
  hand.name = 'hand';
  armR.tele.add(hand);

  // ---------- mucchio: scala 0,5 come il corpo di Bidino, y locale 0,84 = bocca del cassone ----------
  const pile = group([], { p: [0, BTOP - 0.84 * 0.5, OZ + 0.025], s: 0.5 });
  pile.name = 'pile';
  shake.add(pile);

  // ======================= animazione =======================
  let roll = 0, suck = 0, ride = 0, pitch = 0, pitchV = 0, prevSpeed = 0;
  let antX = 0, antZ = 0, antVX = 0, antVZ = 0, headLag = 0, headLagV = 0;
  let blinkT = 2.2, blink = 0, chomp = 0;
  const setArm = (a: Arm, p: number, splay: number, ext: number, grip: number) => {
    a.sh.rotation.set(p, splay, 0);
    a.tele.position.z = ext;
    a.jaws.forEach((j, i) => (j.rotation.y = (i ? 1 : -1) * grip));
  };
  const anim = (t: number, dt: number, s: CingoState) => {
    dt = Math.min(dt, 0.1);
    const k = (rate: number) => 1 - Math.exp(-rate * dt);
    suck += ((s.sucking ? 1 : 0) - suck) * k(8);
    ride += ((s.riding ? 1 : 0) - ride) * k(10);
    const sp = s.riding ? 0 : s.speed;
    const calm = 1 - ride;
    // cingoli: maglie che scorrono, ruote che girano
    roll += dt * sp;
    placeLinks(roll);
    // sul sedile della spazzatrice i cingoli spariscono (come la ruota di Bidino) e lo scafo si siede sul cuscino
    base.visible = ride < 0.5;
    for (const w of wheels) w.o.rotation.x = roll / w.r;
    // corpo: si siede indietro quando accelera (molla smorzata), vibra sui cingoli, trema quando aspira
    const acc = (sp - prevSpeed) / Math.max(dt, 1e-3);
    prevSpeed = sp;
    pitchV += (-pitch * 90 - pitchV * 9 - acc * 0.012) * dt;
    pitch += pitchV * dt;
    body.rotation.x = (Math.max(-0.12, Math.min(0.12, pitch)) + Math.min(0.05, sp * 0.008) + suck * 0.025) * calm;
    body.rotation.z = Math.sin(t * 2.1) * 0.006 * Math.min(1, sp) * calm;
    body.position.y = BODY_Y - ride * (BODY_Y - 0.05) + (Math.sin(t * 38) * 0.0025 * Math.min(1, sp * 0.5) + Math.sin(t * 1.6) * 0.003) * calm;
    shake.position.set(suck * Math.sin(t * 61) * 0.004, suck * Math.sin(t * 47) * 0.004, 0);
    // pressa: mastica quando aspira, il portellone sobbalza
    chomp = s.sucking ? 0.5 + 0.5 * Math.sin(t * 9) : chomp * (1 - k(6));
    ram.position.y = BTOP + 0.012 + chomp * 0.03;
    hatch.rotation.x = suck * (0.03 + Math.max(0, Math.sin(t * 9)) * 0.05);
    // braccia: la destra regge l'attrezzo ferma, la sinistra dondola e quando aspira si alza a fare forza
    const sw = Math.sin(t * (3 + sp)) * Math.min(0.3, sp * 0.05);
    if (ride > 0.5) {
      setArm(armR, 0.4, 0.1, 0.03, 0.15);
      setArm(armL, 0.4, -0.1, 0.03, 0.15);
    } else {
      setArm(armR, Math.sin(t * 2) * 0.012 - suck * 0.03, 0, suck * 0.012, 0.05);
      setArm(armL, 0.45 - sw - suck * 1.05 + Math.sin(t * 1.7) * 0.04, 0.1 - suck * 0.22, suck * 0.03 + Math.max(0, Math.sin(t * 0.9)) * 0.012, 0.35 - suck * 0.3 + Math.sin(t * 6) * 0.1 * suck);
    }
    // testa: si guarda intorno, inclina la cupola, rimane indietro quando accelera, si abbassa quando aspira
    headLagV += (-headLag * 70 - headLagV * 7 - acc * 0.01) * dt;
    headLag += headLagV * dt;
    const idle = (1 - suck) * (1 - Math.min(1, sp * 0.3)) * calm;
    const look = Math.sin(t * 0.45) * 0.4 * idle;
    head.rotation.set(Math.max(-0.3, Math.min(0.3, headLag)) * calm + suck * 0.16, look * 0.6, Math.sin(t * 0.8) * 0.09 * idle);
    neckUp.position.y = 0.1 - suck * 0.03 - ride * 0.08 + Math.sin(t * 1.3) * 0.004 * calm;
    // occhio: scivola nella visiera verso dove guarda, batte, si strizza e brilla quando aspira
    blinkT -= dt;
    if (blinkT < 0) {
      blink = 1;
      blinkT = 2.5 + ((t * 7.31) % 3);
    }
    blink = Math.max(0, blink - dt * 7);
    const open = Math.max(0.1, 1 - Math.sin(blink * PI) - suck * 0.55);
    eye.rotation.y = look * 0.9;
    eyeS.scale.set(1, open, 1);
    lid.position.y = HC + 0.02 + VH / 2 + 0.01 - suck * 0.02 - Math.sin(blink * PI) * 0.025;
    eyeM.emissiveIntensity = 1.5 + suck * 2.2 + Math.sin(t * 2.3) * 0.1 + suck * Math.sin(t * 30) * 0.3;
    bc.set(suck, t);
    // antenna: molla smorzata
    antVX += (-antX * 120 - antVX * 6 - acc * 0.25 + Math.sin(t * 40) * 3 * suck) * dt;
    antVZ += (-antZ * 120 - antVZ * 6 + Math.sin(t * 5.3) * sp * 0.4) * dt;
    antX += antVX * dt;
    antZ += antVZ * dt;
    ant.rotation.set(-0.1 + antX * calm, 0, antZ * calm);
    tipM.emissiveIntensity = 0.3 + Math.max(0, Math.sin(t * 3)) * 1.5;
    lampM.emissiveIntensity = 0.5 + Math.min(1, sp * 0.4);
    battLed.emissiveIntensity = 1 + 0.8 * Math.sin(t * 1.3);
  };
  anim(0, 0.016, { speed: 0, sucking: false, riding: false });
  return { group: g, hand, body, pile, head: hatAt, anim };
}
