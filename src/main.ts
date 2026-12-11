// Trash-Me: Bidino aspira un mondo gigante sommerso dai rifiuti. Terza persona, attrezzi sempre più grossi,
// robot che puliscono da soli (anche a gioco chiuso: il server conta il tempo), la natura che rinasce.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { BOTS, MAT, PERKS, STATIONS, STATION_R, TOOLS, TRACKS, TRASH, ZONES, type Bot } from './data';
import { BIG_BASE, Field, HALF, N, WORLD, cellOf, hash, isBig, zoneAt, zoneDist, type Item } from './field';
import * as G from './game';
import { fmtKg, fmtTime } from './format';
import { getVolume, hasTracks, initAudio, musicDebug, isMuted, setDrive, setLife, setMood, setSuck, setVolume, sfx, toggleMute } from './audio';
import { setNight } from './audio';
import { createTerrain, groundY } from './terrain';
import { createTrashView } from './trashView';
import { createSmog } from './smog';
import { createBackdrop, createGrade, createMotes } from './atmosphere';
import { createSparks, piecesFor, splitGeometry } from './breakup';
import { createStacks, createTower } from './tower';
import { CHEST_REWARD, FOG, PLACE_REWARD, createExplore, freshExplore, type Explore } from './explore';
import { CRANE, CraneCtl, buildCrane, buildCranePad, buildHopper, poseCrane, type CraneModel } from './crane';
import { BENCH_PAD, PROP_COLLIDERS, buildWorkshop, updateWorkshops, workshopProps } from './workshop';
import { updateLook } from './trashLook';
import { AB_TRACKS, ABILITIES, RANKS, abIcon, abLv, abMods, abSum, createAbilities, MAGNET, rankOf, shockRadius, type AbilityId, type AbTrack } from './abilities';
import { createNature } from './nature';
import { loadQuaternius } from './models/quaternius';
import { trashGeometry, trashMaterial } from './models/trash';
import { makeBidino } from './models/bidino';
import { makeCingo } from './models/cingo';
import { makeTool } from './models/tools';
import { makeRobot } from './models/robots';
import { optimizeModel } from './models/optimize';
import { pull, push } from './sync';
import { buildHome, buildFence, buildStation } from './props';
import * as F from './fun';
import { createFx } from './fx';
import { TOON } from './trashView';
import { CMP_STEPS, comparisons, placeOf } from './compare';
import { createDaily } from './daily';
import { createDayNight } from './daynight';
import { createBeforeAfter } from './beforeAfter';
import { createShare } from './share';
import { createTutorial } from './tutorial';
import { camAim, createSurprises } from './events'; // eventi a sorpresa e boss di zona
import { buildingTop, keepOut, openGround, wallNear } from './worlds';
import { PRESTIGE_AT, activePlace, hereName, italyNext, nextName, activeWorld, applyPlace, applyWorld, collide, placeBuildings, prestigeMult, travelState, worldName } from './worlds';
import { fetchPlace, luogoParam, placeParam } from './real/client';
import { createBuildings } from './real/buildings';
import { createSigns, layoutSigns } from './real/signs';
import { askName, createMapView, type MapPlayer } from './mapView';
import { nick as savedNick, setNick } from './dailyBoard';
import { pickPlace } from './real/picker';
import { placeId, type PlaceData } from './real/place';
import { applySky, createScenery } from './scenery';
import { arrivalFade, renderWorlds, travelFade } from './worldsUi';
// stile dei personaggi (cappelli, vernici, scie) e robot che crescono di livello
import { newUnlocks, styleOf, cosmetic } from './cosmetics';
import { decorateRobot, dressChar, makeHat } from './models/accessories';
import { createTrail } from './trail';
import { renderStile } from './styleShop';
// multiplayer cooperativo (src/coop.ts): partita a parte, mai il salvataggio da soli
import { coopParam, coopWorld, createCoop, mountCoopEntry, type Coop } from './coop';
import { createFireworks, finaleCard, finaleTitle } from './finale';

const q = new URLSearchParams(location.search);
// ?coop=CODICE (o ?coop=new): partita insieme, nuova da zero nel mondo 1; null = gioco da soli
const COOP = coopParam();
let coop: Coop | null = null;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const hasPad = q.has('touch') || matchMedia('(pointer: coarse)').matches;
const low = hasPad || q.has('low');
const fmtPct = (x: number) => (x >= 0.9995 ? '100%' : x < 0.001 && x > 0 ? '<0,1%' : `${(x * 100).toLocaleString('it-IT', { maximumFractionDigits: x < 0.1 ? 1 : 0 })}%`);

// ---------- render ----------
THREE.ColorManagement.enabled = true;
const canvas = $<HTMLCanvasElement>('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('shot') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 3000);
const SKY_TOP = new THREE.Color(0x4aa8f0), SKY_HOR = new THREE.Color(0xd6eefc);
scene.fog = new THREE.Fog(SKY_HOR.clone(), 120, low ? 650 : 950);
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: SKY_TOP }, hor: { value: SKY_HOR }, sun: { value: new THREE.Vector3(0.5, 0.55, 0.3).normalize() }, dust: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize((modelMatrix * vec4(position, 0.)).xyz); /* direzione nel mondo: la cupola segue la camera anche quando ruota */ gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w; }',
      fragmentShader: `uniform vec3 top, hor, sun; uniform float dust; varying vec3 vD;
        void main(){ float h = clamp(vD.y, 0., 1.); vec3 c = mix(hor, top, pow(h, mix(.55, 1.6, dust)));
          // con la polvere il sole è un disco pallido dentro un alone largo (si può guardare)
          float s = max(0., dot(normalize(vD), sun));
          c += vec3(1., .9, .7) * (pow(s, mix(600., 900., dust)) * mix(3., 1.4, dust) + pow(s, 12.) * .25);
          c += vec3(1., .78, .52) * (pow(s, 4.) * .5 + pow(s, 40.) * .6) * dust;
          c = mix(c, hor * 1.02, smoothstep(.05, -.02, vD.y)); gl_FragColor = vec4(c, 1.); }`,
    }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  camera.add(sky); // segue la camera
  scene.add(camera);
}
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x8a7a60, 1.15);
const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
const SUN_DIR = new THREE.Vector3(0.5, 0.75, 0.32).normalize();
scene.add(hemi, sun, sun.target);
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera); // la Sfida del giorno gli cambia scena e camera
composer.addPass(renderPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.5, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = createGrade(low); // polvere: seppia, vignetta, grana (src/atmosphere.ts)
composer.addPass(grade.pass);

// qualità adattiva: se i frame rallentano cala la risoluzione (fino al 55%), quando torna fluido risale
let quality = 1;
const frameMs: number[] = [];
let qualityAt = 0, calm = 0;
function adaptQuality(ms: number, t: number) {
  if (document.hidden || ms > 250) return;
  frameMs.push(ms);
  if (t - qualityAt < 2000) return;
  qualityAt = t;
  if (frameMs.length < 30) return (frameMs.length = 0), undefined;
  const sorted = [...frameMs].sort((a, b) => a - b);
  const base = sorted[Math.floor(sorted.length * 0.1)]; // intervallo dello schermo (60/120 Hz)
  const slow = frameMs.filter((x) => x > base * 1.4 && x > 12).length / frameMs.length;
  frameMs.length = 0;
  if (slow > 0.08 && quality > 0.56) {
    quality = Math.max(0.55, quality * 0.85);
    calm = 0;
    resize();
  } else if (slow < 0.015 && quality < 1 && ++calm >= 3) {
    quality = Math.min(1, quality * 1.08);
    calm = 0;
    resize();
  }
}
function resize() {
  const pad = hasPad ? Math.min(190, Math.max(150, innerHeight * 0.22)) : 0;
  document.documentElement.style.setProperty('--pad', pad + 'px');
  const w = innerWidth, h = innerHeight - pad;
  // massimo ~2 MP di pixel veri (i Retina grandi altrimenti crollano)
  const dpr = Math.min(devicePixelRatio || 1, Math.sqrt(2.1e6 / (w * h)), 2) * quality;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(dpr);
  composer.setSize(w, h);
  bloom.resolution.set((w * dpr) / 2, (h * dpr) / 2);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- mondo ----------
// mondo attivo (prestigio, src/worlds.ts): va scelto prima di generare il campo. ?world=N per i test
applyWorld(COOP ? coopWorld() : q.has('world') ? Number(q.get('world')) : q.has('reset') ? 0 : (G.loadLocal()?.world ?? 0));
// luogo vero d'Italia (src/real): ?luogo=lat,lon,nome o quello del salvataggio. Il pacchetto arriva dal server
// prima di generare il campo; se non arriva si resta sul titolo con l'errore (boot lo dice)
const placeWant: G.RealPlace | null = luogoParam() ?? (COOP || q.has('reset') ? null : G.loadLocal()?.place ?? null);
let placeData: PlaceData | null = null;
if (placeWant) {
  $('loading').textContent = `Preparo ${placeWant.name}: strade, case, fiumi…`;
  try {
    placeData = await fetchPlace(placeWant);
    applyPlace(placeData);
  } catch (e) {
    console.error('luogo', e);
  }
}
applySky(SKY_TOP, SKY_HOR, scene.fog as THREE.Fog, hemi);
const arrived = arrivalFade(); // dopo un viaggio: il nome del mondo nuovo che sfuma
const field = new Field();
const terrain = createTerrain(field);
scene.add(terrain.group);
const smog = createSmog(field, scene.fog as THREE.Fog, low);
scene.add(smog.mesh);
const backdrop = createBackdrop(scene.fog as THREE.Fog); // orizzonte: cumuli e torri di balle nella foschia
scene.add(backdrop.mesh);
const motes = createMotes(low);
scene.add(motes.points);
scene.add(createScenery()); // lampioni, casolari, palazzi, pini… del tema (src/scenery.ts)
if (activePlace()) scene.add(createBuildings(placeBuildings(), groundY)); // luogo vero: gli edifici di OpenStreetMap
// luogo vero: i cartelli delle vie coi nomi veri, sul muro dell'angolo o su un palo
let camWall = 1; // luogo vero: quanto la camera è avvicinata da un palazzo in mezzo (1 = per niente)
const streetSigns = activePlace()
  ? createSigns(layoutSigns(activePlace()!.st ?? [], { groundY, wallNear, open: openGround, keepOut: (x, z) => keepOut(x, z, 1) }))
  : null;
if (streetSigns) scene.add(streetSigns.root);
const view = createTrashView(field, low);
scene.add(view.root);
const nature = createNature(field, low);
scene.add(nature.root);
// alberi, cespugli e sottobosco Quaternius: arrivano dopo l'avvio e prendono il posto di quelli fatti in codice
loadQuaternius().then((q) => {
  nature.upgrade(q);
  if (q) for (const b of benches) b.w.group.add(...workshopProps(q)); // barili, casse e incudine attorno ai banchi
});
const fx = createFx(scene);
// esplorazione: luoghi nella foschia, casse sepolte, mappa velata
let explore: Explore;
const sparks = createSparks(scene); // scintille e schegge quando un ingombrante si spacca (src/breakup.ts)
const home = buildHome();
home.position.y = groundY(0, 0);
scene.add(home);
const stations = STATIONS.map((st, i) => {
  const m = buildStation(i === 0);
  m.group.position.set(st.x, groundY(st.x, st.z), st.z);
  if (i) m.group.rotation.y = Math.atan2(-st.x, -st.z);
  scene.add(m.group);
  return { ...st, ...m, i };
});
// pile di balle alle isole e la Torre del rifugio (src/tower.ts)
const stacks = createStacks(stations.map((st) => ({ x: st.x, z: st.z, yaw: st.group.rotation.y, y0: st.group.position.y })));
scene.add(stacks.root);
let stacksFor: G.State | null = null;
const tower = createTower(-7.5, -3, groundY(-7.5, -3));
scene.add(tower.group);
// officine (src/workshop.ts): una al rifugio e una accanto a ogni isola ecologica. Si compra solo lì: sali sulla
// pedana e si apre lo shop, la camera guarda il banco
type Bench = { x: number; z: number; yaw: number; w: ReturnType<typeof buildWorkshop>; i: number };
const benches: Bench[] = [];
/** Ostacoli aggiunti dopo lo scenario: banchi delle officine e basamento della Torre. */
const HOME_COL: { x: number; z: number; r: number }[] = [{ x: -7.5, z: -3, r: 3.4 }];
/** Da coordinate locali (lx, lz) di un oggetto ruotato di yaw in (x, z) al mondo. */
const rotXZ = (x: number, z: number, yaw: number, lx: number, lz: number): [number, number] => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
function addBench(x: number, z: number, yaw: number, parent: THREE.Object3D | null, local?: [number, number]) {
  const w = buildWorkshop();
  if (parent && local) {
    w.group.position.set(local[0], groundY(x, z) - parent.position.y, local[1]); // figlia dell'isola: sparisce da lontano con lei
    parent.add(w.group);
  } else {
    w.group.position.set(x, groundY(x, z), z);
    w.group.rotation.y = yaw;
    scene.add(w.group);
  }
  for (const dx of [-1.1, 0, 1.1]) {
    const [cx, cz] = rotXZ(x, z, yaw, dx, -2.3);
    HOME_COL.push({ x: cx, z: cz, r: 0.75 });
  }
  for (const [lx, lz, r] of PROP_COLLIDERS) {
    const [cx, cz] = rotXZ(x, z, yaw, lx, lz);
    HOME_COL.push({ x: cx, z: cz, r });
  }
  benches.push({ x, z, yaw, w, i: benches.length });
}
addBench(-5, 4.5, 0, null);
for (const st of stations) {
  if (!st.i) continue;
  const yaw = st.group.rotation.y, L: [number, number] = [-7.6, 1.2];
  const [x, z] = rotXZ(st.x, st.z, yaw, L[0], L[1]);
  addBench(x, z, yaw, st.group, L);
}
let benchIn = false, atBench: Bench | null = null, benchK = 0, benchAlert = false, benchArrowUntil = 0;
const benchCam = { x: 0, z: 0, yaw: 0 };

// ---------- gru (src/crane.ts): una dietro ogni isola ecologica, si guida dalla pedana GRU ----------
type CraneSite = {
  st: (typeof stations)[number]; m: CraneModel; ctl: CraneCtl; pad: ReturnType<typeof buildCranePad>; hop: ReturnType<typeof buildHopper>;
  px: number; pz: number; hx: number; hz: number; mx: number; mz: number;
  remote: { pid: string; nick: string; at: number; y: number; r: number; h: number; k: number } | null;
  press: number; acc: number; accC: number; sentAt: number; baleAcc: number; got: number; heavy: number;
};
const cranes: CraneSite[] = [];
for (const st of stations) {
  if (!st.i) continue;
  const yaw = st.group.rotation.y;
  const place = (o: THREE.Object3D, l: readonly [number, number]): [number, number] => {
    const [wx, wz] = rotXZ(st.x, st.z, yaw, l[0], l[1]);
    o.position.set(l[0], groundY(wx, wz) - st.group.position.y, l[1]);
    st.group.add(o);
    return [wx, wz];
  };
  const m = buildCrane(), pad = buildCranePad(), hop = buildHopper();
  const [mx, mz] = place(m.group, CRANE.mast), [px, pz] = place(pad.group, CRANE.pad), [hx, hz] = place(hop.group, CRANE.hopper);
  m.ring.visible = false;
  scene.add(m.ring);
  const ctl = new CraneCtl();
  // a riposo il braccio guarda la pressa
  const rx = CRANE.hopper[0] - CRANE.mast[0], rz = CRANE.hopper[1] - CRANE.mast[1];
  ctl.yaw = Math.atan2(rx, rz);
  ctl.r = Math.max(CRANE.REACH[0], Math.hypot(rx, rz));
  poseCrane(m, ctl);
  HOME_COL.push({ x: mx, z: mz, r: 2.1 }, { x: hx, z: hz, r: 2.0 });
  cranes.push({ st, m, ctl, pad, hop, px, pz, hx, hz, mx, mz, remote: null, press: 0, acc: 0, accC: 0, sentAt: 0, baleAcc: 0, got: 0, heavy: 0 });
}
let craneOn: CraneSite | null = null, craneIn = false, craneK = 0, craneSentAt = 0, craneSuck = false;
const craneView = { mx: 0, mz: 0, hx: 0, hz: 0 };
const _cv = new THREE.Vector3(), _cw = new THREE.Vector3();
/** Forza massima che la gru riesce ad aspirare: due più dell'attrezzo (fino ai colossi). */
const craneMax = () => Math.min(6, G.gear(s).tier + 2);
const craneUnlocked = () => s.fun.level >= CRANE.LEVEL;
/** Bocca della bocchetta nel mondo (i rifiuti aspirati volano qui). */
const craneMouth = (c: CraneSite) => {
  const v = new THREE.Vector3();
  return () => c.m.hook.localToWorld(v.copy(c.m.mouth));
};
function enterCrane(c: CraneSite) {
  craneOn = c;
  craneSuck = false;
  keys.clear();
  mouseSuck = keySuck = padSuck = false;
  joy.x = joy.y = 0;
  P.vx = P.vz = 0;
  c.got = 0;
  $('craneHud').hidden = false;
  $('suckBtn').setAttribute('aria-pressed', 'false');
  sfx.tab();
  buzz(20, 0);
  if (!localStorage.getItem('trashme-gru1')) {
    localStorage.setItem('trashme-gru1', '1');
    toast(hasPad ? 'Gru: joystick per girare e spostare la bocchetta, ASPIRA per calarla e aspirare.' : 'Gru: WASD o frecce per girare e spostare la bocchetta, tieni Spazio per calarla e aspirare, Esc per uscire.');
  }
}
function exitCrane() {
  const c = craneOn;
  if (!c) return;
  craneOn = null;
  craneSuck = false;
  $('craneHud').hidden = true;
  $('suckBtn').setAttribute('aria-pressed', 'false');
  keys.clear();
  if (c.got > 0) bigCard('Gru', c.got, false);
  coop?.crane(null);
}
/** Un rifiuto aspirato dalla gru è arrivato nella bocchetta: va nella pressa (crediti, balle, album, missioni, xp). */
function craneGain(c: CraneSite, kind: number, kg: number, whole: boolean) {
  const t = TRASH[kind];
  const c0 = s.kg;
  G.earn(s, kg);
  const cr = s.kg - c0;
  c.acc += kg;
  c.accC += cr;
  c.got += kg;
  s.pressed[c.st.i] = (s.pressed[c.st.i] || 0) + kg;
  c.baleAcc += kg;
  const fn = s.fun;
  if (F.addXp(fn, kg)) levelUp();
  for (const m of fn.missions) if (m.kind === 'kg') m.got += kg;
  if (Math.random() < 0.35 || t.tier >= 3) sfx.hit(MAT[t.id], Math.min(6, t.tier), 0);
  if (!whole) return;
  fn.counts[t.id] = (fn.counts[t.id] || 0) + 1;
  for (const m of fn.missions) {
    if (m.kind === 'kind' && m.ref === t.id) m.got++;
    if (m.kind === 'big' && t.tier >= 3) m.got++;
  }
  const first = !s.seen.includes(t.id);
  if (first) s.seen.push(t.id);
  if (t.tier >= 4 || first) bigCard(t.name, t.kg, first);
  if (t.tier >= 4) {
    sfx.bigOne();
    shake = Math.min(1, shake + 0.12 * (t.tier - 2));
    buzz([25, 30, 40], 0);
  }
}
function craneStatus(c: CraneSite) {
  const key = hasPad ? 'ASPIRA' : 'tieni Spazio';
  const low = c.ctl.h - c.ctl.hT < 1.2 && craneSuck;
  if (low) return `<b>Aspira!</b> +${fmtKg(c.got)} nella pressa` + (c.heavy ? ` · ${c.heavy} troppo pesanti (oltre forza ${craneMax()})` : '');
  return `Porta la bocchetta sui rifiuti e ${key} per calarla e aspirare · fino a forza ${craneMax()}` + (c.got ? ` · +${fmtKg(c.got)}` : '');
}
function stepCrane(c: CraneSite, dt: number) {
  const ctl = c.ctl;
  const baseY = c.m.group.getWorldPosition(_cw).y;
  c.m.hook.getWorldPosition(_cv);
  const groundL = groundY(_cv.x, _cv.z) - baseY;
  let sucking = false;
  // guidata da un altro giocatore (coop): segue le sue pose
  if (c.remote && now - c.remote.at < 3) {
    const R = c.remote;
    let dy = R.y - ctl.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    ctl.yaw += dy * Math.min(1, dt * 6);
    ctl.r += (R.r - ctl.r) * Math.min(1, dt * 6);
    ctl.h += (R.h - ctl.h) * Math.min(1, dt * 6);
    ctl.sw.multiplyScalar(Math.exp(-dt * 2));
    poseCrane(c.m, ctl);
    sucking = R.k > 0;
  } else {
    if (c.remote) c.remote = null;
    let turn = 0, out = 0;
    if (c === craneOn) {
      if (keys.has('a') || keys.has('arrowleft')) turn += 1;
      if (keys.has('d') || keys.has('arrowright')) turn -= 1;
      if (keys.has('w') || keys.has('arrowup')) out += 1;
      if (keys.has('s') || keys.has('arrowdown')) out -= 1;
      turn -= joy.x;
      out -= joy.y;
    }
    const want = c === craneOn && craneSuck;
    // giù: la bocchetta si trascina a WORK_H dal terreno e lo segue; su: qualche metro sopra i cumuli
    ctl.hT = groundL + (want ? CRANE.WORK_H : 8);
    ctl.step(dt, turn * (want ? 0.6 : 1), out * (want ? 0.6 : 1));
    poseCrane(c.m, ctl);
    sucking = want && ctl.h - ctl.hT < 1.2;
  }
  c.m.hook.getWorldPosition(_cv);
  // il risucchio: fortissimo, tanti pezzi insieme, anche gli ingombranti (fino a forza attrezzo + 2)
  c.heavy = 0;
  if (sucking && c === craneOn) {
    const max = craneMax(), R = CRANE.SUCK_R;
    let inFlight = 0;
    for (const f of flyers) if (f.by === 'gru') inFlight++;
    const cands: { it: Item; d: number }[] = [];
    field.near(_cv.x, _cv.z, R + 2, (it) => {
      const t = TRASH[it.kind];
      const d = Math.hypot(it.x - _cv.x, it.z - _cv.z) - t.size * 0.5;
      if (d > R) return;
      if (t.tier > max) return void c.heavy++;
      cands.push({ it: { ...it }, d });
    });
    cands.sort((a, b) => a.d - b.d);
    const mouth = craneMouth(c);
    for (const { it } of cands) {
      if (inFlight >= 24) break;
      launch(it, 'gru', mouth, 3000, R, max, c);
      inFlight++;
    }
    // vortice di polvere sotto
    if (Math.random() < dt * 14) dust(_v.set(_cv.x + (Math.random() - 0.5) * R * 1.4, groundY(_cv.x, _cv.z) + 0.1, _cv.z + (Math.random() - 0.5) * R * 1.4), 0.5, 1);
    if (Math.random() < dt * 3) buzz(6);
  }
  // anello a terra: quanto aspira
  const ringOn = c === craneOn;
  c.m.ring.visible = ringOn;
  if (ringOn) {
    c.m.ring.position.set(_cv.x, groundY(_cv.x, _cv.z) + 0.12, _cv.z);
    c.m.ringMat.color.setHex(sucking ? 0xffb347 : 0xffffff);
    c.m.ringMat.opacity = sucking ? 0.75 : 0.35;
    c.m.ring.scale.setScalar(CRANE.SUCK_R * (1 + Math.sin(now * (sucking ? 14 : 4)) * 0.03));
  }
  c.m.suckGlow.emissiveIntensity = sucking ? 2 + Math.sin(now * 20) * 0.6 : 0;
  c.hop.glowMat.opacity = sucking ? 0.3 + Math.sin(now * 6) * 0.2 : 0;
  // balle dalla pressa alla pila, a ritmo di quanto arriva; crediti alla cassa comune a pacchetti
  if (c.baleAcc > 0 && now - c.sentAt > 0.35) {
    const st = c.st;
    stacks.set(st.i, s.pressed[st.i]);
    const from = new THREE.Vector3(c.hx, groundY(c.hx, c.hz) + 1.8, c.hz);
    fx.bale(from, stacks.top(st.i, new THREE.Vector3()), 1);
    c.press = 1;
    c.baleAcc = 0;
    c.sentAt = now;
  }
  if (c.acc > 0 && (c !== craneOn || now - craneSentAt > 1)) {
    coop?.lift(c.acc, c.accC);
    if (c.acc > 50) floatAt(c.hx, c.hz, '+' + fmtKg(c.accC) + ' crediti', c.acc > 500);
    c.acc = c.accC = 0;
    if (c === craneOn) craneSentAt = now;
  }
  c.press = Math.max(0, c.press - dt * 2.5);
  c.hop.plateTop.position.y = 0.45 + Math.sin(c.press * Math.PI) * 0.7;
}
let cranePoseAt = 0;
function updateCranes(dt: number) {
  let best: CraneSite | null = null, bd = 1e9;
  for (const c of cranes) {
    const md = Math.abs(c.st.x - P.x) + Math.abs(c.st.z - P.z);
    // da lontano restano pilone e braccio (punto di riferimento): pedana, pressa, bocchetta e tubo solo da vicino
    const near = md < 140 || c === craneOn;
    if (c.pad.group.visible !== near) c.pad.group.visible = c.hop.group.visible = c.m.hook.visible = c.m.cable.visible = c.m.trolley.visible = near;
    if (md < 180 || c === craneOn || c.remote || c.acc > 0) stepCrane(c, dt);
    const d = Math.hypot(c.px - P.x, c.pz - P.z);
    if (d < bd) {
      bd = d;
      best = c;
    }
    if (md < 40) c.pad.glowMat.opacity = c === craneOn ? 0.6 : Math.max(0, Math.min(1, 1 - (d - CRANE.PAD_R) / 4)) * (0.35 + Math.sin(now * 5) * 0.2);
  }
  if (craneOn) {
    const c = craneOn;
    c.m.hook.getWorldPosition(_cv);
    Object.assign(craneView, { mx: c.mx, mz: c.mz, hx: _cv.x, hz: _cv.z });
    $('craneStatus').innerHTML = craneStatus(c);
    if (coop && now - cranePoseAt > 0.12) {
      cranePoseAt = now;
      coop.crane({ c: c.st.i, y: c.ctl.yaw, r: c.ctl.r, h: c.ctl.h, k: craneSuck ? 1 : 0 });
    }
    if (bd > CRANE.PAD_R + 1.5) exitCrane(); // spinto via (non dovrebbe succedere)
    return;
  }
  if (!best) return;
  if (bd < CRANE.PAD_R - 0.3) {
    if (!craneIn && $('shop').hidden && !auto.st && !bot.on && started && !daily.active) {
      craneIn = true;
      if (!craneUnlocked()) toast(`La gru si sblocca al livello ${CRANE.LEVEL}: sei al ${s.fun.level}. Continua ad aspirare!`);
      else if (best.remote && now - best.remote.at < 3) toast(`Gru occupata: la sta guidando ${best.remote.nick}.`);
      else enterCrane(best);
    }
  } else if (bd > CRANE.PAD_R + 0.6) craneIn = false;
}
/** Coop: un altro giocatore guida una gru (c = isola, -1 = l'ha lasciata; k = 1 se aspira). */
function remoteCrane(pid: string, nick: string, m: { c: number; y: number; r: number; h: number; k: number }) {
  for (const c of cranes) if (c.remote?.pid === pid && c.st.i !== m.c) c.remote.at = -1e9; // ha lasciato quella di prima
  const c = cranes.find((x) => x.st.i === m.c);
  if (!c || c === craneOn) return;
  c.remote = { pid, nick, at: now, y: m.y, r: m.r, h: m.h, k: m.k };
}

// ---------- esplorazione ----------
/** In coop lo stato del gioco non si salva: l'esplorazione va in localStorage per stanza. */
const exploreKey = () => `trashme-explore-${coop?.code}${activeWorld() ? '-' + activeWorld() : ''}${activePlace() ? '-' + activePlace()!.id : ''}`;
function exploreCoopLoad() {
  try {
    const raw = localStorage.getItem(exploreKey());
    if (raw) return Object.assign(freshExplore(), JSON.parse(raw));
  } catch {}
  return freshExplore();
}
let exploreSavedAt = 0, exploreSaved = '';
function exploreCoopSave() {
  if (!coop?.code || now - exploreSavedAt < 3) return;
  exploreSavedAt = now;
  const v = JSON.stringify(s.explore);
  if (v === exploreSaved) return;
  exploreSaved = v;
  try {
    localStorage.setItem(exploreKey(), v);
  } catch {}
}
function nearestBench() {
  let best = benches[0], bd = 1e9;
  for (const b of benches) {
    const d = Math.hypot(b.x - P.x, b.z - P.z);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return { b: best, d: bd };
}
let towerFloors = -1;
/** Isola ecologica aperta più vicina. */
function nearestStation() {
  let best = stations[0], bd = 1e9;
  for (const st of stations) {
    if (!G.zoneOpen(field, st.zone)) continue;
    const d = Math.hypot(st.x - P.x, st.z - P.z);
    if (d < bd) {
      bd = d;
      best = st;
    }
  }
  return { st: best, d: bd };
}
// ciclo giorno-notte (src/daynight.ts): tinge cielo/nebbia/luci senza sostituirli, lucciole, lampioni
const dn = createDayNight({ scene, camera, renderer, hemi, sun, sunDir: SUN_DIR, bloom, stations, homeLamp: new THREE.Vector3(-3.4, 0, 0.4), low, q });
// freccia sopra Bidino verso l'isola più vicina, quando il cestino è quasi pieno
const arrow = new THREE.Group();
{
  const am = new THREE.MeshStandardMaterial({ color: 0xffcc33, emissive: 0xffaa00, emissiveIntensity: 0.6, roughness: 0.4 });
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 4), am);
  head.rotation.x = Math.PI / 2;
  head.position.z = 0.55;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.7), am);
  arrow.add(head, tail);
  arrow.visible = false;
  scene.add(arrow);
}
let fence: THREE.Object3D | null = null;
let fenceOpen = -1;
function syncFence() {
  const open = G.zonesOpen(field);
  if (open === fenceOpen) return;
  fenceOpen = open;
  if (fence) scene.remove(fence);
  fence = open < ZONES.length ? buildFence(ZONES[open - 1].r, ZONES[open].name, ZONES[open - 1].name, ZONES[open].unlock) : null;
  if (fence) scene.add(fence);
}

