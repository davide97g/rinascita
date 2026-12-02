// Anteprima di Bidino, attrezzi e robot. Build:
//   bun build tools/preview-gear.ts --outfile tools/out/preview-gear.js --target browser
// Query: ?bidino&tool=dysan · ?char=cingo&tool=kercher · ?robot=camion · ?all · &suck · &t=2 (tempo fermo) · &speed=3
//        &cam=az,el,dist · &power=1 · &pile (o &pile=0.5: il mucchio di rifiuti come in gioco, pieno o a metà)
// Stile: &hat=corona&paint=oro (su ?bidino / ?char=cingo / ?chars) · ?hats (tutti i cappelli in fila, &char=cingo)
//        · ?paints (tutte le vernici in fila) · robot che crescono: ?robot=camion&lvl=3 · ?robot=camion&lvls (1..5)
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeBidino } from '../src/models/bidino';
import { makeCingo } from '../src/models/cingo';
import { trashGeometry, trashMaterial } from '../src/models/trash';
import { makeTool, triCount } from '../src/models/tools';
import { makeRobot } from '../src/models/robots';
import { TOOLS, BOTS } from '../src/data';
import { dressChar, decorateRobot } from '../src/models/accessories';
import { HATS, PAINTS } from '../src/cosmetics';

THREE.ColorManagement.enabled = true;
const q = new URLSearchParams(location.search);
const sucking = q.has('suck');
const freeze = q.has('t') ? Number(q.get('t')) : null;
const speed = Number(q.get('speed') ?? 0);
const power = Number(q.get('power') ?? 1);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe0f5);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x8a7a60, 1.2));
const sun = new THREE.DirectionalLight(0xffe2b8, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshStandardMaterial({ color: 0x7cc24e, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

type Anim = (t: number, dt: number) => void;
const anims: Anim[] = [];
const root = new THREE.Group();
scene.add(root);
const lines: string[] = [];

type Char = { group: THREE.Group; hand: THREE.Object3D; body: THREE.Object3D; pile?: THREE.Object3D; head?: THREE.Object3D; anim(t: number, dt: number, s: { speed: number; sucking: boolean; riding: boolean }): void };
const CHARS: Record<string, () => Char> = { bidino: makeBidino, cingo: makeCingo };
/** Il mucchio come lo costruisce main.ts (nello spazio del corpo di Bidino, scala 0,5). */
function pileOn(c: Char, fill: number) {
  const pile = new THREE.Group();
  const kinds = ['lattina', 'sacco', 'pacco', 'bottiglia', 'patatine', 'pizza', 'lattina2', 'bicchiere', 'sacco', 'prongles', 'pacco', 'scarpa', 'bottiglia2', 'nutolla'];
  kinds.forEach((id, i) => {
    if (i >= Math.round(kinds.length * fill)) return;
    const m = new THREE.Mesh(trashGeometry(id), trashMaterial);
    const a = i * 2.4, r = 0.1 + (i % 4) * 0.07;
    m.position.set(Math.cos(a) * r, 0.84 + Math.floor(i / 4) * 0.12, Math.sin(a) * r - 0.05);
    m.rotation.set(i * 1.7, i * 2.9, i * 0.6);
    m.scale.setScalar((id === 'sacco' || id === 'pacco' ? 0.55 : 1.2) / 0.5);
    pile.add(m);
  });
  (c.pile || c.body).add(pile);
}
function bidinoWith(toolId: string | null, charId = 'bidino', hat = q.get('hat') || '', paint = q.get('paint') || 'base') {
  const g = new THREE.Group();
  const b = (CHARS[charId] || makeBidino)();
  const hatAnim = dressChar(b, charId, hat, paint);
  if (q.has('pile')) pileOn(b, Number(q.get('pile') || 1));
  const tool = toolId ? makeTool(toolId) : null;
  if (tool && tool.mount === 'ride') {
    g.add(tool.group);
    tool.seat!.add(b.group);
  } else {
    g.add(b.group);
    if (tool) b.hand.add(tool.group);
  }
  const riding = tool?.mount === 'ride';
  anims.push((t, dt) => {
    b.anim(t, dt, { speed, sucking, riding });
    hatAnim?.(t, dt, speed, sucking);
    tool?.anim(t, dt, { speed, sucking, power });
  });
  const nb = triCount(b.group) - (tool && !riding ? triCount(tool.group) : 0);
  lines.push(`${charId}${toolId ? '+' + toolId : ''}: ${charId} ${riding ? triCount(b.group) : nb} tris${tool ? `, ${toolId} ${riding ? triCount(tool.group) - triCount(b.group) : triCount(tool.group)} tris (${tool.mount})` : ''}`);
  return g;
}
function robot(id: string, lvl = Number(q.get('lvl') || 1)) {
  const r = decorateRobot(makeRobot(id), lvl);
  const g = new THREE.Group();
  g.add(r.group);
  if (r.hover) r.group.position.y = r.hover;
  anims.push((t, dt) => r.anim(t, dt, { speed, sucking }));
  lines.push(`${id}: ${triCount(r.group)} tris${r.hover ? ` hover ${r.hover}` : ''}`);
  return g;
}
function marker(o: THREE.Object3D) {
  // freccia della bocchetta (asse +Z) per controllo
  if (!q.has('nozzles')) return;
  const n = o.getObjectByName('nozzle');
  if (n) n.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 0.5, 0xff00ff));
}

if (q.has('all')) {
  let x = 0;
  for (const t of TOOLS) {
    const g = bidinoWith(t.id);
    marker(g);
    const w = t.id === 'spazzatrice' ? 2.2 : t.id === 'turbina' ? 1.8 : 1.4;
    g.position.x = x + w / 2;
    x += w;
    root.add(g);
  }
  x = -2;
  const sizes: Record<string, number> = { rumba: 1, spazzolone: 1.2, apetta: 2, camion: 3.2, ruspa: 3.4, droni: 4.5, dirigibile: 8 };
  for (const b of BOTS) {
    const g = robot(b.id);
    const w = sizes[b.id] ?? 2;
    g.position.set(x + w / 2, 0, -6 - w * 0.6);
    if (b.id === 'dirigibile') g.scale.setScalar(0.35), (g.children[0].position.y = 6);
    if (b.id === 'droni') g.children[0].position.y = 2.5;
    x += w * 1.25;
    root.add(g);
  }
} else if (q.has('robot') && q.has('lvls')) {
  // lo stesso robot ai livelli 1..5
  let x = 0;
  for (let l = 1; l <= 5; l++) {
    const g = robot(q.get('robot')!, l);
    const w = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).x;
    g.position.x = x + w / 2;
    x += w * 1.25;
    root.add(g);
  }
} else if (q.has('hats') || q.has('paints')) {
  // tutti i cappelli (o tutte le vernici) sul personaggio, in fila
  const list = q.has('hats') ? HATS : PAINTS;
  list.forEach((c, i) => {
    const g = q.has('hats') ? bidinoWith(q.get('tool'), q.get('char') ?? 'bidino', c.id) : bidinoWith(q.get('tool'), q.get('char') ?? 'bidino', q.get('hat') || '', c.id);
    g.position.x = (i % 4) * 1.1;
    g.position.z = -Math.floor(i / 4) * 1.3;
    root.add(g);
  });
} else if (q.has('robot')) {
  const g = robot(q.get('robot')!);
  marker(g);
  root.add(g);
} else if (q.has('chars')) {
  // tutti i personaggi in fila, stesso attrezzo: per confrontare scala e mano
  Object.keys(CHARS).forEach((id, i) => {
    const g = bidinoWith(q.get('tool'), id);
    g.position.x = i * 1.2;
    root.add(g);
  });
} else {
  const g = bidinoWith(q.get('tool'), q.get('char') ?? 'bidino');
  marker(g);
  root.add(g);
}
TOOLS.forEach(() => 0);

