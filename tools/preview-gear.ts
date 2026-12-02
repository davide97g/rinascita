// Anteprima di Bidino, attrezzi e robot. Build:
//   bun build tools/preview-gear.ts --outfile tools/out/preview-gear.js --target browser
// Query: ?bidino&tool=dysan · ?robot=camion · ?all · &suck · &t=2 (tempo fermo) · &speed=3 · &cam=az,el,dist · &power=1
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeBidino } from '../src/models/bidino';
import { makeTool, triCount } from '../src/models/tools';
import { makeRobot } from '../src/models/robots';
import { TOOLS, BOTS } from '../src/data';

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

function bidinoWith(toolId: string | null) {
  const g = new THREE.Group();
  const b = makeBidino();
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
    tool?.anim(t, dt, { speed, sucking, power });
  });
  const nb = triCount(b.group) - (tool && !riding ? triCount(tool.group) : 0);
  lines.push(`bidino${toolId ? '+' + toolId : ''}: bidino ${riding ? triCount(b.group) : nb} tris${tool ? `, ${toolId} ${riding ? triCount(tool.group) - triCount(b.group) : triCount(tool.group)} tris (${tool.mount})` : ''}`);
  return g;
}
function robot(id: string) {
  const r = makeRobot(id);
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
} else if (q.has('robot')) {
  const g = robot(q.get('robot')!);
  marker(g);
  root.add(g);
} else {
  const g = bidinoWith(q.get('tool'));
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