// ---------- stato ----------
let s: G.State = G.fresh();

// ---------- Bidino ----------
/** Fa girare un'animazione in tutti gli stati (fermo, in moto, aspira, a vari tempi): serve a optimizeModel. */
function exercise(anim: (t: number, dt: number, st: any) => void, extra: Record<string, unknown>[] = [{}]) {
  return () => {
    let t = 0;
    for (const x of extra)
      for (const speed of [0, 4])
        for (const sucking of [false, true])
          for (let i = 0; i < 6; i++) {
            t += 0.37;
            anim(t, 0.05, { speed, sucking, power: sucking ? 1 : 0, ...x });
          }
  };
}
// personaggio giocabile: Bidino o quelli comprati (stessa forma: mano per l'attrezzo, corpo, punto del mucchio)
type CharModel = { group: THREE.Group; hand: THREE.Object3D; body: THREE.Object3D; pile?: THREE.Object3D; head?: THREE.Object3D; anim(t: number, dt: number, st: { speed: number; sucking: boolean; riding: boolean }): void };
const MAKERS: Record<string, () => CharModel> = { bidino: makeBidino, cingo: makeCingo };
function buildChar(id: string): CharModel {
  const st = styleOf(s);
  return makeCharFor(id, st.hat, st.paint);
}
/** Personaggio con un certo stile (anche per gli altri giocatori in multiplayer). */
function makeCharFor(id: string, hat: string, paint: string): CharModel {
  const m = (MAKERS[id] || makeBidino)();
  // stile: vernice e cappello prima di fondere le parti; l'elica gira con l'animazione del personaggio
  const hatAnim = dressChar(m, id, hat, paint);
  if (hatAnim) {
    const a = m.anim;
    m.anim = (t, dt, x) => (a(t, dt, x), hatAnim(t, dt, x.speed, x.sucking));
  }
  optimizeModel(m.group, exercise(m.anim, [{ riding: false }, { riding: true }]), [m.hand, m.body, m.pile, m.head]);
  m.anim(0, 0.016, { speed: 0, sucking: false, riding: false });
  return m;
}
let charId = 'bidino';
let bidino = buildChar(charId);
scene.add(bidino.group);
/** Cambia personaggio: nuovo modello, l'attrezzo passa nella sua mano, il mucchio sul suo cassone. */
function setChar(id: string, restyle = false) {
  if (id === charId && !restyle) return; // restyle: stesso personaggio, cappello o vernice nuovi
  charId = id;
  bidino.group.removeFromParent();
  bidino = buildChar(id);
  scene.add(bidino.group);
  (bidino.pile || bidino.body).add(pile);
  toolId = '';
  equip();
}
let toolModel: ReturnType<typeof makeTool> | null = null;
let toolId = '';
function equip() {
  if (toolId === s.tool) return;
  toolId = s.tool;
  if (toolModel) toolModel.group.removeFromParent();
  toolModel = makeTool(s.tool);
  optimizeModel(toolModel.group, exercise(toolModel.anim), [toolModel.nozzle, toolModel.seat]);
  if (toolModel.mount === 'ride') {
    scene.add(toolModel.group);
    bidino.group.removeFromParent();
    (toolModel.seat || toolModel.group).add(bidino.group);
    bidino.group.position.set(0, 0, 0);
    bidino.group.rotation.set(0, 0, 0);
  } else {
    if (bidino.group.parent !== scene) {
      scene.add(bidino.group);
    }
    bidino.hand.add(toolModel.group);
  }
  renderToolCard();
}
const P = { x: 0, z: 6, h: Math.PI, vx: 0, vz: 0, speed: 0 };
const trail = createTrail(scene); // scia dello stile (src/trail.ts)
const _trailAt = new THREE.Vector3();
const root = () => (toolModel?.mount === 'ride' ? toolModel.group : bidino.group);

// ---------- camera ----------
const cam = { yaw: 0, pitch: 0.34, dist: 7, lift: 0, dragAt: -10, target: new THREE.Vector3() };

// ---------- input ----------
const keys = new Set<string>();
let mouseSuck = false, keySuck = false, padSuck = false;
const joy = { x: 0, y: 0 };
addEventListener('keydown', (e) => {
  if ((!started && !daily.active) || (e.target as HTMLElement)?.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (mapView.isOpen) {
    if (k === 'tab' || k === 'escape') (e.preventDefault(), mapView.close());
    return;
  }
  // officina aperta: Bidino resta fermo, i tasti muovono la selezione nel menu
  if (!$('shop').hidden) {
    if (shopKey(k, e.repeat)) e.preventDefault();
    return;
  }
  // alla gru: WASD/frecce la muovono (updateCranes), Spazio tenuto la cala e aspira, Esc esce
  if (craneOn) {
    keys.add(k);
    if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
    if (k === ' ') craneSuck = true; // tenuto: la bocchetta scende e aspira
    if (k === 'escape' || k === 'b' || k === 'tab') {
      e.preventDefault();
      exitCrane();
    }
    if (k === 'm') muteBtn();
    return;
  }
  keys.add(k);
  if (k === ' ') {
    keySuck = true;
    e.preventDefault();
  }
  if (daily.active) return void (k === 'm' && muteBtn()); // nella Sfida del giorno niente shop né Autista
  if (k === 'tab') {
    // mappa grande, ovunque (src/mapView.ts)
    e.preventDefault();
    mapView.toggle();
    return;
  }
  if (k === 'b') {
    e.preventDefault();
    if ($('shop').hidden) toast('Si compra in officina: al rifugio e accanto a ogni isola ecologica.');
    else closeShop();
  }
  if (k === 'escape') closeShop();
  if (k === 'e' && !e.repeat) autoUnload(true);
  if (!e.repeat) abil.key(k); // Q magnete, F onda d'urto (src/abilities.ts)
  if (k === 'm') muteBtn();
});
$('craneExit').addEventListener('click', () => exitCrane());
addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if (k === ' ') keySuck = craneSuck = false;
});
addEventListener('blur', () => {
  keys.clear();
  keySuck = mouseSuck = false;
});
let drag: { id: number; x: number; y: number; moved: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  if (!hasPad && e.button === 0) mouseSuck = true;
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  cam.yaw -= dx * 0.0055;
  cam.pitch = Math.min(1.25, Math.max(0.12, cam.pitch + dy * 0.004));
  cam.dragAt = now;
});
const endDrag = (e: PointerEvent) => {
  if (drag?.id === e.pointerId) drag = null;
  mouseSuck = false;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoom = Math.min(2.2, Math.max(0.55, zoom * (1 + Math.sign(e.deltaY) * 0.1)));
}, { passive: false });
let zoom = 1;

if (hasPad) {
  $('pad').hidden = false;
  $('help').hidden = true;
  $('dock').hidden = true;
  const joyEl = $('joy'), knob = $('knob');
  let jid = -1;
  const setJoy = (e: PointerEvent) => {
    const r = joyEl.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    joy.x = Math.abs(x) < 0.12 ? 0 : x;
    joy.y = Math.abs(y) < 0.12 ? 0 : y;
    knob.style.transform = `translate(${x * 36}px, ${y * 36}px)`;
  };
  joyEl.addEventListener('pointerdown', (e) => {
    initAudio();
    jid = e.pointerId;
    joyEl.setPointerCapture(e.pointerId);
    setJoy(e);
  });
  joyEl.addEventListener('pointermove', (e) => e.pointerId === jid && setJoy(e));
  const joyEnd = (e: PointerEvent) => {
    if (e.pointerId !== jid) return;
    jid = -1;
    joy.x = joy.y = 0;
    knob.style.transform = '';
  };
  joyEl.addEventListener('pointerup', joyEnd);
  joyEl.addEventListener('pointercancel', joyEnd);
  const sb = $('suckBtn');
  sb.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    initAudio();
    if (craneOn) {
      craneSuck = !craneSuck; // alla gru: giù e aspira / su
      sb.setAttribute('aria-pressed', String(craneSuck));
      return;
    }
    padSuck = !padSuck;
    sb.setAttribute('aria-pressed', String(padSuck));
  });
  $('goBtnM').addEventListener('click', () => autoUnload(true));
  resize();
}
const sucking = () => $('shop').hidden && !craneOn && ((hasPad ? padSuck : mouseSuck || keySuck) || bot.on);
// abilità attive (src/abilities.ts): bottoni nel dock e nella barra del telefono, effetti qui sotto
const abil = createAbilities({ scene, dock: $('dock'), padMid: document.querySelector('#pad .mid') as HTMLElement, use: useAbility, levels: () => s.ab });
const ABIL_SEEN = 'trashme-abil';
function useAbility(id: AbilityId) {
  if (!started || !toolModel) return false;
  const g = G.gear(s);
  const at = new THREE.Vector3(P.x, groundY(P.x, P.z), P.z);
  if (id === 'magnete') {
    sfx.magnet();
    buzz(40, 0);
    const rk = rankOf(s.ab, 'magnete');
    if (rk >= 2) fx.confetti(at.clone().setY(at.y + 1.2), 30 + rk * 25, 0.6 + rk * 0.1);
    if (rk >= 3) shake = Math.min(1, shake + 0.2 + rk * 0.05);
    return true;
  }
  // onda d'urto: tutto quello che c'è nel raggio, anche un livello sopra l'attrezzo, finché ci sta nel cestino
  const md = abMods(s.ab), rk = rankOf(s.ab, 'onda');
  const R = shockRadius(g.radius) * md.ondaR;
  let space = g.bin - s.bin;
  for (const f of flyers) if (f.by === 'me') space -= f.kg;
  if (space <= g.bin * 0.01) {
    sfx.cantAfford();
    toast('Cestino pieno: prima scarica, poi l’onda d’urto.');
    return false;
  }
  const cand: Item[] = [];
  field.near(P.x, P.z, R, (it) => {
    if (TRASH[it.kind].tier <= g.tier + md.ondaTier && Math.hypot(it.x - P.x, it.z - P.z) <= R) cand.push({ ...it });
  });
  cand.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
  const nz = toolModel.nozzle, to = () => nz.getWorldPosition(new THREE.Vector3());
  let n = 0;
  for (const it of cand) {
    if (n >= md.ondaMax) break;
    const kg = TRASH[it.kind].kg;
    if (kg > space && (n > 0 || s.bin > 0 || kg > g.bin * 1.5)) continue;
    launch(it, 'me', to, g.pull * 4, R, g.tier + md.ondaTier);
    space -= kg;
    n++;
  }
  abil.shockwave(at, R);
  shake = Math.min(1.6, shake + 0.7 + rk * 0.12);
  // ranghi alti: l'onda diventa una festa di paese
  if (rk >= 2) fx.confetti(at.clone().setY(at.y + 1), 40 + rk * 30, 0.8 + rk * 0.15);
  if (rk >= 4) for (let i = 0; i < rk - 2; i++) fireworks.launch(P.x + (Math.random() - 0.5) * R, at.y, P.z + (Math.random() - 0.5) * R, 8 + Math.random() * 10);
  toolKick = 1;
  sfx.shock();
  buzz([50, 30, 90], 0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, r = R * (0.5 + Math.random() * 0.4);
    const x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
    dust(new THREE.Vector3(x, groundY(x, z) + 0.4, z), 1.1, 2);
  }
  sparks.burst(at.clone().setY(at.y + 0.6), 50, 'metal', 1.4);
  if (!n) toast('Onda d’urto a vuoto: qui non c’è niente da strappare.');
  return true;
}

// ---------- Sfida del giorno (src/daily.ts): arena a parte, il mondo resta fermo finché non torni ----------
const daily = createDaily({
  renderer, pass: renderPass, camera, cam, zoom: () => zoom, now: () => now, hasPad, low,
  input: () => {
    let ix = joy.x, iz = joy.y;
    if (keys.has('w') || keys.has('arrowup')) iz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iz += 1;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    return { ix, iz, suck: hasPad ? padSuck : mouseSuck || keySuck, aim: !hasPad && (mouseSuck || keySuck) };
  },
  onEnter: () => {
    closeShop();
    $('title').hidden = true;
    auto.st = null;
  },
  onExit: () => {
    // i robot del mondo intanto hanno lavorato (tutte le zone, anche quella dove sei)
    if (started) {
      G.work(s, field, now - workAt, 1, abstractItem);
      workAt = now;
    } else $('title').hidden = false;
  },
});

// ---------- volo dei rifiuti verso il bocchettone ----------
type Flyer = { mesh: THREE.Object3D; kind: number; kg: number; t: number; pull: number; dur: number; from: THREE.Vector3; to: () => THREE.Vector3; spin: THREE.Vector3; q0: THREE.Quaternion; s0: number; by: 'me' | Robo | 'net' | 'gru'; crane?: CraneSite; id: number; free: boolean; dustT: number; broken?: number }; // 'net' = raccolto da un altro giocatore (multiplayer)