// ---------- camera ----------
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 2000);
root.updateMatrixWorld(true);
anims.forEach((a) => a(freeze ?? 0, 0.016));
const bb = new THREE.Box3().setFromObject(root);
const c = bb.getCenter(new THREE.Vector3()), size = bb.getSize(new THREE.Vector3());
const rad = size.length() / 2;
const [az, el, dist] = (q.get('cam') ?? '').split(',').map(Number);
const A = ((isNaN(az) ? 35 : az) * Math.PI) / 180, E = ((isNaN(el) ? 18 : el) * Math.PI) / 180;
const D = isNaN(dist) ? rad / Math.sin((camera.fov * Math.PI) / 360) * 0.95 : dist;
camera.position.set(c.x + Math.sin(A) * Math.cos(E) * D, c.y + Math.sin(E) * D, c.z + Math.cos(A) * Math.cos(E) * D);
camera.lookAt(c);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(c);
sun.position.set(c.x + rad * 1.2, c.y + rad * 2.2, c.z + rad * 1.4);
sun.target.position.copy(c);
const sc = sun.shadow.camera as THREE.OrthographicCamera;
sc.left = sc.bottom = -rad * 1.3;
sc.right = sc.top = rad * 1.3;
sc.near = 0.1;
sc.far = rad * 6;
sc.updateProjectionMatrix();
scene.fog = new THREE.Fog(0xbfe0f5, D * 1.5, D * 6);

const info = document.getElementById('info')!;
info.textContent = lines.join('\n');
console.log(lines.join('\n'));
if (q.has('debug')) {
  const agg = new Map<string, number>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const gg = m.geometry;
    const n = (gg.index ? gg.index.count : gg.attributes.position.count) / 3;
    const k = gg.type + ':' + Math.round(n);
    agg.set(k, (agg.get(k) ?? 0) + n);
  });
  console.log([...agg].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => k + ' total ' + Math.round(v)).join('\n'));
}
(window as any).__ready = true;

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});
const clock = new THREE.Clock();
let t = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  t += dt;
  const tt = freeze ?? t;
  for (const a of anims) a(tt, freeze !== null ? 0.016 : dt);
  controls.update();
  renderer.render(scene, camera);
});