// ---------- vibrazione (solo telefono) ----------
let buzzAt = 0;
function buzz(p: number | number[], gap = 0.06) {
  if (!hasPad || isMuted() || !navigator.vibrate || now - buzzAt < gap) return;
  buzzAt = now;
  try {
    navigator.vibrate(p);
  } catch {}
}
const flyers: Flyer[] = [];
const flyerPool = new Map<number, THREE.Object3D[]>();
// i rifiuti in volo sono istanze, una InstancedMesh per tipo (un draw call per tipo, non per pezzo)
const flyInst = new Map<number, THREE.InstancedMesh>();
function getMesh(kind: number) {
  const pool = flyerPool.get(kind) || [];
  return pool.pop() || new THREE.Object3D();
}
function freeMesh(kind: number, m: THREE.Object3D) {
  let pool = flyerPool.get(kind);
  if (!pool) flyerPool.set(kind, (pool = []));
  pool.push(m);
}
function drawFlyers() {
  for (const im of flyInst.values()) im.count = 0;
  for (const f of flyers) {
    if (f.broken !== undefined) continue; // spaccato: volano i suoi pezzi (frags)
    let im = flyInst.get(f.kind);
    if (!im) {
      im = new THREE.InstancedMesh(trashGeometry(TRASH[f.kind].id), trashMaterial, 192);
      im.castShadow = true;
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      scene.add(im);
      flyInst.set(f.kind, im);
    }
    if (im.count >= 192) continue;
    f.mesh.updateMatrix();
    im.setMatrixAt(im.count++, f.mesh.matrix);
  }
  for (const im of flyInst.values()) {
    im.visible = im.count > 0;
    if (im.count) im.instanceMatrix.needsUpdate = true;
  }
}
const _m4 = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3();
function launch(it: Item, by: Flyer['by'], to: () => THREE.Vector3, pullKgS: number, radius: number, toolTier = 6, crane?: CraneSite) {
  const t = TRASH[it.kind];
  view.matrix(it, _m4);
  // multiplayer: il raccolto va anche agli altri (tranne quelli arrivati da loro)
  if (!(coop ? coop.removeAs(by === 'me' || by === 'gru' ? 'p' : by === 'net' ? '' : 'r', it) : field.remove(it.id, it))) return;
  view.hide(it.id);
  if (isBig(it.id)) terrain.bigGone(it.id - BIG_BASE);
  const m = getMesh(it.kind);
  _m4.decompose(m.position, m.quaternion, m.scale);
  const d = m.position.distanceTo(to());
  // ogni pezzo fa un po' di resistenza prima di staccarsi: poca se l'attrezzo è molto più forte
  const easy = toolTier - t.tier >= 2 ? 0.35 : 1;
  const minPull = (t.tier === 0 ? 0.04 : t.tier <= 1 ? 0.07 : 0.06 + 0.05 * t.tier) * easy; // minuzie: quasi subito
  flyers.push({
    free: false, dustT: 0,
    mesh: m, kind: it.kind, kg: t.kg, t: 0, pull: Math.max(minPull, Math.min(4, t.kg / Math.max(0.01, pullKgS)) * (t.tier <= 1 ? 0 : 1)), dur: (0.28 + 0.4 * Math.min(1, d / Math.max(2, radius)) + t.tier * 0.06) * (t.tier === 0 ? 0.7 : 1),
    from: m.position.clone(), to, spin: new THREE.Vector3(hash(it.id, 90) - 0.5, hash(it.id, 91) - 0.5, hash(it.id, 92) - 0.5).multiplyScalar(14 / (1 + t.tier)),
    q0: m.quaternion.clone(), s0: m.scale.x, by, id: it.id, crane,
  });
  if (t.tier >= 3 || flyers.length < 25) dust(m.position, 0.4 + t.size * 0.8, 3);
}
const easeIn = (x: number) => x * x * x;
function updateFlyers(dt: number) {
  for (let i = flyers.length - 1; i >= 0; i--) {
    const f = flyers[i];
    if (f.broken !== undefined) continue;
    f.t += dt;
    const target = f.to();
    const tr = TRASH[f.kind];
    if (f.t < f.pull) {
      const k = f.t / f.pull;
      f.mesh.position.copy(f.from);
      _v2.subVectors(target, f.from).setY(0).normalize();
      if (tr.tier <= 1) {
        // i leggeri svolazzano: saltello e giravolta
        f.mesh.position.y += Math.sin(k * Math.PI) * 0.18;
        _q.setFromAxisAngle(_v2, Math.sin(k * Math.PI * 2) * 0.6);
        f.mesh.quaternion.copy(_q).multiply(f.q0);
        continue;
      }
      // resiste: si inclina verso il bocchettone, trema sempre più forte, si stira e si stacca da terra
      const amp = 1 + k * 2.5, sz = 1 + tr.size * 0.3;
      f.mesh.position.y += k * k * 0.35 * sz;
      f.mesh.position.addScaledVector(_v2, k * k * 0.12 * sz);
      f.mesh.position.x += Math.sin(f.t * 61) * 0.02 * amp;
      f.mesh.position.z += Math.cos(f.t * 53) * 0.02 * amp;
      _v.set(_v2.z, 0, -_v2.x); // asse orizzontale perpendicolare alla direzione del risucchio
      _q.setFromAxisAngle(_v, -(k * k * 0.4 + Math.sin(f.t * 38) * 0.05 * amp));
      f.mesh.quaternion.copy(_q).multiply(f.q0);
      const st = 1 + k * 0.14 + Math.sin(f.t * 30) * 0.04 * k;
      f.mesh.scale.set(f.s0 / Math.sqrt(st), f.s0 * st, f.s0 / Math.sqrt(st));
      // terra che si smuove sotto
      f.dustT -= dt;
      if (f.dustT <= 0) {
        f.dustT = 0.12 - k * 0.07;
        _v.copy(f.from).setY(groundY(f.from.x, f.from.z) + 0.05);
        dust(_v, 0.25 + tr.size * 0.5, 1);
        if (tr.tier >= 3) clods(_v, 1 + (k > 0.6 ? 1 : 0), 0.6 + tr.size * 0.4);
        if (f.by === 'me') sfx.strain(tr.tier, k);
      }
      continue;
    }
    if (!f.free) {
      // strappo: zolle, polvere, suono, vibrazione; i colossi fanno tremare la camera
      f.free = true;
      if (tr.tier >= 2) {
        _v.copy(f.from).setY(groundY(f.from.x, f.from.z) + 0.05);
        clods(_v, 2 + tr.tier * 2, 0.7 + tr.size * 0.5);
        dust(_v, 0.4 + tr.size, 2 + tr.tier);
        const near = f.by === 'me' || Math.hypot(f.from.x - P.x, f.from.z - P.z) < 25;
        if (near) sfx.rip(MAT[tr.id], tr.tier);
        if (f.by === 'me') {
          if (tr.tier >= 3) buzz(8 + tr.tier * 6);
          if (tr.tier >= 4) shake = Math.min(1, shake + 0.06 * tr.tier);
        }
      }
      f.from.copy(f.mesh.position);
      f.q0.copy(f.mesh.quaternion);
      // gli ingombranti si spaccano nei loro pezzi e arrivano un pezzo alla volta
      if (piecesFor(tr.tier, isBig(f.id))) {
        breakApart(f);
        continue;
      }
    }
    const k = Math.min(1, (f.t - f.pull) / f.dur);
    const e = easeIn(k) * 0.85 + k * 0.15;
    // arco: prima si alza, poi infila il bocchettone
    _v.lerpVectors(f.from, target, e);
    _v.y += Math.sin(k * Math.PI) * (0.6 + f.from.distanceTo(target) * 0.12);
    f.mesh.position.copy(_v);
    const ft = f.t - f.pull;
    _q.setFromEuler(new THREE.Euler(f.spin.x * ft, f.spin.y * ft, f.spin.z * ft));
    f.mesh.quaternion.copy(f.q0).multiply(_q);
    // stiramento verso la fine, poi sparisce dentro
    const sq = 1 - Math.pow(k, 4) * 0.92;
    f.mesh.scale.set(f.s0 * sq, f.s0 * sq * (1 + k * 0.6), f.s0 * sq);
    if (k >= 1) {
      flyers.splice(i, 1);
      freeMesh(f.kind, f.mesh);
      arrive(f);
    }
  }
}

// ---------- smontare: i pezzi di un ingombrante spaccato ----------
type Frag = { mesh: THREE.Mesh; f: Flyer; kg: number; v: THREE.Vector3; w: THREE.Vector3; t: number; wait: number; fly: boolean; t0: number; dur: number; from: THREE.Vector3; q0: THREE.Quaternion; s0: number; half: number };
const frags: Frag[] = [];
const _ax = new THREE.Vector3();
function breakApart(f: Flyer) {
  const tr = TRASH[f.kind];
  const pieces = splitGeometry(tr.id, trashGeometry(tr.id), piecesFor(tr.tier, isBig(f.id)));
  if (!pieces.length) return void (f.broken = undefined);
  f.broken = pieces.length;
  f.mesh.scale.setScalar(f.s0);
  f.mesh.updateMatrix();
  const center = f.mesh.position;
  const share = f.kg / pieces.length;
  const near = f.by === 'me' || Math.hypot(center.x - P.x, center.z - P.z) < 40;
  pieces.forEach((pc, i) => {
    const mesh = new THREE.Mesh(pc.geo, trashMaterial);
    mesh.castShadow = near;
    mesh.position.copy(pc.offset).applyMatrix4(f.mesh.matrix);
    mesh.quaternion.copy(f.mesh.quaternion);
    mesh.scale.setScalar(f.s0);
    scene.add(mesh);
    // via dal centro, un po' in alto; i pezzi grossi meno veloci
    const dir = _v.subVectors(mesh.position, center).setY(0);
    if (dir.lengthSq() < 1e-4) dir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    dir.normalize();
    const pow = (2 + Math.random() * 2.5) * (1 + 0.12 * Math.max(0, tr.tier - 3));
    frags.push({
      mesh, f, kg: share, t: 0, fly: false, t0: 0, dur: 0.4,
      v: new THREE.Vector3(dir.x * pow, 2.6 + Math.random() * 2.8, dir.z * pow),
      w: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9),
      wait: 0.5 + i * 0.075 + Math.random() * 0.15,
      from: new THREE.Vector3(), q0: new THREE.Quaternion(), s0: f.s0, half: pc.r * f.s0 * 0.45,
    });
  });
  // scintille dal metallo, schegge dal vetro, nuvola dal resto
  const mat = MAT[tr.id];
  if (near) {
    _v.copy(center).setY(center.y + 0.2);
    if (mat === 'metal' || mat === 'tech') sparks.burst(_v, 12 + tr.tier * 5, 'metal', 1 + tr.size * 0.15);
    else if (mat === 'glass') sparks.burst(_v, 16, 'glass');
    dust(_v, 0.6 + tr.size * 0.6, 3 + tr.tier);
  }
}
function updateFrags(dt: number) {
  for (let i = frags.length - 1; i >= 0; i--) {
    const fr = frags[i], m = fr.mesh;
    fr.t += dt;
    if (!fr.fly) {
      // rimbalza: gravità, terra, attrito
      fr.v.y -= 16 * dt;
      m.position.addScaledVector(fr.v, dt);
      const wl = fr.w.length();
      if (wl > 0.01) m.quaternion.premultiply(_q.setFromAxisAngle(_ax.copy(fr.w).multiplyScalar(1 / wl), wl * dt));
      const gy = groundY(m.position.x, m.position.z) + fr.half;
      if (m.position.y < gy) {
        m.position.y = gy;
        if (fr.v.y < -2.5) {
          dust(m.position, 0.3 + fr.half, 1);
          if (fr.f.by === 'me' && Math.random() < 0.5) sfx.hit(MAT[TRASH[fr.f.kind].id], 1, 0);
        }
        fr.v.y *= -0.3;
        fr.v.x *= 0.62;
        fr.v.z *= 0.62;
        fr.w.multiplyScalar(0.6);
      }
      if (fr.t >= fr.wait) {
        fr.fly = true;
        fr.t0 = fr.t;
        fr.from.copy(m.position);
        fr.q0.copy(m.quaternion);
        fr.dur = 0.28 + Math.min(0.35, fr.from.distanceTo(fr.f.to()) * 0.04);
      }
      continue;
    }
    const k = Math.min(1, (fr.t - fr.t0) / fr.dur);
    const e = easeIn(k) * 0.85 + k * 0.15;
    const target = fr.f.to();
    _v.lerpVectors(fr.from, target, e);
    _v.y += Math.sin(k * Math.PI) * (0.4 + fr.from.distanceTo(target) * 0.1);
    m.position.copy(_v);
    m.quaternion.copy(fr.q0).multiply(_q.setFromAxisAngle(_ax.set(0.3, 1, 0.2).normalize(), k * 6));
    const sq = 1 - Math.pow(k, 4) * 0.92;
    m.scale.setScalar(fr.s0 * sq);
    if (k >= 1) {
      frags.splice(i, 1);
      scene.remove(m);
      const f = fr.f;
      f.broken!--;
      f.kg = Math.max(0, f.kg - fr.kg);
      const last = f.broken === 0;
      arrive(f, { kg: fr.kg, last });
      if (last) {
        const j = flyers.indexOf(f);
        if (j >= 0) flyers.splice(j, 1);
        freeMesh(f.kind, f.mesh);
      }
    }
  }
}

// ---------- fx: sbuffi di polvere ----------
const PUFFS = 220;
const puffMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 1, transparent: true, opacity: 0.75, depthWrite: false }), PUFFS);
puffMesh.frustumCulled = false;
puffMesh.count = PUFFS;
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
function updatePuffs(dt: number) {
  for (let i = 0; i < PUFFS; i++) {
    const o = puffs[i];
    if (o.t > o.life) {
      puffMesh.setMatrixAt(i, _m4.makeScale(0, 0, 0));
      continue;
    }
    o.t += dt;
    o.p.addScaledVector(o.v, dt);
    o.v.multiplyScalar(1 - dt * 2);
    const k = o.t / o.life;
    _sc.setScalar(o.s * (0.5 + k) * (1 - k * k));
    puffMesh.setMatrixAt(i, _m4.compose(o.p, _q.identity(), _sc));
  }
  puffMesh.instanceMatrix.needsUpdate = true;
}

// ---------- fx: zolle di terra e ciuffi d'erba che saltano via ----------
const CLODS = 260;
const clodMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.06, 0), new THREE.MeshStandardMaterial({ roughness: 1 }), CLODS);
clodMesh.frustumCulled = false;
clodMesh.castShadow = false;
scene.add(clodMesh);
const clodCol = [new THREE.Color(0x6b4b2e), new THREE.Color(0x8a6a44), new THREE.Color(0x5d8f3a), new THREE.Color(0x4a3524)];
const clodArr = Array.from({ length: CLODS }, () => ({ t: 9, life: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1, r: new THREE.Vector3() }));
for (let i = 0; i < CLODS; i++) {
  clodMesh.setMatrixAt(i, _m4.makeScale(0, 0, 0));
  clodMesh.setColorAt(i, clodCol[i % clodCol.length]);
}
let clodI = 0;
function clods(p: THREE.Vector3, n: number, power: number) {
  for (let i = 0; i < n; i++) {
    const o = clodArr[clodI++ % CLODS];
    o.t = 0;
    o.life = 0.7 + Math.random() * 0.5;
    o.p.copy(p);
    const a = Math.random() * Math.PI * 2, h = 0.8 + Math.random() * 1.6;
    o.v.set(Math.cos(a) * (0.6 + Math.random()) * power, h * 2.2 * power, Math.sin(a) * (0.6 + Math.random()) * power);
    o.s = (0.6 + Math.random() * 1.2) * Math.min(2.5, 0.7 + power);
    o.r.set(Math.random() * 9, Math.random() * 9, Math.random() * 9);
  }
}
function updateClods(dt: number) {
  for (let i = 0; i < CLODS; i++) {
    const o = clodArr[i];
    if (o.t > o.life) {
      if (o.t < 99) {
        clodMesh.setMatrixAt(i, _m4.makeScale(0, 0, 0));
        o.t = 99;
      }
      continue;
    }
    o.t += dt;
    o.v.y -= 14 * dt;
    o.p.addScaledVector(o.v, dt);
    const gy = groundY(o.p.x, o.p.z) + 0.03;
    if (o.p.y < gy) {
      o.p.y = gy;
      o.v.set(o.v.x * 0.4, Math.abs(o.v.y) * 0.25, o.v.z * 0.4);
    }
    const k = o.t / o.life;
    _sc.setScalar(o.s * (k > 0.75 ? (1 - k) * 4 : 1));
    _q.setFromEuler(new THREE.Euler(o.r.x * o.t, o.r.y * o.t, o.r.z * o.t));
    clodMesh.setMatrixAt(i, _m4.compose(o.p, _q, _sc));
  }
  clodMesh.instanceMatrix.needsUpdate = true;
}

// ---------- arrivo nel bocchettone: soldi, suoni, scritte ----------
let gainAcc = 0, gainAt = 0;
/** Un rifiuto (o, se spaccato, uno dei suoi pezzi: `part`) entra nel bocchettone. Il rifiuto conta una volta sola
 * (album, missioni a pezzi, carta del colosso) all'ultimo pezzo; peso, combo e xp arrivano pezzo per pezzo. */
function arrive(f: Flyer, part?: { kg: number; last: boolean }) {
  const t = TRASH[f.kind];
  const kg = part ? part.kg : f.kg;
  const whole = !part || part.last;
  if (f.by === 'gru') return void (f.crane && craneGain(f.crane, f.kind, kg, whole)); // dalla gru dritto nella pressa
  if (f.by === 'me') G.stash(s, kg);
  else if (f.by !== 'net') earnBots(kg);
  const nz = f.to();
  if (t.tier >= 3 || flyers.length < 25) dust(nz, 0.25 + (part ? 1 : t.tier) * 0.12, 2); // a raffica: niente sbuffo per ogni briciola
  if (f.by === 'me') {
    sfx.hit(MAT[t.id], part && !part.last ? Math.max(1, t.tier - 2) : t.tier, combo + 1);
    if (t.tier >= 2) buzz(t.tier >= 4 && whole ? [25, 30, 40] : 4 + Math.min(t.tier, 3) * 3, t.tier >= 4 && whole ? 0 : 0.06);
    toolKick = Math.min(1, toolKick + 0.25 + (part ? 0.15 : t.tier * 0.1));
    gainAcc += kg;
    // combo: pezzi uno dopo l'altro senza pause
    combo++;
    comboT = 1.4;
    s.binBonus += kg * F.comboBonus(combo);
    const fn = s.fun;
    if (combo > fn.bestCombo) fn.bestCombo = combo;
    comboShow();
    if (combo === F.FRENZY_AT && frenzyCd <= 0) startFrenzy();
    const ups = F.addXp(fn, kg);
    if (ups) levelUp();
    for (const m of fn.missions) {
      if (m.kind === 'kg') m.got += kg;
      if (m.kind === 'combo') m.got = Math.max(m.got, combo);
    }
    if (!whole) return;
    fn.counts[t.id] = (fn.counts[t.id] || 0) + 1;
    for (const m of fn.missions) {
      if (m.kind === 'kind' && m.ref === t.id) m.got++;
      if (m.kind === 'big' && t.tier >= 3) m.got++;
    }
    const st = F.STAR_STEPS(t.id);
    if (st.includes(fn.counts[t.id])) sideNote('Album', `${t.name} ×${fn.counts[t.id]}`, '★'.repeat(F.stars(t.id, fn.counts[t.id])));
    if (fov < 6 && t.tier >= 4) fov += 1.5 + t.tier * 0.5;
    const first = !s.seen.includes(t.id);
    if (first) s.seen.push(t.id);
    if (t.tier >= 4 || first) bigCard(t.name, part ? t.kg : f.kg, first);
    if (t.tier >= 4) {
      sfx.bigOne();
      shake = Math.min(1, shake + 0.15 * (t.tier - 2));
    }
  } else if (Math.hypot(nz.x - P.x, nz.z - P.z) < 30 && Math.random() < 0.5) sfx.hit(MAT[t.id], Math.min(6, t.tier + 1), 0);
}
let toolKick = 0, shake = 0, fov = 0;

// ---------- combo e frenesia ----------
let combo = 0, comboT = 0, frenzy = 0, frenzyCd = 0, comboShown = 0, comboBumpAt = 0;
function comboShow() {
  const el = $('combo');
  el.hidden = combo < 3;
  if (combo < 3) return;
  $('comboN').textContent = '×' + combo;
  $('comboW').textContent = F.comboWord(combo);
  $('comboB').textContent = `+${Math.round(F.comboBonus(combo) * 100)}% crediti`;
  // il "bump" del contatore al massimo ~8 volte al secondo: rifarlo a ogni pezzo costa un reflow (col Magnete 100+/s)
  if (combo !== comboShown && performance.now() - comboBumpAt > 120) {
    comboShown = combo;
    comboBumpAt = performance.now();
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }
  el.classList.toggle('hot', combo >= 25);
  el.classList.toggle('fire', combo >= F.FRENZY_AT);
  for (const [n, w] of F.COMBO_TIERS) if (combo === n) {
    banner(w, `combo ×${n}`);
    sfx.treasureAppear();
  }
}
function updateCombo(dt: number) {
  if (comboT > 0) {
    comboT -= dt;
    $('comboT').style.width = Math.max(0, (comboT / 1.4) * 100) + '%';
    if (comboT <= 0) {
      if (combo >= 10) toast(`Combo ×${combo} finita · bonus nel cestino`);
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
}
function startFrenzy() {
  frenzy = 9;
  document.body.classList.add('frenzy');
  banner('SUPER ASPIRA!', 'portata ×1,5 · flusso ×2 per 9 secondi');
  fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.5, P.z), 80, 1.1);
  sfx.reborn();
  fov += 8;
}

// ---------- livelli, missioni, trofei ----------
let hop = 0;
function levelUp() {
  const fn = s.fun;
  const reward = Math.max(5, G.gear(s).bin * 0.5) * G.creditMult(s);
  s.kg += reward;
  coop?.bonus(reward); // multiplayer: nel salvadanaio comune
  buzz([40, 60, 40, 60, 120], 0);
  banner(`LIVELLO ${fn.level}!`, `${F.title(fn.level)} · +${fmtKg(reward)} crediti`);
  if (fn.level >= CRANE.LEVEL && !localStorage.getItem('trashme-gru')) {
    localStorage.setItem('trashme-gru', '1');
    banner('GRU SBLOCCATE!', 'Sali sulla pedana GRU dietro le isole ecologiche: la bocchetta gigante aspira anche gli ingombranti.');
  }
  fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.2, P.z), 100, 1);
  sfx.reborn();
  hop = 1;
  levelHud(true);
}
function levelHud(pop = false) {
  const fn = s.fun;
  $('lvN').textContent = String(fn.level);
  $('lvT').textContent = F.title(fn.level);
  $('lvBar').style.width = (Math.min(1, F.levelProgress(fn)) * 100).toFixed(1) + '%';
  if (pop) {
    $('lv').classList.remove('bump');
    void $('lv').offsetWidth;
    $('lv').classList.add('bump');
  }
}
let mRng = 1;
const rnd = () => ((mRng = (mRng * 16807) % 2147483647) / 2147483647);
function fillMissions() {
  const fn = s.fun;
  mRng = 1 + fn.seq * 7919;
  while (fn.missions.length < 3)
    fn.missions.push(F.newMission(fn, { tier: G.gear(s).tier, zonesOpen: G.zonesOpen(field), zonePct: (z) => field.zonePct(z), bin: G.gear(s).bin, rnd }));
}
const doneAt = new Map<string, number>();
function updateMissions() {
  const fn = s.fun;
  for (const m of fn.missions) if (m.kind === 'zone') m.got = Math.floor(field.zonePct(m.zone!) * 100);
  for (const m of fn.missions) {
    if (m.got >= m.target && !doneAt.has(m.id)) {
      doneAt.set(m.id, now);
      const c = m.reward * G.creditMult(s);
      s.kg += c;
      coop?.bonus(c);
      fn.missionsDone++;
      sfx.treasure();
      const el = document.querySelector<HTMLElement>(`[data-m="${m.id}"]`);
      if (el) coinFly(el, 8);
      toast(`Missione compiuta: ${m.text} · +${fmtKg(c)}`);
      F.addXp(fn, m.reward * 0.5) && levelUp();
    }
  }
  // le compiute restano 1,5 s in verde, poi arriva la prossima
  const before = fn.missions.length;
  fn.missions = fn.missions.filter((m) => !(doneAt.has(m.id) && now - doneAt.get(m.id)! > 1.5));
  if (fn.missions.length < before) fillMissions();
  renderMissions();
}
let missionSig = '';
function renderMissions() {
  const fn = s.fun;
  const sig = fn.missions.map((m) => `${m.id}:${Math.floor(Math.min(m.got, m.target) * 100 / m.target)}:${doneAt.has(m.id)}`).join('|');
  if (sig === missionSig) return;
  missionSig = sig;
  const box = $('missions');
  for (const el of [...box.children] as HTMLElement[]) if (!fn.missions.some((m) => m.id === el.dataset.m)) el.remove();
  for (const m of fn.missions) {
    let d = box.querySelector<HTMLElement>(`[data-m="${m.id}"]`);
    if (!d) {
      d = document.createElement('div');
      d.className = 'mis';
      d.dataset.m = m.id;
      d.innerHTML = `<div class="mt"></div><div class="bar"><i></i></div><div class="mr"></div>`;
      (d.querySelector('.mt') as HTMLElement).textContent = m.text;
      box.appendChild(d);
    }
    d.classList.toggle('done', doneAt.has(m.id));
    (d.querySelector('i') as HTMLElement).style.width = Math.min(100, (m.got / m.target) * 100) + '%';
    const unit = m.kind === 'kg' ? ' kg' : m.kind === 'zone' ? '%' : '';
    (d.querySelector('.mr') as HTMLElement).textContent = doneAt.has(m.id) ? 'FATTO!' : `${Math.floor(Math.min(m.got, m.target)).toLocaleString('it-IT')}/${m.target.toLocaleString('it-IT')}${unit} · premio ${fmtKg(m.reward * G.creditMult(s))}`;
  }
}
function sideNote(label: string, name: string, desc: string, icon = '★', cls = '') {
  const el = document.createElement('div');
  el.className = 'trophy ' + cls;
  el.innerHTML = '<div class="ti"></div><div><div class="tl"></div><div class="tn"></div><div class="td"></div></div>';
  (el.querySelector('.ti') as HTMLElement).textContent = icon;
  (el.querySelector('.tl') as HTMLElement).textContent = label;
  (el.querySelector('.tn') as HTMLElement).textContent = name;
  (el.querySelector('.td') as HTMLElement).textContent = desc;
  const box = $('trophies');
  box.appendChild(el);
  while (box.children.length > 3) box.firstElementChild!.remove();
  setTimeout(() => el.remove(), 4200);
}
function trophies() {
  const won = F.checkTrophies(s.fun, {
    comboNow: combo, bots: BOTS.reduce((a, b) => a + G.botCount(s, b.id), 0), zonesOpen: G.zonesOpen(field),
    worldPct: field.cleanedKg() / field.total0, tools: s.tools, events: s.surprise.events, bosses: s.surprise.bossDone.length,
  });
  for (const t of won) {
    sideNote('Trofeo sbloccato', t.name, t.desc, '🏆', 'gold');
    sfx.upgrade();
  }
}
/** Banner grande al centro (combo, livelli, traguardi di zona). */
// Banner e cartellini al centro passano in coda: uno alla volta, mai sovrapposti.
let centerBusy = 0;
const centerQ: [() => void, number][] = [];
function center(show: () => void, ms: number) {
  const now = performance.now();
  if (now >= centerBusy && !centerQ.length) {
    centerBusy = now + ms;
    show();
    return;
  }
  if (centerQ.length < 3) centerQ.push([show, ms]);
}
function pumpCenter() {
  if (!centerQ.length || performance.now() < centerBusy) return;
  const [show, ms] = centerQ.shift()!;
  centerBusy = performance.now() + ms;
  show();
}
function banner(title: string, sub: string) {
  center(() => showBanner(title, sub), 1700);
}
function showBanner(title: string, sub: string) {
  const el = $('banner');
  cardEl?.remove();
  $('bnT').textContent = title;
  $('bnS').textContent = sub;
  el.hidden = false;
  el.classList.remove('go');
  void el.offsetWidth;
  el.classList.add('go');
  clearTimeout((banner as any).t);
  (banner as any).t = setTimeout(() => (el.hidden = true), 2000);
}
/** Confronti col mondo vero: a ogni soglia di tonnellate raccolte, "come il Brasile in un'ora". */
type Cmp = { t: number; s: string };
const cmpList = (): Cmp[] => ((s.fun as any).cmp ??= []);
function worldCompare() {
  const t = s.total / 1000;
  let step = -1;
  for (const x of CMP_STEPS) if (t >= x) step = x;
  const list = cmpList();
  if (step < 0 || (list.length && list[list.length - 1].t >= step)) return;
  const phrase = comparisons(step, list.slice(-5).map((c) => placeOf(c.s)))[0];
  list.push({ t: step, s: phrase });
  // un salvataggio vecchio che arriva già lontano festeggia solo l'ultima soglia
  banner(`${fmtKg(step * 1000)} raccolti`, phrase);
  sfx.upgrade();
}
/** Monete che volano da un elemento (o un punto) al contatore dei crediti. */
function coinFly(from: HTMLElement | { x: number; y: number }, n: number) {
  const r0 = from instanceof HTMLElement ? from.getBoundingClientRect() : { left: from.x, top: from.y, width: 0, height: 0 };
  const r1 = $('cash').getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const c = document.createElement('div');
    c.className = 'coin';
    const x0 = r0.left + r0.width / 2 + (Math.random() - 0.5) * 40, y0 = r0.top + r0.height / 2 + (Math.random() - 0.5) * 20;
    c.style.left = x0 + 'px';
    c.style.top = y0 + 'px';
    document.body.appendChild(c);
    const dx = r1.left + r1.width / 2 - x0, dy = r1.top + r1.height / 2 - y0;
    c.animate(
      [{ transform: 'translate(-50%,-50%) scale(.6)' }, { transform: `translate(calc(-50% + ${dx * 0.3}px), calc(-50% + ${dy * 0.3 - 60}px)) scale(1.2)`, offset: 0.35 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.7)` }],
      { duration: 650 + i * 60, easing: 'cubic-bezier(.5,0,.6,1)' },
    ).onfinish = () => {
      c.remove();
      $('cashChip').classList.remove('bump');
      void $('cashChip').offsetWidth;
      $('cashChip').classList.add('bump');
      if (i % 2 === 0) sfx.pop(1);
    };
  }
}
/** Traguardi del 10% per zona. */
function milestones() {
  const fn = s.fun;
  for (let z = 0; z < G.zonesOpen(field); z++) {
    const p = Math.floor(field.zonePct(z) * 10);
    const was = fn.milestones[z] ?? 0;
    if (p > was) {
      fn.milestones[z] = p;
      if (p >= 1) {
        banner(`${ZONES[z].name.toUpperCase()} ${p * 10}%`, p >= 10 ? 'zona completamente pulita!' : 'continua così');
        fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.5, P.z), p >= 10 ? 160 : 50, p >= 10 ? 1.3 : 0.9);
        sfx.reborn();
      }
    }
  }
}

// ---------- rifiuto d'oro ----------
type Gold = { mesh: THREE.Mesh; x: number; z: number; t: number; kind: number; flying: number };
let gold: Gold | null = null, goldNext = q.has('gold') ? 2 : 35;
function updateGold(dt: number, g: ReturnType<typeof G.gear>, on: boolean, cx: number, cz: number) {
  goldNext -= dt;
  if (tut.active()) goldNext = Math.max(goldNext, 30); // tutorial: niente distrazioni
  if (!gold && goldNext <= 0) {
    goldNext = 60 + Math.random() * 70;
    const kinds = TRASH.map((t, i) => ({ t, i })).filter((k) => k.t.tier <= Math.min(4, g.tier));
    const k = kinds[Math.floor(Math.random() * kinds.length)];
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * 6.28, r = 14 + Math.random() * 22 + g.radius;
      const x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
      if (zoneDist(x, z) > ZONES[G.zonesOpen(field) - 1].r - 3 || Math.hypot(x, z) > 740) continue;
      const m = new THREE.Mesh(trashGeometry(k.t.id), fx.goldMat);
      m.scale.setScalar(TOON[k.t.tier] * 1.4);
      m.castShadow = true;
      scene.add(m);
      gold = { mesh: m, x, z, t: 0, kind: k.i, flying: -1 };
      toast(`Un ${k.t.name} d’oro è comparso! Segui il raggio giallo`);
      sfx.treasureAppear();
      break;
    }
  }
  if (!gold) {
    fx.gold(null);
    return;
  }
  gold.t += dt;
  const y = groundY(gold.x, gold.z);
  if (gold.flying >= 0) {
    gold.flying += dt / 0.7;
    const nz = toolModel!.nozzle.getWorldPosition(new THREE.Vector3());
    const k = Math.min(1, gold.flying);
    gold.mesh.position.lerpVectors(new THREE.Vector3(gold.x, y + 0.5, gold.z), nz, k * k);
    gold.mesh.position.y += Math.sin(k * Math.PI) * 1.5;
    gold.mesh.rotation.y += dt * 20;
    gold.mesh.scale.setScalar(TOON[TRASH[gold.kind].tier] * 1.4 * (1 - k * 0.85));
    if (k >= 1) {
      const c = Math.max(G.gear(s).tier === 0 ? 0 : 10, G.gear(s).bin * 1.5) * G.creditMult(s); // Bocchetta: premio piccolo
      s.kg += c;
      coop?.bonus(c);
      s.fun.golden++;
      for (const m of s.fun.missions) if (m.kind === 'gold') m.got++;
      F.addXp(s.fun, c * 0.3) && levelUp();
      bigCard(`${TRASH[gold.kind].name} d’oro!`, c, false);
      const v = nz.clone().project(camera), r = canvas.getBoundingClientRect();
      coinFly({ x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }, 12);
      fx.confetti(nz, 140, 1);
      sfx.treasure();
      scene.remove(gold.mesh);
      gold = null;
      fx.gold(null);
    }
    return;
  }
  const life = Math.max(0, Math.min(1, (60 - gold.t) / 5));
  gold.mesh.position.set(gold.x, y + 0.5 + Math.sin(gold.t * 2.5) * 0.25, gold.z);
  gold.mesh.rotation.y = gold.t * 1.8;
  fx.gold(gold.mesh.position, life);
  if (on && Math.hypot(gold.x - cx, gold.z - cz) < g.radius + 0.8) gold.flying = 0;
  if (gold.t > 60) {
    scene.remove(gold.mesh);
    gold = null;
    fx.gold(null);
  }
}

// ---------- il cestino si vede: rifiuti che traboccano dal secchio di Bidino ----------
const pile = new THREE.Group();
{
  const kinds = ['lattina', 'sacco', 'pacco', 'bottiglia', 'patatine', 'pizza', 'lattina2', 'bicchiere', 'sacco', 'prongles', 'pacco', 'scarpa', 'bottiglia2', 'nutolla'];
  kinds.forEach((id, i) => {
    const m = new THREE.Mesh(trashGeometry(id), trashMaterial);
    const a = i * 2.4, r = 0.1 + (i % 4) * 0.07;
    m.position.set(Math.cos(a) * r, 0.84 + Math.floor(i / 4) * 0.12, Math.sin(a) * r - 0.05);
    m.rotation.set(Math.random() * 3, Math.random() * 6, Math.random() * 3);
    m.userData.s = (id === 'sacco' || id === 'pacco' ? 0.55 : 1.2) / 0.5;
    m.scale.setScalar(0);
    pile.add(m);
  });
  (bidino.pile || bidino.body).add(pile);
}
function updatePile(dt: number) {
  const k = Math.min(1, s.bin / G.gear(s).bin);
  const n = pile.children.length;
  pile.children.forEach((m, i) => {
    const want = k * n > i + 0.3 ? m.userData.s : 0;
    const cur = m.scale.x;
    m.scale.setScalar(cur + (want - cur) * Math.min(1, dt * 12));
  });
  pile.rotation.y = Math.sin(now * 3) * 0.05 * k;
}

// ---------- robot ----------
type Robo = { lvl: number; model: ReturnType<typeof makeRobot>; bot: Bot; zone: number; x: number; z: number; h: number; budget: number; rate: number; target: Item | null; wander: [number, number] | null; stuck: number; v: number };
let robos: Robo[] = [];
let crewKey = '';
function syncRobots(force = false) {
  const zHere = Math.max(0, zoneAt(P.x, P.z));
  const cr = G.crews(s, field).filter((c) => c.zone === zHere);
  const key = zHere + '|' + cr.map((c) => `${c.bot.id}:${c.n}:${c.rate.toFixed(3)}`).join(',');
  if (key === crewKey && !force) return;
  crewKey = key;
  const old = robos;
  robos = [];
  for (const c of cr) {
    const show = c.bot.id === 'droni' || c.bot.id === 'dirigibile' ? 1 : Math.min(c.n, 3);
    const lvl = G.botLevel(G.botCount(s, c.bot.id)); // livello del tipo: cambia il modello
    for (let i = 0; i < show; i++) {
      const prev = old.find((r) => r.bot.id === c.bot.id && r.lvl === lvl && !robos.includes(r));
      if (prev) {
        old.splice(old.indexOf(prev), 1);
        prev.rate = c.rate / show;
        prev.zone = c.zone;
        robos.push(prev);
        continue;
      }
      const model = decorateRobot(makeRobot(c.bot.id), lvl);
      optimizeModel(model.group, exercise(model.anim), [model.nozzle]);
      scene.add(model.group);
      // nasce vicino a Bidino, dentro la zona
      const a = Math.random() * Math.PI * 2, r = 10 + Math.random() * 25;
      let x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r;
      if (zoneAt(x, z) !== c.zone) {
        x = P.x;
        z = P.z;
      }
      robos.push({ lvl, model, bot: c.bot, zone: c.zone, x, z, h: a, budget: 0, rate: c.rate / show, target: null, wander: null, stuck: 0, v: 0 });
    }
  }
  for (const r of old) scene.remove(r.model.group);
}
const _it = {} as Item;
/** Kg dei robot: crediti subito (in multiplayer li paga il server, solo dall'host). */
function earnBots(kg: number) {
  const k0 = s.kg;
  G.earn(s, kg);
  coop?.robots(kg, s.kg - k0);
}
function updateRobots(dt: number) {
  // multiplayer: i robot li fa lavorare solo l'host; gli altri li vedono girare (i raccolti arrivano dal server)
  const vis = !!coop && !coop.host;
  for (const r of robos) {
    if (!vis) r.budget += r.rate * dt;
    const R = 1.2 + r.bot.tier * 0.9 + (r.model.hover ? 6 : 0);
    // trova il prossimo rifiuto aspirabile vicino
    if (!r.target || field.isRemoved(r.target.id)) {
      r.target = null;
      let best = 1e9;
      for (const rad of [12, 30]) {
        field.near(r.x, r.z, rad, (it) => {
          if (TRASH[it.kind].tier > r.bot.tier || zoneAt(it.x, it.z) !== r.zone) return;
          const d = Math.hypot(it.x - r.x, it.z - r.z);
          if (d < best) {
            best = d;
            r.target = { ...it };
          }
        });
        if (r.target) break;
      }
    }
    let tx: number, tz: number;
    if (r.target) {
      tx = r.target.x;
      tz = r.target.z;
    } else {
      if (!r.wander || Math.hypot(r.wander[0] - r.x, r.wander[1] - r.z) < 3) {
        const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 40;
        r.wander = [r.x + Math.cos(a) * d, r.z + Math.sin(a) * d];
        if (zoneAt(r.wander[0], r.wander[1]) !== r.zone) r.wander = [P.x + (Math.random() - 0.5) * 30, P.z + (Math.random() - 0.5) * 30];
      }
      [tx, tz] = r.wander;
    }
    const dx = tx - r.x, dz = tz - r.z, d = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    let dh = want - r.h;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    r.h += dh * Math.min(1, dt * 3);
    const go = d > R * 0.6 ? r.bot.speed * (1 - Math.min(0.8, Math.abs(dh))) : 0;
    r.v += (go - r.v) * Math.min(1, dt * 3);
    r.x += Math.sin(r.h) * r.v * dt;
    r.z += Math.cos(r.h) * r.v * dt;
    // aspira tutto ciò che ha a portata, finché ha "budget"
    let suckNow = false;
    if (r.budget > 0) {
      const inFlight = flyers.filter((f) => f.by === r).length;
      let room = 3 + r.bot.tier * 2 - inFlight;
      if (room > 0)
        field.near(r.x + Math.sin(r.h) * R * 0.5, r.z + Math.cos(r.h) * R * 0.5, R, (it) => {
          if (room <= 0 || r.budget <= 0) return;
          const t = TRASH[it.kind];
          if (t.tier > r.bot.tier || zoneAt(it.x, it.z) !== r.zone) return;
          Object.assign(_it, it);
          r.budget -= t.kg;
          room--;
          suckNow = true;
          const nz = r.model.nozzle;
          launch(_it, r, () => nz.getWorldPosition(new THREE.Vector3()), t.kg * 3, R);
        });
      // robot troppo veloci per muoversi davvero: il resto lo puliscono "fuori scena" nella stessa zona
      if (r.budget > r.rate * 3) {
        const extra = r.budget - r.rate * 1.5;
        const got = field.sweep(r.zone, extra, r.bot.tier, abstractItem);
        earnBots(got);
        r.budget -= extra;
      }
    }
    const y = groundY(r.x, r.z) + (r.model.hover || 0) + (r.model.hover ? Math.sin(now * 1.3 + r.h) * 0.4 : 0);
    r.model.group.position.set(r.x, y, r.z);
    r.model.group.rotation.y = r.h;
    r.model.anim(now, dt, { speed: Math.abs(r.v), sucking: suckNow || r.budget > 0 || (vis && !!r.target) });
  }
}
/** Un rifiuto tolto "fuori scena" (robot di altre zone, gioco chiuso). */
function abstractItem(it: Item) {
  view.hide(it.id);
  if (isBig(it.id)) terrain.bigGone(it.id - BIG_BASE);
}

// ---------- Bidino: movimento e risucchio ----------
let now = 0;
const flowLoad = { v: 0 };
let heavyHintAt = -99;
function updatePlayer(dt: number) {
  const g = G.gear(s);
  if (frenzy > 0) {
    g.radius *= 1.5;
    g.flow *= 2;
    g.pull *= 2;
  }
  const magnet = abil.active('magnete');
  if (magnet) {
    const md = abMods(s.ab);
    g.radius *= MAGNET.radius * md.magR;
    g.flow *= MAGNET.flow * md.magPull;
    g.pull *= MAGNET.pull * md.magPull;
  }
  const reach = magnet ? 0 : 0.45; // col magnete il risucchio è tutto attorno a Bidino, non davanti
  let ix = 0, iz = 0;
  if (keys.has('w') || keys.has('arrowup')) iz -= 1;
  if (keys.has('s') || keys.has('arrowdown')) iz += 1;
  if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
  if (keys.has('d') || keys.has('arrowright')) ix += 1;
  ix += joy.x;
  iz += joy.y;
  if (!$('shop').hidden || craneOn) ix = iz = 0; // in officina e alla gru Bidino sta fermo sulla pedana
  if (auto.st) {
    if (ix || iz) {
      auto.st = null;
      toast('Guida a mano');
    } else [ix, iz] = autoInput(dt);
  }
  if (bot.on) [ix, iz] = bot.input();
  const il = Math.hypot(ix, iz);
  if (il > 1) {
    ix /= il;
    iz /= il;
  }
  // relativo alla camera
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  const mx = ix * cy + iz * sy, mz = -ix * sy + iz * cy;
  const sp = g.speed * (auto.st ? 1.5 : sucking() ? 0.8 : 1);
  P.vx += (mx * sp - P.vx) * Math.min(1, dt * 8);
  P.vz += (mz * sp - P.vz) * Math.min(1, dt * 8);
  let nx = P.x + P.vx * dt, nz = P.z + P.vz * dt;
  // recinto della prima zona chiusa e bordo del mondo
  const open = G.zonesOpen(field);
  const lim = (x: number, z: number) => zoneDist(x, z) < ZONES[open - 1].r - 1.2 && Math.hypot(x, z) < 745;
  if (!lim(nx, nz)) {
    if (lim(nx, P.z)) nz = P.z;
    else if (lim(P.x, nz)) nx = P.x;
    else {
      nx = P.x;
      nz = P.z;
    }
  }
  // non si attraversano gli ingombranti che non si riescono ad aspirare (Cingo ci passa sopra: rollOver = quanto sale)
  let rollOver = 0;
  field.near(nx, nz, 2.5, (it) => {
    const t = TRASH[it.kind];
    if (t.tier < 4 || t.tier <= g.tier) return;
    const dx = nx - it.x, dz = nz - it.z, d = Math.hypot(dx, dz), r = t.size * 0.9 + 0.4;
    if (G.rollsOver(s)) {
      if (d < r) rollOver = Math.max(rollOver, Math.sin(Math.min(1, 1 - d / r) * Math.PI * 0.5) * Math.min(0.9, t.size * 0.6));
      return;
    }
    if (d < r && d > 1e-3) {
      nx = it.x + (dx / d) * r;
      nz = it.z + (dz / d) * r;
    }
  });
  [nx, nz] = collide(nx, nz, 0.7); // case, muri, palazzi dello scenario (worlds.ts)
  for (const c of HOME_COL) {
    if (Math.abs(nx - c.x) > 5 || Math.abs(nz - c.z) > 5) continue;
    const dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz), m = c.r + 0.7;
    if (d < m && d > 1e-4) {
      nx = c.x + (dx / d) * m;
      nz = c.z + (dz / d) * m;
    }
  }
  P.x = nx;
  P.z = nz;
  P.speed = Math.hypot(P.vx, P.vz);
  // direzione: dove va; mentre aspira col mouse guarda dove guarda la camera (mira)
  let want = P.h;
  if (P.speed > 0.3) want = Math.atan2(P.vx, P.vz);
  if (!hasPad && (mouseSuck || keySuck) && !bot.on) want = cam.yaw + Math.PI;
  let dh = want - P.h;
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  P.h += dh * Math.min(1, dt * 10);
  const rt = root();
  hop = Math.max(0, hop - dt * 1.6);
  const hk = 1 - hop;
  rt.position.set(P.x, groundY(P.x, P.z) + (hop > 0 ? Math.sin(hk * Math.PI) * 1.2 : 0) + rollOver, P.z);
  rt.rotation.y = P.h + (hop > 0 ? hk * Math.PI * 2 : 0);

  // risucchio
  const on = sucking() || magnet;
  let mine = 0, mineKg = 0;
  for (const f of flyers)
    if (f.by === 'me') {
      if (!(g.tier > 0 && TRASH[f.kind].tier === 0)) mine++; // minuzie: fuori dal flusso degli attrezzi veri (vedi sotto)
      mineKg += f.kg;
    }
  const full = s.bin + mineKg >= g.bin * 0.999;
  if (full && s.bin >= g.bin * 0.98 && !fullWarned) {
    fullWarned = true;
    sfx.cantAfford();
    buzz([60, 50, 60], 0);
    toast(G.hasPerk(s, 'corriere') ? 'Cestino pieno! Arriva il drone corriere…' : 'Cestino pieno! Portalo a scaricare: segui la freccia.');
  }
  if (s.bin < g.bin * 0.5) fullWarned = false;
  if (on && toolModel && !full) {
    const cx = P.x + Math.sin(P.h) * g.radius * reach, cz = P.z + Math.cos(P.h) * g.radius * reach;
    const cand: Item[] = [];
    let heavy: Item | null = null;
    field.near(cx, cz, g.radius, (it) => {
      const d = Math.hypot(it.x - cx, it.z - cz);
      if (d > g.radius + TRASH[it.kind].size * 0.5) return;
      if (TRASH[it.kind].tier > g.tier) {
        if (!heavy) heavy = { ...it };
        return;
      }
      cand.push({ ...it });
    });
    cand.sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
    let room = g.flow - mine;
    const nz = toolModel.nozzle;
    const to = () => nz.getWorldPosition(new THREE.Vector3());
    let space = g.bin - s.bin - mineKg;
    // le minuzie (forza 0) con un attrezzo vero volano dentro in più, senza occupare il flusso (fino a 2× flusso a frame)
    let freeMicro = g.tier > 0 ? g.flow * 2 : 0;
    for (const it of cand) {
      if (room <= 0 && freeMicro <= 0) break;
      const micro = freeMicro > 0 && TRASH[it.kind].tier === 0;
      if (room <= 0 && !micro) continue;
      const kg = TRASH[it.kind].kg;
      if (kg > space && (s.bin + mineKg > 0 || kg > g.bin * 1.5)) continue; // non ci sta: prima si scarica
      launch(it, 'me', to, g.pull, g.radius, g.tier);
      space -= kg;
      if (micro) freeMicro--;
      else room--;
    }
    if (heavy && !cand.length && now - heavyHintAt > 6) {
      heavyHintAt = now;
      const need = TOOLS.find((t) => t.tier >= TRASH[(heavy as Item).kind].tier);
      toast(`${TRASH[(heavy as Item).kind].name}: troppo pesante. Serve ${need ? need.name : 'un attrezzo più forte'}.`);
    }
  }
  updateBin(dt, g.bin);
  {
    const cx = P.x + Math.sin(P.h) * g.radius * reach, cz = P.z + Math.cos(P.h) * g.radius * reach;
    updateGold(dt, g, on && !full, cx, cz);
    const nzp = toolModel ? toolModel.nozzle.getWorldPosition(_v2) : _v2.set(P.x, 1, P.z);
    fx.setSwirl(on && !full, _v.set(cx, groundY(cx, cz), cz), nzp, g.radius, frenzy > 0);
  }
  updatePile(dt);
  flowLoad.v += ((mine / Math.max(1, g.flow)) - flowLoad.v) * Math.min(1, dt * 6);
  setSuck(on, flowLoad.v, Math.min(1, TOOLS.findIndex((t) => t.id === s.tool) / (TOOLS.length - 1)));
  toolKick *= Math.exp(-dt * 8);
  const riding = toolModel?.mount === 'ride';
  bidino.anim(now, dt, { speed: P.speed, sucking: on, riding });
  for (const a of abil.update(dt, g.tier, rt.position, g.radius, true)) {
    const seen = (localStorage.getItem(ABIL_SEEN) || '').split(',');
    if (seen.includes(a.id)) continue;
    localStorage.setItem(ABIL_SEEN, [...seen.filter(Boolean), a.id].join(','));
    banner(`Nuova abilità: ${a.name}`, `${a.desc} ${hasPad ? 'Bottone nella barra in basso.' : `Tasto ${a.key}.`}`);
  }
  toolModel?.anim(now, dt, { speed: P.speed, sucking: on, power: Math.min(1, flowLoad.v + toolKick) });
}

// ---------- cestino: scarico alle isole ecologiche ----------
let fullWarned = false, unloading = false, unloadGot = 0, unloadFl = 0, courierT = 0;
function updateBin(dt: number, cap: number) {
  const { st, d } = nearestStation();
  // scarico: dentro l'anello dell'isola il cestino si svuota in ~2 s
  const at = d < STATION_R;
  if (at && s.bin > 0) {
    if (!unloading) {
      unloading = true;
      unloadGot = 0;
    }
    const k = Math.max(cap / 2, 0.5) * dt;
    const b0 = s.bin;
    const c = G.unload(s, k);
    coop?.unloadPart(b0 - s.bin, c);
    // la pressa: i kg restano all'isola come balle
    s.pressed[st.i] = (s.pressed[st.i] || 0) + (b0 - s.bin);
    stacks.set(st.i, s.pressed[st.i]);
    unloadGot += c;
    unloadFl += dt;
    if (unloadFl > 0.12) {
      unloadFl = 0;
      const from = new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.2, P.z);
      fx.bale(from, stacks.top(st.i, new THREE.Vector3()), 1);
      sfx.pop(1 + Math.floor(Math.random() * 3));
      dust(new THREE.Vector3(st.x + (Math.random() - 0.5) * 5, groundY(st.x, st.z) + 2, st.z + (Math.random() - 0.5) * 3), 0.6, 2);
    }
    if (s.bin <= 0) finishUnload();
  } else if (unloading) finishUnload();
  // drone corriere (bonus): svuota quando è pieno, ovunque
  if (G.hasPerk(s, 'corriere') && s.bin >= cap * 0.98 && !at) {
    courierT += dt;
    if (courierT > 4) {
      courierT = 0;
      dust(new THREE.Vector3(P.x, groundY(P.x, P.z) + 2.5, P.z), 0.8, 8);
      const b0 = s.bin;
      const c = G.unload(s, s.bin);
      coop?.unloadPart(b0, c);
      coop?.unloadDone();
      s.pressed[st.i] = (s.pressed[st.i] || 0) + b0; // il drone porta il carico all'isola più vicina
      stacks.set(st.i, s.pressed[st.i]);
      sfx.upgrade();
      floatAt(P.x, P.z, '+' + fmtKg(c) + ' crediti', true);
      save();
    }
  } else courierT = 0;
  // freccia: quando il cestino è quasi pieno (o pieno di roba e fermo lontano)
  let show = s.bin >= cap * 0.85 && !at && !(G.hasPerk(s, 'corriere'));
  let tx = st.x, tz = st.z;
  // appena c'è qualcosa da comprare la freccia indica l'officina più vicina (per 10 s, poi restano i fari)
  if (!show && benchAlert && now < benchArrowUntil && $('shop').hidden) {
    const nb = nearestBench();
    if (nb.d > BENCH_PAD + 1) {
      show = true;
      tx = nb.b.x;
      tz = nb.b.z;
    }
  }
  arrow.visible = show;
  if (show) {
    const gy = groundY(P.x, P.z);
    arrow.position.set(P.x, gy + 2.4 + (toolModel?.mount === 'ride' ? 2 : 0) + Math.sin(now * 4) * 0.15, P.z);
    arrow.rotation.y = Math.atan2(tx - P.x, tz - P.z);
    arrow.scale.setScalar(1 + G.gear(s).radius * 0.05);
  }
  for (const x of stations) {
    // da lontano resta solo il faro: le piazzole sono 20 mesh l'una
    const near = Math.abs(x.x - P.x) + Math.abs(x.z - P.z) < 260;
    if (x.group.userData.near !== near) {
      x.group.userData.near = near;
      for (const c of x.group.children) if (c !== x.beam) c.visible = near;
    }
    const k = s.bin / cap;
    (x.beam.material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.3 * k * k;
    x.beam.visible = G.zoneOpen(field, x.zone);
    x.ring.scale.setScalar(1 + Math.sin(now * 3) * 0.03);
  }
}
function finishUnload() {
  unloading = false;
  coop?.unloadDone(); // multiplayer: lo scarico va nel salvadanaio comune
  if (unloadGot > 0) {
    sfx.upgrade();
    buzz([30, 40, 30, 40, 90], 0);
    bigCard('Scaricato!', unloadGot, false);
    s.fun.unloads++;
    for (const m of s.fun.missions) if (m.kind === 'unload') m.got++;
    const r = canvas.getBoundingClientRect();
    coinFly({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, 10);
    fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1, P.z), 50, 0.7);
    save();
  }
  unloadGot = 0;
}
function floatAt(x: number, z: number, text: string, big: boolean) {
  const v = new THREE.Vector3(x, groundY(x, z) + 2, z).project(camera);
  const r = canvas.getBoundingClientRect();
  floater(r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height, text, big);
}

// ---------- camera ----------
function updateCamera(dt: number) {
  const g = G.gear(s);
  // apertura: con gli attrezzi piccoli la camera sta bassa e vicina (Bidino minuscolo, il mondo enorme); si allarga
  // con la portata fino al Dysan, poi come prima. small: 0 Bocchetta … 1 da portata 2,6 m in su
  const small = THREE.MathUtils.smoothstep(g.radius, 0.8, 2.6);
  const base = THREE.MathUtils.lerp(2.9, (toolModel?.mount === 'ride' ? 9 : 5.5) + g.radius * 0.7, small);
  const dist = THREE.MathUtils.lerp(THREE.MathUtils.lerp(base * zoom * (1 + cam.lift * 6) * (1 + camAim.back), 6.2, benchK), (15 + Math.hypot(craneView.hx - craneView.mx, craneView.hz - craneView.mz) * 0.45) * (camera.aspect < 1 ? 1.7 : 1), craneK); // in verticale più lontano: il gancio sta in alto // camAim: inquadra il boss (src/events.ts); benchK: officina
  // senza toccare la camera per un po', si rimette dietro a Bidino quando cammina
  if (now - cam.dragAt > 1.5 && P.speed > 1 && !(mouseSuck || keySuck)) {
    const behind = P.h + Math.PI;
    let d = behind - cam.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    cam.yaw += d * Math.min(1, dt * 0.8);
  }
  const pitch = THREE.MathUtils.lerp(THREE.MathUtils.lerp(Math.max(0.06, cam.pitch - 0.14 * (1 - small) + cam.lift * (1.2 - cam.pitch) - camAim.tilt), 0.2, benchK), 0.5, craneK);
  cam.target.lerp(_v.set(P.x, groundY(P.x, P.z) + THREE.MathUtils.lerp(0.55, 1.1 + g.radius * 0.08, small), P.z), Math.min(1, dt * 10));
  // all'officina: la camera si mette davanti al banco e lo tiene a sinistra, libero dal pannello (su telefono al centro)
  benchK += ((atBench ? 1 : 0) - benchK) * Math.min(1, dt * 4);
  if (benchK > 0.001) {
    cam.target.lerp(_v.set(benchCam.x, groundY(benchCam.x, benchCam.z) + 1.5, benchCam.z), benchK * Math.min(1, dt * 6));
    let dy = benchCam.yaw - cam.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    cam.yaw += dy * benchK * Math.min(1, dt * 5);
    cam.dragAt = now;
  }
  // alla gru: la camera sta dietro al pilone e guarda il gancio
  craneK += ((craneOn ? 1 : 0) - craneK) * Math.min(1, dt * 3);
  if (craneK > 0.001) {
    const V = craneView;
    // di lato al braccio, dalla parte della pedana: il pilone resta fuori dall'inquadratura
    const tx = V.mx * 0.25 + V.hx * 0.75, tz = V.mz * 0.25 + V.hz * 0.75;
    cam.target.lerp(_v.set(tx, groundY(tx, tz) + 1.5, tz), craneK * Math.min(1, dt * 5));
    const side = ((V.hx - V.mx) * (P.z - V.mz) - (V.hz - V.mz) * (P.x - V.mx)) > 0 ? 1 : -1;
    let dy = Math.atan2(V.mx - V.hx, V.mz - V.hz) + side * 0.75 - cam.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    cam.yaw += dy * craneK * Math.min(1, dt * 3);
    cam.dragAt = now;
  }
  const cp = Math.cos(pitch);
  camera.position.set(cam.target.x + Math.sin(cam.yaw) * cp * dist, cam.target.y + Math.sin(pitch) * dist, cam.target.z + Math.cos(cam.yaw) * cp * dist);
  const gy = groundY(camera.position.x, camera.position.z) + 0.6;
  if (camera.position.y < gy) camera.position.y = gy;
  // la camera bassa dell'apertura non entra nel rifugio (casetta 5,6 × 4 m, alta ~3,5): passa sopra il tetto
  if (Math.abs(camera.position.x) < 3.2 && camera.position.z > -4.4 && camera.position.z < 0.4) camera.position.y = Math.max(camera.position.y, groundY(0, 0) + 4);
  if (activePlace()) {
    // luogo vero: se un palazzo sta tra Bidino e la camera, la camera si avvicina (veloce) e poi torna (piano)
    let hit = 1;
    const c = camera.position, tg = cam.target;
    for (let k = 2; k <= 16; k++) {
      const t = k / 16, x = tg.x + (c.x - tg.x) * t, y = tg.y + (c.y - tg.y) * t, z = tg.z + (c.z - tg.z) * t;
      if (y < buildingTop(x, z) + 0.6) {
        hit = Math.max(0.14, t - 0.1);
        break;
      }
    }
    camWall = hit < camWall ? hit : camWall + (hit - camWall) * Math.min(1, dt * 1.5);
    if (camWall < 0.999) c.set(tg.x + (c.x - tg.x) * camWall, tg.y + (c.y - tg.y) * camWall, tg.z + (c.z - tg.z) * camWall);
  }
  if (shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.3;
    camera.position.y += (Math.random() - 0.5) * shake * 0.3;
    shake *= Math.exp(-dt * 6);
  }
  // inquadratura da film: lo sguardo punta un po' sopra Bidino, che sta nel terzo basso, e lascia vedere l'orizzonte
  // (meno quando la camera sale: recupero a gioco chiuso, boss)
  camera.lookAt(_v.copy(cam.target).setY(cam.target.y + dist * 0.2 * (1 - Math.min(1, cam.lift * 3)) * (1 - camAim.back) * (1 - craneK * 0.8)));
  const wantFov = 55 + fov + (frenzy > 0 ? 6 : 0);
  if (Math.abs(camera.fov - wantFov) > 0.05) {
    camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 6);
    camera.updateProjectionMatrix();
  }
  fov *= Math.exp(-dt * 3);
  // ombre attorno a Bidino, agganciate ai texel (niente tremolio)
  const half = Math.min(90, 26 + g.radius * 1.6) * (1 + cam.lift * 2);
  const sc = sun.shadow.camera;
  if (sc.right !== half) {
    sc.left = sc.bottom = -half;
    sc.right = sc.top = half;
    sc.near = 1;
    sc.far = 600;
    sc.updateProjectionMatrix();
  }
  const texel = (half * 2) / sun.shadow.mapSize.x;
  const ox = craneK > 0.5 ? craneView.hx : P.x, oz = craneK > 0.5 ? craneView.hz : P.z; // alla gru le ombre seguono il gancio
  const fx = Math.round(ox / texel) * texel, fz = Math.round(oz / texel) * texel;
  sun.target.position.set(fx, groundY(ox, oz), fz);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 250);
}

// ---------- Autista (bonus, tasto E): naviga all'isola ecologica più vicina e scarica ----------
const auto = { st: null as (typeof stations)[number] | null, checkAt: 0, lastD: 0, side: 0, sideT: 0 };
function autoUnload(fromKey: boolean) {
  if (!started) return;
  if (!G.hasPerk(s, 'autista')) {
    if (fromKey) toast(`Bonus «Autista»: ${fmtKg(PERKS.find((p) => p.id === 'autista')!.cost)} nello shop`);
    return;
  }
  if (auto.st) {
    auto.st = null;
    toast('Guida a mano');
    return;
  }
  if (s.bin <= 0) return toast('Il cestino è vuoto'), undefined;
  const { st, d } = nearestStation();
  auto.st = st;
  auto.checkAt = now;
  auto.lastD = d;
  auto.side = 0;
  sfx.tab();
  toast(`Vado a scaricare: ${Math.round(d)} m`);
}
/** Input (in coordinate camera) verso l'isola; se non si avvicina, scarta di lato per un po'. */
function autoInput(dt: number): [number, number] {
  const st = auto.st!;
  const dx = st.x - P.x, dz = st.z - P.z, d = Math.hypot(dx, dz) || 1;
  if (d < STATION_R * 0.55) {
    // dentro l'anello: aspetta che lo scarico finisca
    if (s.bin <= 0 && !unloading) auto.st = null;
    return [0, 0];
  }
  if (now - auto.checkAt > 0.8) {
    if (auto.lastD - d < 0.6 && auto.sideT <= 0) {
      auto.side = Math.random() < 0.5 ? -1 : 1;
      auto.sideT = 1.2;
    }
    auto.lastD = d;
    auto.checkAt = now;
  }
  let wx = dx / d, wz = dz / d;
  if (auto.sideT > 0) {
    auto.sideT -= dt;
    wx += -dz / d * auto.side * 1.2;
    wz += dx / d * auto.side * 1.2;
  }
  const l = Math.hypot(wx, wz) || 1;
  wx /= l;
  wz /= l;
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  return [wx * cy - wz * sy, wx * sy + wz * cy];
}
$('binChip').addEventListener('click', () => autoUnload(false));

// ---------- autopilota per test e video (?bot) ----------
const bot = {
  on: q.has('bot'),
  a: 0,
  going: false,
  input(): [number, number] {
    // spirale larga attorno al rifugio, sempre aspirando
    // cestino pieno: va a scaricare, poi riprende la spirale
    const cap = G.gear(s).bin;
    if (s.bin >= cap * 0.95) this.going = true;
    if (this.going && s.bin <= 0) this.going = false;
    let tx: number, tz: number;
    if (this.going) {
      const { st } = nearestStation();
      tx = st.x;
      tz = st.z;
    } else {
      // il bersaglio gira al passo di Bidino (con la Bocchetta lenta non lo seminava), spire ~3 m
      const r = 10 + this.a * 1.5;
      this.a += Math.min(0.004, (G.gear(s).speed * 0.7) / 60 / (3 * r));
      tx = Math.cos(this.a * 3) * r;
      tz = Math.sin(this.a * 3) * r;
    }
    const dx = tx - P.x, dz = tz - P.z, l = Math.hypot(dx, dz) || 1;
    // input in coordinate camera
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    const wx = dx / l, wz = dz / l;
    return [wx * cy - wz * sy, wx * sy + wz * cy];
  },
};

// ---------- HUD ----------
const floaters = $('floaters');
function floater(x: number, y: number, text: string, big = false) {
  const el = document.createElement('div');
  el.className = 'fl' + (big ? ' big' : '');
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  floaters.appendChild(el);
  setTimeout(() => el.remove(), 1000);
}
let cardEl: HTMLElement | null = null;
function bigCard(name: string, kg: number, first: boolean) {
  center(() => showCard(name, kg, first), 1300);
}
function showCard(name: string, kg: number, first: boolean) {
  cardEl?.remove();
  const el = document.createElement('div');
  el.className = 'card-pop';
  el.innerHTML = `${first ? '<div class="n">NUOVO</div>' : ''}<div class="t"></div><div class="k"></div>`;
  (el.querySelector('.t') as HTMLElement).textContent = name;
  (el.querySelector('.k') as HTMLElement).textContent = '+' + fmtKg(kg);
  document.body.appendChild(el);
  cardEl = el;
  setTimeout(() => el.remove(), 2200);
}
function toast(text: string) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), 3400);
}
const modalQ: { eyebrow: string; title: string; big?: string; text: string; ok?: string; then?: () => void }[] = [];
function modal(m: (typeof modalQ)[number]) {
  modalQ.push(m);
  if (modalQ.length === 1) showModal();
}
function showModal() {
  const m = modalQ[0];
  if (!m) return;
  $('mEyebrow').textContent = m.eyebrow;
  $('mTitle').textContent = m.title;
  $('mBig').textContent = m.big || '';
  $('mBig').hidden = !m.big;
  $('mText').textContent = m.text;
  $('mOk').textContent = m.ok || 'Avanti';
  $('modal').hidden = false;
}
$('mOk').addEventListener('click', () => {
  const m = modalQ.shift();
  $('modal').hidden = true;
  m?.then?.();
  showModal();
});
// audio: il pulsante apre il pannello coi volumi separati (musica / effetti); M resta il muto di tutto
function muteBtn() {
  toggleMute();
  audioLabels();
}
function audioLabels() {
  $('mute').setAttribute('aria-pressed', String(isMuted()));
  $('mute').textContent = isMuted() ? 'Muto' : 'Audio';
  $('muteAll').setAttribute('aria-pressed', String(isMuted()));
  for (const [id, w] of [['volMusic', 'music'], ['volSfx', 'sfx']] as const) {
    const v = Math.round(getVolume(w) * 100);
    $<HTMLInputElement>(id).value = String(v);
    $(id + 'V').textContent = v + '%';
  }
  $('trackInfo').textContent = hasTracks() ? 'brani Suno' : '';
}
function audioPop(open = $('audioPop').hidden) {
  $('audioPop').hidden = !open;
  $('mute').setAttribute('aria-expanded', String(open));
  if (open) audioLabels();
}
$('mute').addEventListener('click', (e) => {
  e.stopPropagation();
  initAudio();
  audioPop();
});
$('muteAll').addEventListener('click', muteBtn);
for (const [id, w] of [['volMusic', 'music'], ['volSfx', 'sfx']] as const) {
  const el = $<HTMLInputElement>(id);
  el.addEventListener('input', () => {
    setVolume(w, +el.value / 100);
    if (isMuted() && +el.value > 0) toggleMute(); // muovere uno slider toglie il muto
    audioLabels();
  });
  if (w === 'sfx') el.addEventListener('change', () => sfx.upgrade()); // assaggio del volume effetti
}
// il pannello non deve far partire aspirazione o camera, e si chiude toccando fuori
for (const ev of ['pointerdown', 'mousedown', 'touchstart'] as const) $('audioPop').addEventListener(ev, (e) => e.stopPropagation());
addEventListener('pointerdown', (e) => {
  if (!$('audioPop').hidden && !(e.target as HTMLElement).closest?.('#audioPop, #mute')) audioPop(false);
});
audioLabels();

const TOOL_IC = ['0', '1', '2', '3', '4', '5', '6', '∞'];
function renderToolCard() {
  const i = TOOLS.findIndex((t) => t.id === s.tool), g = G.gear(s);
  $('toolIc').textContent = TOOL_IC[i] || '1';
  $('toolName').textContent = TOOLS[i].name;
  $('toolStats').textContent = `forza ${g.tier} · portata ${g.radius.toFixed(1)} m · cestino ${fmtKg(g.bin)}`;
}
let lastZone = -2;
function hud() {
  const left = field.total0 - field.cleanedKg();
  $('left').textContent = fmtKg(Math.max(0, left));
  $('worldPct').textContent = `pulito ${fmtPct(field.cleanedKg() / field.total0)} · ${fmtKg(s.total)} raccolti`;
  const z = Math.max(0, zoneAt(P.x, P.z));
  if (z !== lastZone) {
    lastZone = z;
    $('zName').textContent = ZONES[z].name;
  }
  const pct = field.zonePct(z);
  $('zBar').style.width = (pct * 100).toFixed(2) + '%';
  $('zKg').textContent = `${fmtKg(field.zoneKg[z])} / ${fmtKg(field.zoneKg0[z])}`;
  $('zPct').textContent = fmtPct(pct);
  $('cash').textContent = fmtKg(s.kg);
  const cap = G.gear(s).bin, bk = Math.min(1, s.bin / cap);
  $('binBar').style.width = (bk * 100).toFixed(1) + '%';
  $('binKg').textContent = `${fmtKg(s.bin)} / ${fmtKg(cap)}`;
  $('binChip').classList.toggle('full', bk >= 0.98);
  $('binChip').classList.toggle('warn', bk >= 0.85 && bk < 0.98);
  const autista = G.hasPerk(s, 'autista');
  $('binKey').hidden = !autista || hasPad;
  $('binChip').classList.toggle('can', autista);
  $('binChip').classList.toggle('go', !!auto.st);
  $('goBtnM').hidden = !autista;
  $('goBtnM').classList.toggle('on', !!auto.st);
  $('goBtnM').textContent = auto.st ? 'Stop' : 'Scarica';
  const ar = G.autoRate(s, field);
  $('rate').textContent = ar > 0 ? `robot +${fmtKg(ar)}/s` : '';
  if (!$('shop').hidden) renderShop(false);
}
function updateBench() {
  const { b, d } = nearestBench(), alert = affordable();
  if (alert && !benchAlert && started && s.tut >= G.TUT_DONE) {
    toast('Puoi comprare qualcosa: vai in officina (al rifugio o accanto alle isole ecologiche).');
    benchArrowUntil = now + 10;
  }
  benchAlert = alert;
  const next = TOOLS.find((t) => !s.tools.includes(t.id));
  updateWorkshops(now, fmtKg(s.kg), alert ? 'NUOVO DISPONIBILE: SALI' : next ? `PROSSIMO ${next.name.toUpperCase()} ${fmtKg(next.cost)}` : 'TUTTO COMPRATO', alert);
  for (const x of benches) {
    const md = Math.abs(x.x - P.x) + Math.abs(x.z - P.z);
    x.w.group.visible = md < 150; // 54 banchi da ~45 mesh: da lontano resta il faro dell'isola
    if (md < 40) x.w.near(x === b ? Math.max(0, Math.min(1, 1 - (d - BENCH_PAD) / 4)) : 0, now, alert);
  }
  if (d < BENCH_PAD - 0.3) {
    if (!benchIn && $('shop').hidden && !auto.st && !bot.on) {
      benchIn = true;
      atBench = b;
      const [cx, cz] = rotXZ(b.x, b.z, b.yaw, innerWidth > 760 ? 2.3 : 0, -1.2);
      Object.assign(benchCam, { x: cx, z: cz, yaw: b.yaw - 0.2 });
      openShop();
      sfx.tab();
      buzz(20, 0);
    }
  } else if (d > BENCH_PAD + 0.6) benchIn = false;
  if (atBench && $('shop').hidden) atBench = null;
  $('shop').classList.toggle('at-bench', !!atBench);
}
function affordable() {
  const nextTool = TOOLS.find((t) => !s.tools.includes(t.id));
  if (nextTool && s.kg >= nextTool.cost) return true;
  if (TRACKS.some((tr) => G.trackLv(s, tr.id) < tr.max && s.kg >= G.trackCost(s, tr))) return true;
  return false;
}

// ---------- shop ----------
type Tab = 'attrezzi' | 'potenzia' | 'abilita' | 'robot' | 'bonus' | 'personaggi' | 'stile' | 'album' | 'trofei' | 'mappa';
let tab: Tab = 'attrezzi';
const TAB_GROUPS: [string, Tab[]][] = [['Compra', ['attrezzi', 'potenzia', 'abilita', 'robot', 'bonus', 'personaggi', 'stile']], ['Diario', ['album', 'trofei', 'mappa']]];
const TABS: [Tab, string][] = [['attrezzi', 'Attrezzi'], ['potenzia', 'Potenzia'], ['abilita', 'Abilità'], ['robot', 'Robot'], ['bonus', 'Bonus'], ['personaggi', 'Personaggi'], ['stile', 'Stile'], ['album', 'Album'], ['trofei', 'Trofei'], ['mappa', 'Mappa']];
function openShop() {
  $('shop').hidden = false;
  keys.clear();
  mouseSuck = keySuck = padSuck = false;
  $('suckBtn').setAttribute('aria-pressed', 'false');
  joy.x = joy.y = 0;
  shopSel = 0;
  renderShop(true);
  markSel(false);
}
// ---------- navigazione da tastiera nell'officina: ↑↓ voce, ←→ scheda, Invio compra, Esc esce ----------
let shopSel = 0;
const navItems = () => [...$('pane').querySelectorAll<HTMLElement>('.row, .zsel button, .ghost')].filter((el) => el.offsetParent !== null);
function markSel(scroll: boolean) {
  const items = navItems();
  shopSel = Math.max(0, Math.min(items.length - 1, shopSel));
  items.forEach((el, i) => el.classList.toggle('sel', i === shopSel));
  if (scroll) items[shopSel]?.scrollIntoView({ block: 'nearest' });
}
function shopKey(k: string, repeat: boolean) {
  if (k === 'escape' || k === 'b' || k === 'tab') {
    closeShop();
    return true;
  }
  if (k === 'm') {
    muteBtn();
    return true;
  }
  const order = TAB_GROUPS.flatMap((g) => g[1]);
  if (k === 'arrowup' || k === 'w' || k === 'arrowdown' || k === 's') {
    shopSel += k === 'arrowup' || k === 'w' ? -1 : 1;
    markSel(true);
    sfx.tab();
    return true;
  }
  if ((k === 'arrowleft' || k === 'a' || k === 'arrowright' || k === 'd') && !repeat) {
    const i = order.indexOf(tab), n = order.length;
    tab = order[(i + (k === 'arrowleft' || k === 'a' ? n - 1 : 1)) % n];
    shopSel = 0;
    sfx.tab();
    renderShop(true);
    $('pane').scrollTop = 0;
    markSel(false);
    return true;
  }
  if ((k === 'enter' || k === ' ') && !repeat) {
    const el = navItems()[shopSel];
    const btn = el?.classList.contains('row') ? el.querySelector<HTMLButtonElement>('.buy') : (el as HTMLButtonElement | undefined);
    if (btn && !btn.disabled) {
      btn.click();
      markSel(false);
    } else sfx.cantAfford();
    return true;
  }
  return false;
}
function closeShop() {
  $('shop').hidden = true;
  canvas.focus();
}
$('shopClose').addEventListener('click', closeShop);
$('shop').addEventListener('click', (e) => e.target === $('shop') && closeShop());
let paneSig = '';
/** Ridisegna l'officina e rimette la selezione da tastiera (il pannello si rifà da capo quando cambia qualcosa). */
function renderShop(force: boolean) {
  renderShopPane(force);
  if (!$('shop').hidden) markSel(false);
}
function renderShopPane(force: boolean) {
  $('shopCash').textContent = fmtKg(s.kg);
  const sig = tab + '|' + JSON.stringify([s.tool, s.tools, s.tracks, s.bots, s.perks, s.zoneSel, G.zonesOpen(field), s.fun.trophies.length, tab === 'album' ? s.fun.counts : 0, tab === 'stile' ? [s.style, s.char, s.fun.level, s.fun.golden] : 0]) + '|' + Math.floor(Math.log10(s.kg + 1) * 20);
  if (!force && sig === paneSig) {
    // aggiorna solo i bottoni (abilitati o no)
    document.querySelectorAll<HTMLButtonElement>('#pane [data-cost]').forEach((b) => (b.disabled = s.kg < Number(b.dataset.cost)));
    if (tab === 'mappa') drawMap();
    return;
  }
  paneSig = sig;
  const tabs = $('tabs');
  tabs.innerHTML = '';
  // due righe senza scorrimento: quello che si compra e il diario (album, trofei, mappa e mondi)
  for (const [gname, ids] of TAB_GROUPS) {
    const rowEl = document.createElement('div');
    rowEl.className = 'tabrow';
    const lab = document.createElement('span');
    lab.className = 'tg';
    lab.textContent = gname;
    rowEl.appendChild(lab);
    for (const id of ids) {
      const b = document.createElement('button');
      b.className = 'tab' + (tab === id ? ' on' : '');
      b.textContent = TABS.find((t) => t[0] === id)![1];
      b.onclick = () => {
        tab = id;
        shopSel = 0;
        sfx.tab();
        renderShop(true);
        markSel(false);
      };
      rowEl.appendChild(b);
    }
    tabs.appendChild(rowEl);
  }
  const hint = document.createElement('div');
  hint.className = 'navhint';
  hint.innerHTML = '<kbd>↑</kbd><kbd>↓</kbd> scegli · <kbd>←</kbd><kbd>→</kbd> schede · <kbd>Invio</kbd> compra · <kbd>Esc</kbd> esci';
  tabs.appendChild(hint);
  const pane = $('pane');
  pane.innerHTML = '';
  const row = (o: { pic?: string; title: string; n?: string; desc: string; stat?: string; btn: string; small?: string; cost?: number; dis?: boolean; cls?: string; eq?: boolean; on: () => void }) => {
    const r = document.createElement('div');
    r.className = 'row' + (o.cls ? ' ' + o.cls : '');
    r.innerHTML = `<div class="pic"></div><div><h3><span class="t"></span><span class="n"></span></h3><p></p><div class="st"></div></div><button class="buy"></button>`;
    if (o.pic) (r.querySelector('.pic') as HTMLElement).style.backgroundImage = `url(${o.pic})`;
    (r.querySelector('.t') as HTMLElement).textContent = o.title;
    (r.querySelector('.n') as HTMLElement).textContent = o.n || '';
    (r.querySelector('p') as HTMLElement).textContent = o.desc;
    (r.querySelector('.st') as HTMLElement).textContent = o.stat || '';
    const b = r.querySelector('.buy') as HTMLButtonElement;
    b.innerHTML = '';
    b.append(o.btn);
    if (o.small) {
      const sm = document.createElement('small');
      sm.textContent = o.small;
      b.append(sm);
    }
    if (o.cost !== undefined) {
      b.dataset.cost = String(o.cost);
      b.disabled = s.kg < o.cost;
    }
    if (o.dis) b.disabled = true;
    if (o.eq) b.classList.add('eq');
    b.onclick = () => {
      o.on();
      renderShop(true);
      hud();
    };
    pane.appendChild(r);
  };
  const note = (t: string) => {
    const p = document.createElement('div');
    p.className = 'note';
    p.textContent = t;
    pane.appendChild(p);
  };
  if (tab === 'attrezzi') {
    note('Ogni attrezzo ha una forza: aspira i rifiuti fino a quella taglia. 0 polvere e briciole, 1 lattine, 2 sacchi e scatole, 3 gomme e sedie, 4 frigo e divani, 5 auto, 6 container.');
    TOOLS.forEach((t, i) => {
      const own = s.tools.includes(t.id), cur = s.tool === t.id;
      const prevOwned = i === 0 || s.tools.includes(TOOLS[i - 1].id);
      row({
        pic: thumb('tool', t.id), title: t.name, n: `forza ${t.tier}`, desc: t.desc, stat: `portata ${t.radius} m · cestino ${fmtKg(t.bin)} · ${t.flow} in volo · ${t.speed} m/s`,
        btn: cur ? 'In mano' : own ? 'Usa' : fmtKg(t.cost), small: !own ? 'compra' : undefined, cost: own ? undefined : t.cost, dis: cur || (!own && !prevOwned), eq: cur,
        cls: cur ? 'cur' : !own && !prevOwned ? 'locked' : '',
        on: () => {
          const wasOwn = own;
          const done = () => {
            wasOwn ? sfx.tab() : sfx.upgrade();
            equip();
            if (!wasOwn) {
              banner(t.name.toUpperCase(), `forza ${t.tier} · portata ${t.radius} m · cestino ${fmtKg(t.bin)}`);
              fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.2, P.z), 220, 1.1);
              hop = 1;
            }
            save();
          };
          if (coop) return coopBuy('tool', t.id, done);
          if (G.buyTool(s, t)) done();
          else sfx.cantAfford();
        },
      });
    });
  } else if (tab === 'potenzia') {
    note(`Potenziamenti di ${G.tool(s).name}. Cambiando attrezzo ripartono da zero (e costano in proporzione).`);
    for (const tr of TRACKS) {
      const lv = G.trackLv(s, tr.id), max = lv >= tr.max, c = G.trackCost(s, tr);
      row({ title: tr.name, n: `liv. ${lv}`, desc: tr.desc, btn: max ? 'Al massimo' : fmtKg(c), cost: max ? undefined : c, dis: max, on: () => (coop ? coopBuy('track', tr.id, () => (sfx.buy(), renderToolCard())) : G.buyTrack(s, tr) ? (sfx.buy(), renderToolCard(), save()) : sfx.cantAfford()) });
    }
  } else if (tab === 'abilita') {
    // Magnete e Onda d'urto: livelli separati, ranghi sempre più tamarri (src/abilities.ts)
    for (const a of ABILITIES) {
      const sum = abSum(s.ab, a.id), rk = rankOf(s.ab, a.id), nx = RANKS[rk + 1];
      const open = abil.unlocked(a.id);
      note(open
        ? `${a.name.toUpperCase()} (${a.key}) · rango ${RANKS[rk].name.toUpperCase()} · ${sum} livelli${nx ? ` · ${nx.name} a ${nx.at}` : ' · rango massimo'}`
        : `${a.name.toUpperCase()}: si sblocca con un attrezzo di forza ${a.tier}.`);
      for (const tr of AB_TRACKS) {
        if (tr.ab !== a.id) continue;
        const lv = abLv(s.ab, tr.id), max = lv >= tr.max, c = G.abCostFor(s, tr);
        row({
          pic: abIcon(a.id, rk), title: tr.name, n: `liv. ${lv}/${tr.max}`, desc: tr.desc, btn: !open ? 'Bloccato' : max ? 'Al massimo' : fmtKg(c), cost: !open || max ? undefined : c, dis: !open || max, cls: open ? '' : 'locked',
          on: () => {
            const before = rankOf(s.ab, a.id);
            const done = () => abUpgraded(tr, before);
            if (coop) coopBuy('abil', tr.id, done);
            else if (G.buyAb(s, tr)) (done(), save());
            else sfx.cantAfford();
          },
        });
      }
    }
  } else if (tab === 'robot') {
    const open = G.zonesOpen(field);
    if (s.zoneSel >= open) s.zoneSel = open - 1;
    note('I robot scaricano da soli: i loro kg diventano subito crediti. Lavorano nella zona che scegli, anche a gioco chiuso (al 60%); se la zona finisce passano alla prossima.');
    const zs = document.createElement('div');
    zs.className = 'zsel';
    ZONES.forEach((z, i) => {
      const b = document.createElement('button');
      b.textContent = `${z.name} ${fmtPct(field.zonePct(i))}`;
      b.className = s.zoneSel === i ? 'on' : '';
      b.disabled = i >= open;
      b.onclick = () => {
        s.zoneSel = i;
        renderShop(true);
      };
      zs.appendChild(b);
    });
    pane.appendChild(zs);
    BOTS.forEach((b, i) => {
      const n = G.botCount(s, b.id), here = G.botsIn(s, b.id, s.zoneSel), c = G.botCost(s, b);
      const seen = n > 0 || s.total >= b.base * 0.3 || i === 0;
      // livello del tipo (crescono con quanti ne hai): "liv. 3 · prossimo a 30"
      const lv = G.botLevel(n), nextAt = G.botNextAt(n);
      const lvTxt = n ? ` · liv. ${lv}${nextAt ? ` · prossimo a ${nextAt}` : ' (max)'}` : '';
      row({
        pic: seen ? thumb('robot', b.id + (lv > 1 ? ':' + lv : ''), lv > 1 ? () => decorateRobot(makeRobot(b.id), lv).group : undefined) : undefined, title: seen ? b.name : '???', n: n ? `×${n}${lvTxt}` : '', desc: seen ? b.desc : 'Raccogli di più per scoprirlo.',
        stat: seen ? `${fmtKg(G.botRate(s, b))}/s ciascuno${lv > 1 ? ` (+${Math.round((lv - 1) * G.BOT_LEVEL_BONUS * 100)}% livello)` : ''} · forza ${b.tier} · qui: ${here}` : '', btn: fmtKg(c), small: `in ${ZONES[s.zoneSel].name.replace(/^(Il|La) /, '')}`,
        cost: c, dis: !seen, cls: seen ? '' : 'locked',
        on: () => {
          const done = () => {
            sfx.buy();
            for (const m of s.fun.missions) if (m.kind === 'bot') m.got++;
            fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1, P.z), 60, 0.8);
            syncRobots(true);
            save();
          };
          if (coop) return coopBuy('bot', b.id, done, s.zoneSel);
          if (G.buyBot(s, b, s.zoneSel)) done();
          else sfx.cantAfford();
        },
      });
    });
  } else if (tab === 'album') {
    const fn = s.fun;
    const got = TRASH.filter((t) => fn.counts[t.id]).length;
    note(`Album dei rifiuti: ${got}/${TRASH.length} trovati. Stelle a 10, 100 e 1000 pezzi (meno per i colossi).`);
    const grid = document.createElement('div');
    grid.className = 'album';
    for (const t of TRASH) {
      const n = fn.counts[t.id] || 0;
      const d = document.createElement('div');
      d.className = 'alb' + (n ? '' : ' no');
      d.innerHTML = '<div class="pic"></div><div class="an"></div><div class="st"></div><div class="ac"></div>';
      (d.querySelector('.pic') as HTMLElement).style.backgroundImage = `url(${thumb('trash', t.id)})`;
      (d.querySelector('.an') as HTMLElement).textContent = n ? t.name : '???';
      (d.querySelector('.st') as HTMLElement).textContent = '★'.repeat(F.stars(t.id, n)) + '☆'.repeat(3 - F.stars(t.id, n));
      (d.querySelector('.ac') as HTMLElement).textContent = n ? `×${n.toLocaleString('it-IT')} · forza ${t.tier}` : `forza ${t.tier}`;
      grid.appendChild(d);
    }
    pane.appendChild(grid);
  } else if (tab === 'trofei') {
    const fn = s.fun;
    note(`Trofei: ${fn.trophies.length}/${F.TROPHIES.length} · livello ${fn.level} (${F.title(fn.level)}) · combo migliore ×${fn.bestCombo} · scarichi ${fn.unloads} · rifiuti d’oro ${fn.golden} · missioni ${fn.missionsDone}`);
    for (const t of F.TROPHIES) {
      const has = fn.trophies.includes(t.id);
      const d = document.createElement('div');
      d.className = 'trow' + (has ? '' : ' no');
      d.innerHTML = '<div class="ti">★</div><div><b></b><span></span></div>';
      (d.querySelector('b') as HTMLElement).textContent = t.name;
      (d.querySelector('span') as HTMLElement).textContent = t.desc;
      pane.appendChild(d);
    }
  } else if (tab === 'personaggi') {
    note('Chi guida l’aspirapolvere. Stessi attrezzi, stessa forza; ognuno ha il suo stile (e Cingo un bonus).');
    for (const c of G.CHARS) {
      const own = s.chars.includes(c.id), cur = s.char === c.id;
      row({
        pic: thumb('char', c.id), title: c.name, desc: c.desc, btn: cur ? 'In campo' : own ? 'Usa' : fmtKg(c.cost), small: !own ? 'compra' : undefined,
        cost: own ? undefined : c.cost, dis: cur, eq: cur, cls: cur ? 'cur' : '',
        on: () => {
          if (coop) return coopBuy('char', c.id, () => charPicked(c, own));
          if (!G.pickChar(s, c.id)) return sfx.cantAfford();
          charPicked(c, own);
        },
      });
    }
    // personaggio comprato o messo in campo (da soli subito, in multiplayer dopo il sì del server)
    function charPicked(c: G.Char, own: boolean) {
      setChar(c.id);
      if (!own) {
        banner(c.name.toUpperCase(), 'nuovo personaggio');
        fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.2, P.z), 220, 1.1);
        sfx.upgrade();
      } else sfx.tab();
      hop = 1;
      save();
    }
  } else if (tab === 'stile') {
    renderStile({
      s, pane, row, note,
      preview: (hat, paint, hatOnly) =>
        thumb(hatOnly ? 'hat' : 'style', hatOnly ? hat : `${s.char}:${hat}:${paint}`, () => {
          if (hatOnly) return makeHat(hat)?.g || new THREE.Group();
          const m = (MAKERS[s.char] || makeBidino)();
          dressChar(m, s.char, hat, paint);
          return m.group;
        }),
      apply: (c, bought) => {
        if (c.slot === 'trail') trail.set(styleOf(s).trail);
        else setChar(s.char, true);
        if (bought) {
          sfx.upgrade();
          fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.2, P.z), 120, 0.9);
        } else sfx.tab();
        hop = 1;
        save();
      },
      cantAfford: () => sfx.cantAfford(),
      buy: coop ? (c, done) => coopBuy('style', c.id, done) : undefined, // multiplayer: dal salvadanaio comune
    });
  } else if (tab === 'bonus') {
    for (const p of PERKS) {
      const own = G.hasPerk(s, p.id), open = G.zonesOpen(field) > p.needZone;
      row({
        title: open ? p.name : '???', desc: open ? p.desc : `Si sblocca aprendo ${ZONES[p.needZone].name.toLowerCase()}.`, btn: own ? 'Preso' : fmtKg(p.cost), cost: own ? undefined : p.cost, dis: own || !open, eq: own,
        cls: open ? '' : 'locked', on: () => (coop ? coopBuy('perk', p.id, () => sfx.upgrade()) : G.buyPerk(s, p.id) ? (sfx.upgrade(), save()) : sfx.cantAfford()),
      });
    }
  } else {
    const cv = document.createElement('canvas');
    cv.className = 'map';
    cv.width = cv.height = 460;
    cv.id = 'map';
    pane.appendChild(cv);
    drawMap();
    {
      const ex = s.explore!;
      const r = document.createElement('div');
      r.className = 'zrow';
      r.innerHTML = `<div><span></span><small></small></div>`;
      (r.querySelector('span') as HTMLElement).textContent = `Luoghi scoperti ${ex.places.length}/${explore.places.length} · casse aperte ${ex.chests.length}/${explore.chests.length}`;
      (r.querySelector('small') as HTMLElement).textContent = ex.places.length
        ? explore.places.filter((p) => ex.places.includes(p.i)).map((p) => p.name).join(' · ')
        : 'Segui le lanterne nella foschia. Le casse sono sepolte sotto i cumuli: pulisci e luccicano.';
      pane.appendChild(r);
    }
    ZONES.forEach((z, i) => {
      const r = document.createElement('div');
      r.className = 'zrow';
      const open = G.zoneOpen(field, i);
      r.innerHTML = `<div><span></span><small></small></div><div class="bar"><i></i></div>`;
      (r.querySelector('span') as HTMLElement).textContent = `${i + 1}. ${z.name} ${open ? '' : '(chiusa)'}`;
      (r.querySelector('small') as HTMLElement).textContent = `${fmtKg(field.zoneKg[i])} di ${fmtKg(field.zoneKg0[i])} · ${fmtPct(field.zonePct(i))}`;
      (r.querySelector('i') as HTMLElement).style.width = (field.zonePct(i) * 100).toFixed(1) + '%';
      pane.appendChild(r);
    });
    if (!coop) ba.mapRow(pane); // prima/dopo delle zone che li hanno
    const replay = () => {
      closeShop();
      startFinale();
    };
    if (coop) {
      const c = coop;
      note(`Partita insieme ${c.code}: niente «Ricomincia», il salvataggio da soli resta com’è.`);
      return renderWorlds(pane, { world: activeWorld(), pct: field.cleanedKg() / field.total0, onTravel: () => void coopTravel(), onReplay: replay, team: { can: c.canTravel }, italia: { here: activePlace()?.name ?? null, done: c.done.length } });
    }
    note(`Giocato ${fmtTime(s.play)} · raccolti ${fmtKg(s.total)} · tipi di rifiuto trovati ${s.seen.length}/${TRASH.length}`);
    renderWorlds(pane, { world: s.world, pct: field.cleanedKg() / field.total0, onTravel: () => void travel(), onReplay: replay, italia: { here: activePlace()?.name ?? null, done: (s.italia || []).length } }); // prestigio
    if (s.total >= 50) {
      note(`Nel mondo vero, finora: ${comparisons(s.total / 1000).slice(0, 2).map((c) => c.charAt(0).toLowerCase() + c.slice(1)).join(', o ')}.`);
      for (const c of cmpList().slice().reverse()) {
        const r = document.createElement('div');
        r.className = 'zrow';
        r.innerHTML = `<div><span></span><small></small></div>`;
        (r.querySelector('span') as HTMLElement).textContent = c.s;
        (r.querySelector('small') as HTMLElement).textContent = fmtKg(c.t * 1000);
        pane.appendChild(r);
      }
      note('Rifiuti urbani prodotti in un anno: World Bank, What a Waste 2.0; Italia: ISPRA 2025.');
    }
    const reset = document.createElement('button');
    reset.className = 'ghost warn';
    reset.textContent = 'Ricomincia da capo';
    reset.onclick = () => {
      if (reset.dataset.sure) {
        G.wipeLocal();
        void ba.wipe(); // le foto prima/dopo della partita vecchia
        s = G.fresh();
        field.removed.fill(0);
        field.recount();
        save(true).then(() => location.reload());
      } else {
        reset.dataset.sure = '1';
        reset.textContent = 'Sicuro? Tocca di nuovo';
      }
    };
    pane.appendChild(reset);
  }
}
/** Multiplayer: l'acquisto passa dal server (salvadanaio comune, sì o no); poi gli stessi effetti del gioco da soli. */
// ---------- livello di un'abilità: scritta tamarra al centro, coriandoli, e fuochi quando sale di rango ----------
const tamarroCss = document.createElement('style');
tamarroCss.textContent = `
.tamarro { position: fixed; left: 50%; top: 30%; z-index: 60; transform: translate(-50%, -50%); text-align: center; pointer-events: none; animation: tmIn 1.9s cubic-bezier(.2,1.6,.4,1) forwards; }
.tamarro b, .tamarro i { display: block; font: 900 clamp(38px, 8vw, 84px)/0.95 var(--head); text-transform: uppercase; letter-spacing: .04em; font-style: italic;
  background: linear-gradient(95deg, #ff47d1, #ffc24a 35%, #47e3ff 70%, #8cff47); -webkit-background-clip: text; background-clip: text; color: transparent;
  filter: drop-shadow(0 0 10px #ff47d1aa) drop-shadow(0 4px 0 #1b1309); animation: tmHue 0.9s linear infinite; }
.tamarro i { font-size: clamp(30px, 6vw, 60px); }
.tamarro small { display: inline-block; margin-top: 10px; font: 800 14px var(--mono); color: #fff; background: #000c; padding: 5px 10px; border: 1px solid #ff47d1; letter-spacing: .1em; text-transform: uppercase; }
.tamarro.rank b { font-size: clamp(48px, 11vw, 120px); }
.tm-flash { position: fixed; inset: 0; z-index: 59; pointer-events: none; background: radial-gradient(circle, #ff47d155, #47e3ff22 40%, transparent 70%); animation: tmFlash .7s ease-out forwards; }
@keyframes tmIn { 0% { transform: translate(-50%, -50%) scale(2.6) rotate(-8deg); opacity: 0; } 12% { opacity: 1; } 30% { transform: translate(-50%, -50%) scale(1) rotate(-3deg); } 34% { transform: translate(-49%, -51%) scale(1.05) rotate(-2deg); } 38% { transform: translate(-51%, -49%) scale(1) rotate(-3deg); } 82% { opacity: 1; transform: translate(-50%, -50%) scale(1.02) rotate(-3deg); } 100% { opacity: 0; transform: translate(-50%, -60%) scale(.9) rotate(-3deg); } }
@keyframes tmHue { to { filter: hue-rotate(360deg) drop-shadow(0 0 10px #ff47d1aa) drop-shadow(0 4px 0 #1b1309); } }
@keyframes tmFlash { from { opacity: 1; } to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .tamarro, .tamarro b, .tamarro i { animation: none; } }`;
document.head.appendChild(tamarroCss);
let tamarroEl: HTMLElement | null = null;
function tamarro(big: string, sub: string, small: string, rank: boolean) {
  tamarroEl?.remove();
  const el = document.createElement('div');
  el.className = 'tamarro' + (rank ? ' rank' : '');
  el.setAttribute('role', 'status');
  el.innerHTML = '<b></b><i></i><small></small>';
  (el.querySelector('b') as HTMLElement).textContent = big;
  (el.querySelector('i') as HTMLElement).textContent = sub;
  (el.querySelector('small') as HTMLElement).textContent = small;
  document.body.appendChild(el);
  tamarroEl = el;
  const fl = document.createElement('div');
  fl.className = 'tm-flash';
  document.body.appendChild(fl);
  setTimeout(() => el.remove(), 1950);
  setTimeout(() => fl.remove(), 750);
}
function abUpgraded(tr: AbTrack, rankBefore: number) {
  const a = ABILITIES.find((x) => x.id === tr.ab)!, lv = abLv(s.ab, tr.id), rk = rankOf(s.ab, tr.ab);
  const at = new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.4, P.z);
  sfx.upgrade();
  buzz([30, 20, 60], 0);
  shake = Math.min(1.2, shake + 0.35);
  fx.confetti(at, 90 + rk * 20, 1.1);
  sparks.burst(at, 40, 'metal', 1.2);
  if (rk > rankBefore) {
    tamarro(`Rango ${RANKS[rk].name}!`, a.name, `${tr.name} liv. ${lv}`, true);
    sfx.bigOne();
    shake = 1.3;
    for (let i = 0; i < 4 + rk * 2; i++) {
      const ang = Math.random() * Math.PI * 2, r = 6 + Math.random() * 14, x = P.x + Math.cos(ang) * r, z = P.z + Math.sin(ang) * r;
      fireworks.launch(x, groundY(x, z), z, 10 + Math.random() * 14);
    }
  } else tamarro(`${a.name} liv. ${abSum(s.ab, tr.ab)}`, tr.name, tr.desc, false);
}
function coopBuy(k: Parameters<Coop['buy']>[0], id: string, done: () => void, zone?: number) {
  void coop!.buy(k, id, zone).then((ok) => {
    if (ok) done();
    else sfx.cantAfford();
    if (!$('shop').hidden) renderShop(true);
    hud();
  });
}
// ---------- mappa grande (Tab o bottone Mappa), cambio nome, raggiungi un giocatore ----------
const mapView = createMapView({
  draw: (cv, hl) => drawMap(cv, hl),
  players: () => (coop ? coop.remotes().filter((r) => r.seen).map((r) => ({ pid: r.pid, nick: r.nick, x: r.x, z: r.z })) : []),
  half: HALF,
  world: WORLD,
  me: () => (coop?.myNick() || savedNick() || 'senza nome'),
  rename: () => void rename(),
  go: (p) => goTo(p),
  title: () => hereName(),
  opened: (on) => {
    if (on) keys.clear();
    keySuck = mouseSuck = false;
  },
});
async function rename() {
  const cur = coop?.myNick() || savedNick() || '';
  const n = await askName(cur);
  if (!n || n === cur) return;
  setNick(n);
  coop?.rename(n);
  toast(`Ora sei ${n}`);
}
/** Bidino arriva in un lampo accanto a un altro giocatore. */
function goTo(p: MapPlayer) {
  if (craneOn) exitCrane();
  if (!$('shop').hidden) closeShop();
  dust(new THREE.Vector3(P.x, groundY(P.x, P.z) + 0.5, P.z), 1.4, 6);
  let best: [number, number] | null = null;
  for (let k = 0; k < 12 && !best; k++) {
    const a = (k / 12) * Math.PI * 2 + Math.random(), r = 2.6 + (k >> 2);
    const [x, z] = collide(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.6);
    if (Math.hypot(x - p.x, z - p.z) < 6) best = [x, z];
  }
  const [x, z] = best ?? collide(p.x, p.z + 2, 0.6);
  P.x = x;
  P.z = z;
  P.vx = P.vz = P.speed = 0;
  P.h = Math.atan2(p.x - x, p.z - z);
  cam.yaw = P.h + Math.PI;
  cam.target.set(x, groundY(x, z) + 1.5, z);
  const at = new THREE.Vector3(x, groundY(x, z) + 1.2, z);
  fx.confetti(at, 70, 0.9);
  dust(at, 1.4, 6);
  shake = Math.min(1, shake + 0.35);
  sfx.reborn();
  const fl = document.createElement('div');
  fl.className = 'tm-flash';
  document.body.appendChild(fl);
  setTimeout(() => fl.remove(), 750);
  toast(`Eccoti accanto a ${p.nick}`);
}
$('mapBtn').addEventListener('click', () => mapView.toggle());

/** Mappa del mondo su un canvas (scheda Mappa dell'officina o mappa grande, src/mapView.ts): disegna in un
 * quadrato da 460 unità scalato al canvas. hl: giocatore sotto il puntatore / scelto. */
function drawMap(cv = document.getElementById('map') as HTMLCanvasElement | null, hl: { hover?: string | null; sel?: string | null; t?: number } = {}) {
  if (!cv) return;
  const c = cv.getContext('2d')!, W = 460;
  c.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0);
  const img = c.createImageData(N, N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const cell = j * N + i, o = (j * N + i) * 4;
      const z = field.cellZone[cell];
      if (z < 0) {
        img.data.set([47, 143, 184, 255], o);
        continue;
      }
      const cl = field.cellClean(cell), open = G.zoneOpen(field, z);
      const dirt = [110, 92, 74], grass = [92, 176, 60];
      const k = field.cellN0[cell] ? cl : 1;
      const col = dirt.map((d, n) => d + (grass[n] - d) * k);
      const f = open ? 1 : 0.55;
      img.data.set([col[0] * f, col[1] * f, col[2] * f, 255], o);
    }
  const tmp = document.createElement('canvas');
  tmp.width = tmp.height = N;
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  c.imageSmoothingEnabled = true;
  c.drawImage(tmp, 0, 0, W, W);
  const toPx = (x: number) => ((x + HALF) / WORLD) * W;
  // robot per zona
  for (const cr of G.crews(s, field)) {
    const a = hash(cr.zone, cr.bot.id.length) * 6.28, r = (cr.zone === 0 ? 20 : (ZONES[cr.zone - 1].r + ZONES[cr.zone].r) / 2);
    c.fillStyle = '#ffcc33';
    c.strokeStyle = '#1f2430';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(toPx(Math.cos(a) * r), toPx(Math.sin(a) * r), 5, 0, 7);
    c.fill();
    c.stroke();
  }
  // nebbia: dove Bidino non è ancora passato
  {
    const fi = new ImageData(FOG, FOG);
    for (let j = 0; j < FOG; j++)
      for (let i = 0; i < FOG; i++) if (!explore.seen(i, j)) fi.data.set([22, 19, 15, 240], (j * FOG + i) * 4);
    const ft = document.createElement('canvas');
    ft.width = ft.height = FOG;
    ft.getContext('2d')!.putImageData(fi, 0, 0);
    c.imageSmoothingEnabled = true;
    c.drawImage(ft, 0, 0, W, W); // sfumata: bordi morbidi
  }
  const ex = s.explore!;
  const fogAt = (x: number, z: number) => !explore.seen(Math.floor(((x + HALF) / WORLD) * FOG), Math.floor(((z + HALF) / WORLD) * FOG));
  // casse aperte
  for (const ch of explore.chests) {
    if (!ex.chests.includes(ch.i)) continue;
    c.fillStyle = '#d9a63a';
    c.strokeStyle = '#1f2430';
    c.lineWidth = 1.5;
    c.fillRect(toPx(ch.x) - 3.5, toPx(ch.z) - 3, 7, 6);
    c.strokeRect(toPx(ch.x) - 3.5, toPx(ch.z) - 3, 7, 6);
  }
  // luoghi: nome se scoperto, ? se la zona è svelata ma non ci sei ancora arrivato
  c.textAlign = 'center';
  c.font = '700 11px "Barlow", system-ui, sans-serif';
  for (const p of explore.places) {
    const found = ex.places.includes(p.i);
    if (!found && fogAt(p.x, p.z)) continue;
    const x = toPx(p.x), y = toPx(p.z);
    c.fillStyle = found ? '#7dffa0' : '#ffb347';
    c.strokeStyle = '#1f2430';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y - 6);
    c.lineTo(x + 5, y);
    c.lineTo(x, y + 6);
    c.lineTo(x - 5, y);
    c.closePath();
    c.fill();
    c.stroke();
    const label = found ? p.name : '?';
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(20, 16, 12, 0.85)';
    c.strokeText(label, x, y - 10);
    c.fillStyle = '#f4ead8';
    c.fillText(label, x, y - 10);
  }
  // gli altri della partita insieme: un pallino col loro colore e il nome
  if (coop) {
    c.font = '800 12px "Barlow", system-ui, sans-serif';
    c.textAlign = 'center';
    for (const r of coop.remotes()) {
      if (!r.seen) continue;
      const x = toPx(r.x), y = toPx(r.z), on = hl.hover === r.pid || hl.sel === r.pid;
      const col = `hsl(${Math.round(hash(r.pid.length, r.pid.charCodeAt(0) + r.pid.charCodeAt(1) * 7) * 360)}, 85%, 60%)`;
      if (on) {
        const k = ((hl.t ?? 0) * 1.6) % 1;
        c.strokeStyle = `rgba(255, 255, 255, ${1 - k})`;
        c.lineWidth = 2.5;
        c.beginPath();
        c.arc(x, y, 9 + k * 16, 0, 7);
        c.stroke();
      }
      c.fillStyle = col;
      c.strokeStyle = '#1f2430';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x, y, on ? 8 : 6, 0, 7);
      c.fill();
      c.stroke();
      const label = on ? `${r.nick} · raggiungi` : r.nick;
      c.lineWidth = 3.5;
      c.strokeStyle = 'rgba(20, 16, 12, 0.9)';
      c.strokeText(label, x, y - 12);
      c.fillStyle = on ? '#fff' : '#f4ead8';
      c.fillText(label, x, y - 12);
    }
  }
  c.fillStyle = '#ff5a4a';
  c.strokeStyle = '#fff';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(toPx(P.x), toPx(P.z), 7, 0, 7);
  c.fill();
  c.stroke();
  // la direzione in cui guarda Bidino
  c.fillStyle = '#fff';
  c.beginPath();
  const fx0 = toPx(P.x) + Math.sin(P.h) * 13, fz0 = toPx(P.z) + Math.cos(P.h) * 13;
  c.arc(fx0, fz0, 2.5, 0, 7);
  c.fill();
}

// ---------- miniature dei modelli per lo shop ----------
const thumbs = new Map<string, string>();
let thumbR: THREE.WebGLRenderer | null = null;
function thumb(kind: 'tool' | 'robot' | 'trash' | 'char' | 'style' | 'hat', id: string, make?: () => THREE.Object3D): string {
  const key = kind + id;
  const got = thumbs.get(key);
  if (got) return got;
  try {
    if (!thumbR) {
      thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      thumbR.setSize(112, 112);
      thumbR.outputColorSpace = THREE.SRGBColorSpace;
      thumbR.toneMapping = THREE.ACESFilmicToneMapping;
    }
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 1.6));
    const dl = new THREE.DirectionalLight(0xffffff, 2.5);
    dl.position.set(2, 3, 4);
    sc.add(dl);
    const obj = make ? make() : kind === 'tool' ? makeTool(id).group : kind === 'robot' ? makeRobot(id).group : kind === 'char' ? (MAKERS[id] || makeBidino)().group : new THREE.Mesh(trashGeometry(id), trashMaterial);
    sc.add(obj);
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    const cm = new THREE.PerspectiveCamera(30, 1, 0.01, 1000);
    cm.position.copy(ctr).add(new THREE.Vector3(0.9, 0.6, 1.2).normalize().multiplyScalar(r * 2.1));
    cm.lookAt(ctr);
    thumbR.setClearColor(0xcfe8ff, 1);
    thumbR.render(sc, cm);
    const url = thumbR.domElement.toDataURL('image/png');
    thumbs.set(key, url);
    return url;
  } catch {
    return '';
  }
}

// ---------- tutorial dell'apertura (src/tutorial.ts) ----------
const tut = createTutorial({
  s: () => s,
  hasPad,
  shopOpen: () => !$('shop').hidden,
  station: () => {
    const { st } = nearestStation();
    return { x: st.x, z: st.z, y: groundY(st.x, st.z) };
  },
  bench: () => {
    const { b } = nearestBench();
    return { x: b.x, z: b.z, y: groundY(b.x, b.z) };
  },
  toScreen: (x, y, z) => {
    const v = _v.set(x, y, z).project(camera), r = canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, behind: v.z > 1 };
  },
  save: () => void save(),
});

// ---------- salvataggio ----------
let saving = false;
let traveling = false; // in viaggio verso un altro mondo: il campo in memoria è quello vecchio, non si salva più
async function save(remote = false, keepalive = false) {
  if (traveling || coop) return; // la partita insieme vive sul server: niente salvataggio da soli
  G.snapshot(s, field);
  G.saveLocal(s);
  if (remote && !saving) {
    saving = true;
    await push(JSON.stringify(s), G.autoRate(s, field) * G.offlineRate(s), keepalive);
    saving = false;
  }
}
addEventListener('pagehide', () => void save(true, true));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void save(true, true);
  else if (started) void comeBack();
});
/** Tornato sulla scheda dopo un po': i robot hanno lavorato (orologio locale, il server lo ricontrolla al prossimo avvio). */
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
});
async function comeBack() {
  if (!hiddenAt || coop) return; // multiplayer: niente recupero a gioco chiuso
  const away = (Date.now() - hiddenAt) / 1000;
  hiddenAt = 0;
  if (away > 20) await catchUp(away, false);
}

/** Recupero del lavoro dei robot a gioco chiuso, con la barra e il mondo che si pulisce sotto gli occhi. */
async function catchUp(seconds: number, fromServer: boolean) {
  seconds = G.catchUpSeconds(seconds);
  if (seconds < 5 || G.autoRate(s, field) <= 0) return;
  const factor = G.offlineRate(s);
  $('away').hidden = false;
  $('awayTitle').textContent = `I robot hanno lavorato ${fmtTime(seconds)}`;
  $('awayText').textContent = `${fromServer ? 'Tempo contato dal server' : 'Tempo contato dal telefono'} · a gioco chiuso lavorano al ${Math.round(factor * 100)}%`;
  cam.lift = 0;
  const steps = 70;
  let got = 0;
  for (let i = 0; i < steps; i++) {
    got += G.work(s, field, seconds / steps, factor, abstractItem);
    $('awayKg').textContent = '+' + fmtKg(got * G.creditMult(s));
    $('awayBar').style.width = ((i + 1) / steps) * 100 + '%';
    cam.lift = Math.min(1, cam.lift + 0.05);
    await new Promise((r) => requestAnimationFrame(r));
  }
  sfx.upgrade();
  await new Promise((r) => setTimeout(r, 1600));
  $('away').hidden = true;
  const fall = () => {
    cam.lift = Math.max(0, cam.lift - 0.04);
    if (cam.lift > 0) requestAnimationFrame(fall);
  };
  fall();
  checkZones();
  save(true);
}

// ---------- prestigio: nuovo mondo (src/worlds.ts, src/worldsUi.ts) ----------
let worldOffered = false; // una volta per sessione (e una sola volta per mondo: poi resta "Rivedi il finale" nella Mappa)
const finaleKey = () => `trashme-finale-${coop ? coop.code : 'solo'}-${activeWorld()}${activePlace() ? '-' + activePlace()!.id : ''}`;
function checkWorld() {
  if (worldOffered || finale.on || field.cleanedKg() < field.total0 * PRESTIGE_AT) return;
  if (coop && !coop.code) return;
  worldOffered = true;
  try {
    if (localStorage.getItem(finaleKey())) return;
    localStorage.setItem(finaleKey(), '1');
  } catch {}
  startFinale();
}

// ---------- finale (src/finale.ts): camera in alto sul mondo pulito, fuochi d'artificio, pagella ----------
const fireworks = createFireworks(scene, () => {
  if (Math.random() < 0.6) sfx.pop(5);
});
const finale = { on: false, t: 0, card: false, lift: 0 };
function startFinale() {
  if (finale.on) return;
  if (!$('shop').hidden) closeShop();
  finale.on = true;
  finale.t = 0;
  finale.card = false;
  sfx.reborn();
  buzz([40, 60, 40, 60, 120], 0);
  $('banner').hidden = true; // niente altri titoli sopra il suo: quelli in coda aspettano
  centerBusy = performance.now() + 4800;
  finaleTitle(hereName(), !!coop);
}
function finaleStep(dt: number) {
  fireworks.update(dt);
  if (!finale.on) {
    if (finale.lift > 0) {
      finale.lift = Math.max(0, finale.lift - dt * 0.6);
      cam.lift = finale.lift;
    }
    return;
  }
  finale.t += dt;
  // la camera sale piano sopra il mondo pulito
  finale.lift = Math.min(1, finale.lift + dt * 0.35);
  cam.lift = Math.max(cam.lift, finale.lift);
  // fuochi: una raffica fitta all'inizio, poi ogni tanto finché resta aperta la pagella
  const rate = finale.t < 7 ? 2.6 : 0.6;
  if (Math.random() < rate * dt) {
    const a = Math.random() * Math.PI * 2, d = 10 + Math.random() * 55;
    const x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
    fireworks.launch(x, groundY(x, z), z, 22 + Math.random() * 22); // sotto la camera, che guarda giù dall'alto
  }
  if (!finale.card && finale.t > 5) {
    finale.card = true;
    sfx.treasure();
    showFinaleCard();
  }
}
function showFinaleCard() {
  const w = activeWorld();
  const ex = s.explore;
  const st = coop?.standings();
  const stats: [string, string][] = [
    ['tipi di rifiuto trovati', `${s.seen.length}/${TRASH.length}`],
    ['livello di Bidino', `${s.fun.level} · ${F.title(s.fun.level)}`],
  ];
  if (ex) stats.push(['luoghi e casse', `${ex.places.length}/${explore.places.length} · ${ex.chests.length}/${explore.chests.length}`]);
  const next = nextName(w), bonus = `×${prestigeMult(w + 1).toLocaleString('it-IT', { maximumFractionDigits: 2 })}`;
  const toItaly = italyNext(w);
  finaleCard({
    world: hereName(),
    pct: field.cleanedKg() / field.total0,
    next, nextBonus: bonus,
    time: st ? (Date.now() - st.since) / 1000 : s.play,
    timeLabel: st ? 'insieme in questo mondo' : 'tempo di gioco',
    kg: field.cleanedKg(),
    stats,
    team: st?.players,
    robots: st?.robots,
    travel: !coop
      ? { label: toItaly ? 'Scegli un posto in Italia' : `Parti per ${next}`, sure: toItaly ? 'Apri la mappa d’Italia' : 'Sicuro? Tocca di nuovo', go: () => void travel() }
      : coop.canTravel
        ? { label: toItaly ? 'Scegli un posto in Italia' : `Tutti in ${next}`, sure: toItaly ? 'Apri la mappa d’Italia' : 'Sicuri? Parte tutta la squadra', go: () => void coopTravel() }
        : { off: 'Il viaggio di squadra arriva col prossimo aggiornamento del server.' },
    onClose: () => {
      finale.on = false;
      canvas.focus();
    },
  });
}
/** Partita insieme: il prossimo mondo per tutta la squadra (in Italia si sceglie il posto sulla mappa). */
async function coopTravel() {
  if (!coop) return;
  if (!italyNext(activeWorld())) return coop.travel();
  const here = activePlace() ? s.place ?? null : null;
  const dest = await pickPlace({ done: [...coop.done, ...(here ? [here] : [])], here, title: 'Dove va la squadra?', cancel: 'Restiamo qui' });
  if (dest) coop.travel(dest);
}
async function travel() {
  if (traveling) return;
  // dopo i mondi a tema: la mappa d'Italia, si sceglie il posto vero (src/real/picker.ts)
  let dest: G.RealPlace | null = null;
  if (italyNext(s.world)) {
    const done = [...(s.italia || []), ...(s.place ? [s.place] : [])];
    dest = await pickPlace({ done, here: s.place, title: s.place ? 'Dove si va adesso?' : 'Italia', cancel: 'Resto qui' });
    if (!dest) return;
  }
  traveling = true;
  started = false;
  const next = travelState(s, G.fresh());
  next.saved = Date.now();
  next.fun.milestones = {}; // le zone nuove festeggiano di nuovo i loro 10%
  if (s.place) next.italia = [...(s.italia || []).filter((p) => p.name !== s.place!.name || p.lat !== s.place!.lat), s.place];
  next.place = dest ?? undefined;
  await travelFade(next.world, dest ? 'Un posto vero d’Italia: strade, case e fiumi come sono davvero.' : undefined, dest?.name);
  await ba.wipe(); // foto prima/dopo: quelle del mondo vecchio non valgono più
  G.saveLocal(next);
  await push(JSON.stringify(next), 0);
  const u = new URL(location.href);
  for (const k of ['reset', 'world', 'clean', 'at', 'give', 'tool', 'bots', 'away', 'lv', 'luogo']) u.searchParams.delete(k);
  location.replace(u.toString());
}

// ---------- zone ----------
let knownOpen = 1;
function checkZones() {
  checkWorld();
  const open = G.zonesOpen(field);
  while (knownOpen < open) {
    const z = ZONES[knownOpen];
    if (!coop) void ba.zoneOpened(knownOpen); // prima/dopo: foto "prima" della zona nuova (non in multiplayer)
    modal({ eyebrow: 'Nuova zona aperta', title: z.name, big: fmtKg(field.zoneKg0[knownOpen] - field.zoneKg[knownOpen]), text: `${z.blurb} Il recinto è giù: vai!`, ok: 'Andiamo' });
    sfx.reborn();
    knownOpen++;
  }
  syncFence();
}

// ---------- eventi a sorpresa e boss (src/events.ts, src/boss.ts): main presta solo questi agganci ----------
const surprise = createSurprises({
  scene, field, fx, P,
  st: () => s,
  gear: () => {
    const g = G.gear(s);
    if (frenzy > 0) (g.radius *= 1.5), (g.flow *= 2), (g.pull *= 2);
    return g;
  },
  sucking,
  nozzle: () => (toolModel ? toolModel.nozzle.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(P.x, groundY(P.x, P.z) + 1, P.z)),
  toast, banner, bigCard, sideNote, floatAt, dust, clods,
  coinFly: (at, n) => {
    const v = at.clone().project(camera), r = canvas.getBoundingClientRect();
    coinFly({ x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }, n);
  },
  credit: (c) => {
    s.kg += c;
    F.addXp(s.fun, c * 0.3) && levelUp();
  },
  kick: (k, f) => {
    shake = Math.min(1, shake + k);
    fov = Math.min(14, fov + f);
  },
  hop: () => (hop = 1),
  pullItem: (it) => {
    const g = G.gear(s);
    let mk = 0;
    for (const f of flyers) if (f.by === 'me') mk += f.kg;
    const kg = TRASH[it.kind].kg;
    if (TRASH[it.kind].tier > g.tier || s.bin + mk + kg > g.bin || !toolModel) return false;
    const nz = toolModel.nozzle;
    launch(it, 'me', () => nz.getWorldPosition(new THREE.Vector3()), g.pull * 3, 20, g.tier);
    return true;
  },
  paused: () => !$('shop').hidden || !$('modal').hidden || !$('away').hidden,
  save: () => void save(),
});

// ---------- ciclo ----------
let funAt = 0;
let started = false, last = performance.now(), hudAt = 0, saveAt = 0, pushAt = 0, workAt = 0, dirtyAt = 0, robotSyncAt = 0;
// misure (?perf): ms medi per sezione, draw call, triangoli
const perf: Record<string, number> = {};
let perfN = 0, perfAt = 0, perfT = 0;
const PERF = q.has('perf');
const perfPx = new Uint8Array(4);
let perfMax = 0, perfLong = 0;
const mark = (k: string) => {
  if (!PERF) return;
  const t = performance.now();
  perf[k] = (perf[k] || 0) + t - perfT;
  perfT = t;
};
function frame(t: number) {
  requestAnimationFrame(frame);
  if (!started && !daily.active) {
    last = t;
    return;
  }
  perfT = performance.now();
  if (started) adaptQuality(t - last, t);
  if (PERF) {
    const ft = t - last;
    perfMax = Math.max(perfMax, ft);
    if (ft > 25) perfLong++;
  }
  let dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  if (q.has('freeze')) dt = 0;
  now += dt;
  if (daily.active) {
    // Sfida del giorno: si aggiorna e si disegna solo l'arena
    setMood('sfida'); // brano della sfida (se c'è)
    daily.update(dt, t);
    abil.update(dt, -1, _v, 1, false); // nella Sfida del giorno niente abilità
    composer.render();
    return;
  }
  if (started) {
    s.play += dt;
    updateCombo(dt);
    setDrive(frenzy > 0 ? 1 : Math.min(0.85, combo / 70), dt);
    mark('pre');
    updatePlayer(dt);
    updateBench();
    updateCranes(dt);
    explore.update(dt, now);
    exploreCoopSave();
    finaleStep(dt);
    if (!coop) surprise.update(dt); // eventi a sorpresa e boss (non in multiplayer)
    mark('player');
    updateRobots(dt);
    mark('robots');
    if (now - robotSyncAt > 1) {
      robotSyncAt = now;
      syncRobots();
    }
    // robot delle altre zone: lavoro "fuori scena" ogni mezzo secondo
    if (now - workAt > 0.5) {
      if (!coop || coop.host) {
        const k0 = s.kg;
        const got = G.work(s, field, now - workAt, 1, abstractItem, Math.max(0, zoneAt(P.x, P.z)));
        coop?.robots(got, s.kg - k0); // multiplayer: l'host manda i kg dei robot al server
      }
      workAt = now;
    }
    mark('work');
    tut.update(dt);
  } else {
    bidino.anim(now, dt, { speed: 0, sucking: false, riding: toolModel?.mount === 'ride' });
    toolModel?.anim(now, dt, { speed: 0, sucking: false, power: 0 });
  }
  updateFlyers(dt);
  updateFrags(dt);
  sparks.update(dt, groundY, renderer.getPixelRatio());
  drawFlyers();
  mark('flyers');
  updatePuffs(dt);
  updateClods(dt);
  fx.update(dt);
  trail.update(dt, now, bidino.group.getWorldPosition(_trailAt), P.h, started ? Math.abs(P.speed) : 0);
  mark('fx');
  updateCamera(dt);
  view.update(camera.position.x * 0.3 + P.x * 0.7, camera.position.z * 0.3 + P.z * 0.7, camera, dt);
  if (field.dirty.size && now - dirtyAt > 0.2) {
    dirtyAt = now;
    terrain.refreshCells(field.dirty);
    nature.cellsChanged(field.dirty);
    field.dirty.clear();
  }
  mark('view');
  nature.update(P.x, P.z, now);
  terrain.uniforms.uTime.value = now;
  // polvere di fondo: finché la zona dove sei non è pulita l'aria resta velata (all'80% di pulito è limpida)
  const zoneDust = q.has('dust') ? Number(q.get('dust')) : Math.max(0, 1 - field.zonePct(Math.max(0, zoneAt(P.x, P.z))) / 0.8) * 0.62; // ?dust=0..1 per le prove
  const haze = smog.update(P.x, P.z, dt, now, dn.state.night, zoneDust);
  dn.update(dt, coop ? coop.playTime() : s.play, P.x, P.z, cleanAt, now, haze); // in multiplayer segue l'ora della stanza
  grade.update(haze.amount, now, camera.aspect);
  if (stacksFor !== s) {
    stacksFor = s;
    if (!Array.isArray(s.pressed)) s.pressed = [];
    if (q.has('pressed')) s.pressed = stations.map(() => Number(q.get('pressed'))); // ?pressed=kg: pile piene per le prove
    stacks.setAll(s.pressed);
  }
  tower.target(field.cleanedKg() / field.total0, s.total > 0);
  if (tower.update(dt, now, haze.amount)) {
    const f = tower.floors();
    if (Math.hypot(P.x + 7.5, P.z + 3) < 60) {
      sfx.pop(3);
      dust(_v.set(-7.5, groundY(-7.5, -3) + tower.height(), -3), 1.2, 4);
    }
    if (towerFloors > 0 && f === towerFloors + 1 && f % 10 === 0) toast(`La Torre del rifugio è alta ${Math.round(tower.height())} m: si vede da tutta la mappa`);
    towerFloors = f;
  }
  motes.update(camera.position, now, haze.amount, (scene.fog as THREE.Fog).color, renderer.getPixelRatio());
  streetSigns?.update(P.x, P.z, dt);
  backdrop.update(haze.amount, SUN_DIR);
  updateLook(SUN_DIR, camera, Math.min(1, sun.intensity / 3.2) * (1 - haze.amount * 0.3)); // scintille e riflessi dei rifiuti (src/trashLook.ts)
  setNight(dn.state.night); // grilli e gufo
  setMood(dn.state.night > 0.5 ? 'notte' : 'tema'); // brani Suno (se ci sono): di notte il suo
  mark('nature');
  if (started && now - hudAt > 0.15) {
    hudAt = now;
    hud();
    checkZones();
    updateMissions();
    levelHud();
    pumpCenter();
    if (now - funAt > 1) {
      funAt = now;
      trophies();
      for (const c of newUnlocks(s)) sideNote('Nuovo stile sbloccato', c.name, 'Lo trovi nello shop, scheda Stile.', '🎩');
      milestones();
      worldCompare();
      fx.life(P.x, P.z, (x, z) => {
        const c = cellOf(x, z);
        return c >= 0 && field.cellZone[c] >= 0 && field.cellClean(c) >= 0.85;
      });
      if (!coop) void ba.tick(); // prima/dopo: foto mancanti e confronto al 90% (le foto sono della partita da soli)
    }
    setLife(Math.min(1, field.zonePct(Math.max(0, zoneAt(P.x, P.z))) * 1.1));
    if (gainAcc > 0 && now - gainAt > 0.3) {
      gainAt = now;
      const nz = toolModel?.nozzle.getWorldPosition(new THREE.Vector3()) || new THREE.Vector3(P.x, 1, P.z);
      nz.project(camera);
      const r = canvas.getBoundingClientRect();
      floater(r.left + ((nz.x + 1) / 2) * r.width + (Math.random() - 0.5) * 40, r.top + ((1 - nz.y) / 2) * r.height - 30, '+' + fmtKg(gainAcc), gainAcc >= 50);
      gainAcc = 0;
    }
  }
  if (coop && started) coop.update(dt, now); // multiplayer: posizione, raccolti, crediti, gli altri
  if (started && now - saveAt > 12) {
    saveAt = now;
    void save(now - pushAt > 40 && (pushAt = now) > 0);
  }
  mark('hud');
  if (PERF) {
    renderer.info.autoReset = false;
    renderer.info.reset();
  }
  composer.render();
  mark('cpu');
  if (PERF && q.get('perf') === 'gpu') {
    // aspetta la GPU: così 'gpu' è il tempo vero del disegno
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, perfPx);
    mark('gpu');
  }
  if (PERF) {
    perfN++;
    if (t - perfAt > 1000) {
      const out: Record<string, number> = { fps: Math.round((perfN * 1000) / (t - perfAt)) };
      for (const k in perf) {
        out[k] = +(perf[k] / perfN).toFixed(2);
        perf[k] = 0;
      }
      out.calls = renderer.info.render.calls;
      out.tris = Math.round(renderer.info.render.triangles / 1000);
      out.inFlight = flyers.length;
      out.maxMs = Math.round(perfMax);
      out.quality = +quality.toFixed(2);
      out.long = perfLong;
      perfMax = 0;
      perfLong = 0;
      (window as any).perf = out;
      let el = document.getElementById('perf');
      if (!el) {
        el = document.createElement('pre');
        el.id = 'perf';
        el.className = 'perf';
        document.body.appendChild(el);
      }
      el.textContent = Object.entries(out).map(([k, v]) => `${k} ${v}`).join('\n');
      perfN = 0;
      perfAt = t;
    }
  }
}

// ---------- giorno-notte, prima/dopo, condividi (src/daynight.ts, src/beforeAfter.ts, src/share.ts) ----------
function cleanAt(x: number, z: number) {
  const c = cellOf(x, z);
  return c >= 0 && field.cellZone[c] >= 0 && field.cellClean(c) >= 0.85;
}
const ba = createBeforeAfter({
  renderer, camera, sun, sunDir: SUN_DIR, q,
  render: () => composer.render(),
  load: (x, z, c) => {
    view.warm(x, z, c);
    for (let i = 0; i < 80; i++) nature.update(x, z, now);
  },
  restore: () => {
    view.warm(camera.position.x * 0.3 + P.x * 0.7, camera.position.z * 0.3 + P.z * 0.7, camera);
    for (let i = 0; i < 80; i++) nature.update(P.x, P.z, now);
  },
  light: (u) => (dn.apply(u ?? dn.state.game), u !== null && dn.hideFlies()),
  size: (wh) => {
    if (!wh) return resize();
    renderer.setPixelRatio(1);
    renderer.setSize(wh[0], wh[1], false);
    composer.setPixelRatio(1);
    composer.setSize(wh[0], wh[1]);
  },
  zonePct: (z) => field.zonePct(z),
  zoneOpen: (z) => G.zoneOpen(field, z),
  onOpen: () => void (mouseSuck = keySuck = false),
});
const share = createShare({
  canvas, anchor: $('mute'),
  render: () => composer.render(),
  stats: () => ({ kg: fmtKg(s.total), world: fmtPct(field.cleanedKg() / field.total0), level: s.fun.level, title: F.title(s.fun.level), zone: ZONES[Math.max(0, zoneAt(P.x, P.z))].name }),
  onOpen: () => void (mouseSuck = keySuck = false),
});

explore = createExplore({
  scene, field, P,
  state: () => (s.explore ||= freshExplore()),
  zoneOpen: (z) => G.zoneOpen(field, z),
  dust: (x, z) => dust(_v.set(x, groundY(x, z) + 0.3, z), 1.2, 8),
  onPlace(p) {
    const c = PLACE_REWARD(p.zone) * G.creditMult(s);
    s.kg += c;
    coop?.find('p', p.i, p.zone, c);
    const ex = s.explore!;
    banner(p.name, `luogo scoperto · ${ex.places.length}/${explore.places.length} · +${fmtKg(c)} crediti`);
    fx.confetti(new THREE.Vector3(P.x, groundY(P.x, P.z) + 1.5, P.z), 60, 0.8);
    sfx.reborn();
    buzz([30, 40, 60], 0);
    if (!coop) save();
  },
  onChest(c) {
    const r = CHEST_REWARD[c.zone] * (c.place >= 0 ? 1.5 : 1) * G.creditMult(s);
    s.kg += r;
    coop?.find('c', c.i, c.zone, r);
    const at = new THREE.Vector3(c.x, groundY(c.x, c.z) + 1, c.z);
    fx.confetti(at, 90, 1);
    fx.gold(at, 1.4);
    floatAt(c.x, c.z, '+' + fmtKg(r) + ' crediti', true);
    banner('CASSA TROVATA!', `${c.place >= 0 ? explore.places[c.place].name : 'sepolta sotto i rifiuti'} · +${fmtKg(r)} crediti`);
    sfx.bigOne();
    shake = Math.min(1, shake + 0.25);
    buzz([30, 30, 80], 0);
    hud();
    if (!coop) save();
  },
});

// ---------- avvio ----------
async function boot() {
  let away = 0, fromServer = false;
  if (placeWant && !placeData) {
    // il posto vero non è arrivato: niente partita in un mondo sbagliato
    $('title').dataset.phase = 'error';
    $('loading').textContent = `Non riesco a preparare ${placeWant.name} adesso. Riprova tra poco.`;
    return;
  }
  if (coop) {
    // multiplayer: partita nuova da zero (mondo 1, senza tutorial); il mondo e gli acquisti li dà il server
    s.tut = G.TUT_DONE;
    $('play').hidden = true;
    $('loading').textContent = COOP === 'new' ? 'Creo la partita…' : `Entro nella partita ${COOP}…`;
    try {
      await coop.ready;
    } catch {
      $('title').dataset.phase = 'error';
      $('loading').textContent = 'Partita non disponibile';
      return;
    }
    const f = coop.takeField();
    if (f) field.decode(f);
    s.pos = [(Math.random() - 0.5) * 4, 7.5 + Math.random() * 2, 0]; // non tutti nello stesso punto
    s.world = activeWorld(); // il mondo della stanza: bonus prestigio su crediti e robot
    s.place = placeWant ?? undefined;
  } else {
  $('loading').textContent = 'Cerco il tuo salvataggio…';
  const local = G.loadLocal();
  const remote = await pull();
  let st: G.State | null = local;
  if (remote?.data) {
    try {
      const raw = JSON.parse(remote.data);
      const r = Object.assign(G.fresh(), raw) as G.State;
      if (raw.fieldV === undefined) r.fieldV = 1; // salvataggi di prima dei cumuli nuovi (G.FIELD_V)
      if (!st || r.saved > st.saved - 2000) {
        st = r;
        away = remote.away;
        fromServer = true;
      }
    } catch {}
  }
  if (st && !fromServer) away = (Date.now() - st.saved) / 1000;
  if (remote && st && fromServer === false && remote.at) {
    // il locale è più nuovo: il tempo lo conta comunque il server se può (a partire dal suo ultimo salvataggio)
    away = Math.min(away, remote.away);
  }
  if (st) s = st;
  if (q.has('reset')) {
    s = G.fresh();
    away = 0;
  }
  G.migrate(s);
  if (q.has('notut')) s.tut = G.TUT_DONE; // test: senza tutorial
  // mondo: ?world=N lo forza (test); se il salvataggio scelto è di un altro mondo si ricarica in quello
  const samePlace = (s.place ? placeId(s.place.lat, s.place.lon) : '') === (activePlace()?.id ?? '');
  if (q.has('world') || q.has('luogo')) {
    if (s.world !== activeWorld() || !samePlace) Object.assign(s, { world: activeWorld(), field: '', place: placeWant ?? undefined, explore: undefined });
  } else if ((s.world || 0) !== activeWorld() || !samePlace) {
    G.saveLocal(s);
    location.reload();
    return;
  }
  if (q.has('give')) s.kg += Number(q.get('give')) || 1e6;
  if (q.get('tool')) {
    const t = TOOLS.find((x) => x.id === q.get('tool'));
    if (t) {
      if (!s.tools.includes(t.id)) s.tools.push(t.id);
      s.tool = t.id;
    }
  }
  if (q.get('away')) away = Number(q.get('away'));
  if (s.field) field.decode(s.field);
  if (q.get('clean')) {
    // test: pulisci le prime zone (es. ?clean=2)
    const n = Number(q.get('clean'));
    for (let z = 0; z < n; z++) field.sweep(z, 1e12, 6);
  }
  if (q.get('lv')) {
    // test: livello di Bidino (es. ?lv=8 per la gru)
    const lv = Math.max(1, Math.min(60, Number(q.get('lv')) | 0));
    s.fun.level = lv;
    s.fun.xp = Math.max(s.fun.xp, F.xpFor(lv));
  }
  if (q.get('bots')) {
    // test: ?bots=rumba:3,camion:1
    for (const p of q.get('bots')!.split(',')) {
      const [id, n] = p.split(':');
      const arr = (s.bots[id] ||= []);
      arr[s.zoneSel] = (arr[s.zoneSel] || 0) + Number(n || 1);
    }
  }
  } // fine del caricamento da soli
  P.x = s.pos[0];
  P.z = s.pos[1];
  P.h = s.pos[2];
  if (q.get('at')) {
    const [x, z] = q.get('at')!.split(',').map(Number);
    P.x = x;
    P.z = z;
  }
  cam.yaw = P.h + Math.PI;
  if (coop) s.explore = exploreCoopLoad();
  explore.reset(); // stato caricato: luoghi scoperti, casse aperte, nebbia della mappa
  knownOpen = G.zonesOpen(field);
  for (let z = 0; z < ZONES.length; z++) s.fun.milestones[z] = Math.max(s.fun.milestones[z] ?? 0, Math.floor(field.zonePct(z) * 10));
  fillMissions();
  levelHud();
  terrain.refreshAll();
  // la natura è nata col campo vuoto (prima del salvataggio): rilegge tutte le celle, già cresciuta
  nature.cellsChanged({ *[Symbol.iterator]() { for (let c = 0; c < field.cellZone.length; c++) yield c; } }, true);
  field.dirty.clear();
  const qc = q.get('char');
  if (qc && MAKERS[qc]) {
    if (!s.chars.includes(qc)) s.chars.push(qc);
    s.char = qc;
  }
  if (!MAKERS[s.char]) s.char = 'bidino';
  // stile: test ?hat=corona&paint=oro&trail=bolle; sblocchi già guadagnati (salvataggi vecchi) senza annunci
  const sty = styleOf(s);
  for (const k of ['hat', 'paint', 'trail'] as const) {
    const v = q.get(k);
    if (v !== null && (v === '' || cosmetic(v)?.slot === k)) {
      sty[k] = v || (k === 'paint' ? 'base' : '');
      if (v && !sty.owned.includes(v)) sty.owned.push(v);
    }
  }
  newUnlocks(s, true);
  trail.set(sty.trail);
  setChar(s.char, true);
  equip();
  syncFence();
  cam.target.set(P.x, groundY(P.x, P.z) + 1, P.z);
  updateCamera(0);
  $('loading').textContent = 'Preparo il mondo di gioco…';
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  view.warm(P.x, P.z, camera);
  hud();
  renderToolCard();
  const play = $<HTMLButtonElement>('play');
  play.disabled = false;
  $('playLabel').textContent = s.total > 0 ? 'Continua' : 'Gioca';
  $('loading').textContent = s.total > 0 ? `${fmtKg(s.total)} raccolti finora` : hasPad ? 'Usa il pad per muoverti' : 'WASD per muoverti · mouse per aspirare';
  const go = async () => {
    initAudio();
    $('title').hidden = true;
    started = true;
    $('gameUI').inert = false;
    workAt = now;
    canvas.focus();
    if (away > 5) await catchUp(away, fromServer);
    if (coop) return toast('Partita insieme: aspirate, scaricate all’isola ecologica e i crediti finiscono nel salvadanaio comune. Invita gli amici col codice in basso.');
    if (s.total === 0 && !tut.active()) toast('Tieni premuto per aspirare. Quando il cestino è pieno, scaricalo all’isola ecologica accanto al rifugio.');
  };
  play.onclick = go;
  arrived?.();
  if (q.has('play') || q.has('bot') || coop) go();
  if (!coop) {
    daily.mount();
    mountCoopEntry();
    $('title').dataset.phase = 'ready';
  }
  if (q.has('daily')) daily.open(true); // ?daily o ?daily=AAAA-MM-GG: dritti nella sfida
  setInterval(() => {
    s.pos = [P.x, P.z, P.h];
  }, 1000);
}
// ---------- multiplayer (src/coop.ts): main presta questi agganci ----------
if (COOP)
  coop = createCoop({
    scene, field, P, groundY, toast, sideNote, dust,
    pickPlayer: (pid, me) => (me ? void rename() : mapView.open(pid)),
    s: () => s,
    hide: abstractItem,
    fly: (it, to) => {
      if (flyers.length > 160) return false; // troppi in volo: sparisce e basta
      launch(it, 'net', to, 2, 6);
      return true;
    },
    robots: () => robos.map((r) => ({ x: r.x, z: r.z, nozzle: r.model.nozzle })),
    crane: remoteCrane,
    makeChar: makeCharFor,
    makeTool: (id) => {
      const t = makeTool(id);
      optimizeModel(t.group, exercise(t.anim), [t.nozzle, t.seat]);
      return t;
    },
    bale: (x, z) => {
      let st = stations[0], bd = 1e9;
      for (const x2 of stations) {
        const d = Math.hypot(x2.x - x, x2.z - z);
        if (d < bd) (bd = d), (st = x2);
      }
      if (bd > STATION_R + 2 || Math.hypot(x - P.x, z - P.z) > 90) return;
      const back = new THREE.Vector3((Math.random() - 0.5) * 5.4, 1.9, -2.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), st.group.rotation.y).add(st.group.position);
      fx.bale(new THREE.Vector3(x, groundY(x, z) + 1.2, z), back, 1);
    },
    confetti: (p, n) => fx.confetti(p, n, 0.8),
    applied: (w) => {
      if (w.me) {
        if (w.charChanged) setChar(s.char);
        equip();
        renderToolCard();
      }
      if (w.bots) syncRobots(true);
      if (!$('shop').hidden) renderShop(true);
    },
    moved: (w, by, url) => {
      traveling = true;
      started = false;
      document.querySelector('.fin-card')?.remove();
      void travelFade(w, by ? `${by} porta la squadra nel mondo ${w + 1}` : undefined).then(() => location.replace(url));
    },
    hostChanged: (h) => {
      workAt = now; // i robot ripartono da adesso, senza recuperare il tempo
      if (h && Object.keys(s.bots).length) toast('Ora i robot della partita girano sul tuo dispositivo');
    },
    flags: () => (sucking() ? 1 : 0) | (unloading ? 2 : 0),
  }, COOP);
requestAnimationFrame(frame);
void boot();

// per i test headless
(window as any).tm = {
  get s() { return s; }, get coop() { return coop; }, get signs() { return streetSigns; }, startFinale, fireworks, frags, sparks, stacks, tower, abil, benches, cranes, get explore() { return explore; }, openTab: (t: Tab) => ((tab = t), openShop()), enterCrane, exitCrane, setCraneSuck: (v: boolean) => (craneSuck = v), TRASH, music: musicDebug, daily, dn, ba, share, field, P, G, cam, save, flyers, robos: () => robos, scene, renderer, bloom, sun, view, nature, terrain, THREE, makeRobot, makeTool, makeBidino, optimizeModel, exercise, tut, surprise,
};
