// Anteprima dei rifiuti. Build: bun build tools/preview-trash.ts --outfile tools/out/preview-trash.js --target browser
// Pagina: tools/preview-trash.html  ·  ?all = griglia di tutti  ·  ?id=frigo = primo piano  ·  &atlas = mostra l'atlante
//         ?sheet (provino di tutti, o ?sheet=a,b,c) &cols=4  ·  ?tier=1,2 = griglia di alcuni tier  ·  &yaw=0.8 ruota il primo piano  ·  &dist=1.5 moltiplica la distanza della camera  ·  &top = vista dall'alto
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TRASH } from '../src/data';
import { trashGeometry, trashMaterial } from '../src/models/trash';
import { atlas } from '../src/models/brands';

THREE.ColorManagement.enabled = true;
const q = new URLSearchParams(location.search);
const one = q.get('id');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcfe8ff);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x8a7a60, 1.2));
const sun = new THREE.DirectionalLight(0xfff1d6, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0xb9a57e, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.01, 1000);
const controls = new OrbitControls(camera, renderer.domElement);
const labels = document.getElementById('labels')!;
const tags: { el: HTMLElement; p: THREE.Vector3 }[] = [];
const hud = document.getElementById('hud')!;

function add(id: string, x: number, z: number, yaw = 0) {
  const g = trashGeometry(id);
  const m = new THREE.Mesh(g, trashMaterial);
  m.position.set(x, 0, z);
  m.rotation.y = yaw;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  return m;
}
function fitSun(cx: number, cz: number, r: number) {
  sun.position.set(cx + r * 0.9, r * 1.6, cz + r * 0.7);
  sun.target.position.set(cx, 0, cz);
  const c = sun.shadow.camera;
  c.left = c.bottom = -r * 1.3;
  c.right = c.top = r * 1.3;
  c.near = 0.01;
  c.far = r * 5;
  c.updateProjectionMatrix();
}

const sheet = q.get('sheet');
type Cell = { mesh: THREE.Mesh; cam: THREE.PerspectiveCamera; r: number; el: HTMLElement };
const cells: Cell[] = [];
const cols = Number(q.get('cols') ?? 4);
if (sheet !== null) {
  // provino: ogni rifiuto nella sua cella, inquadrato da vicino
  const ids = sheet ? sheet.split(',') : TRASH.map((t) => t.id);
  const rows = Math.ceil(ids.length / cols);
  ids.forEach((id, i) => {
    const mesh = add(id, 0, 0, Number(q.get('yaw') ?? 0.5));
    mesh.visible = false;
    const bs = mesh.geometry.boundingSphere!;
    const r = Math.max(bs.radius, 0.05);
    const d = r * 2.9 * Number(q.get('dist') ?? 1);
    const cam = new THREE.PerspectiveCamera(40, innerWidth / cols / (innerHeight / rows), 0.01, 1000);
    cam.position.set(d * 0.55, q.has('top') ? d : r * 0.6 + d * 0.38, d * 0.85);
    cam.lookAt(0, bs.center.y * 0.7, 0);
    const el = document.createElement('div');
    el.className = 'tag';
    el.textContent = `${id} · ${mesh.geometry.attributes.position.count / 3}`;
    el.style.left = `${((i % cols) + 0.5) * (100 / cols)}%`;
    el.style.top = `${Math.floor(i / cols) * (100 / rows) + 1}%`;
    labels.appendChild(el);
    cells.push({ mesh, cam, r, el });
  });
  renderer.setScissorTest(true);
  renderer.setAnimationLoop(() => {
    const W = innerWidth / cols, H = innerHeight / Math.ceil(cells.length / cols);
    cells.forEach((c, i) => {
      for (const o of cells) o.mesh.visible = o === c;
      fitSun(0, 0, c.r * 2);
      scene.fog = new THREE.Fog(0xcfe8ff, c.r * 10, c.r * 30);
      const x = (i % cols) * W, y = innerHeight - (Math.floor(i / cols) + 1) * H;
      renderer.setViewport(x, y, W, H);
      renderer.setScissor(x, y, W, H);
      renderer.render(scene, c.cam);
    });
  });
} else if (q.has('atlas')) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: atlas, toneMapped: false }));
  m.position.set(0, 1, 0);
  scene.add(m);
  scene.background = new THREE.Color(0x777777);
  camera.position.set(0, 1, 2.45);
  controls.target.set(0, 1, 0);
  fitSun(0, 0, 3);
} else if (one) {
  const kind = TRASH.find((t) => t.id === one);
  const m = add(one, 0, 0, Number(q.get('yaw') ?? 0.5));
  const bs = m.geometry.boundingSphere!;
  const r = Math.max(bs.radius, 0.05);
  const d = r * 3.1 * Number(q.get('dist') ?? 1);
  const top = q.has('top');
  camera.position.set(d * 0.55, top ? d * 1.0 : r * 0.9 + d * 0.32, d * 0.85);
  controls.target.set(0, bs.center.y * 0.8, 0);
  fitSun(0, 0, r * 2);
  scene.fog = new THREE.Fog(0xcfe8ff, d * 3, d * 8);
  hud.textContent = `${kind?.name ?? one} · ${m.geometry.attributes.position.count / 3} tris`;
} else {
  // griglia per tier: una riga per tier, ogni rifiuto distanziato col suo raggio, righe centrate in x
  const tiers = q.get('tier') ? q.get('tier')!.split(',').map(Number) : [0, 1, 2, 3, 4, 5, 6];
  const rad = (id: string) => trashGeometry(id).boundingSphere!.radius;
  let z = 0, prevR = 0, maxX = 0;
  for (const t of tiers) {
    const row = TRASH.filter((k) => k.tier === t);
    const rowR = Math.max(...row.map((k) => rad(k.id)));
    z += prevR + rowR + 0.15;
    const gap = rowR * 0.3 + 0.08;
    const width = row.reduce((w, k) => w + rad(k.id) * 2 + gap, -gap);
    let x = -width / 2;
    for (const k of row) {
      const r = rad(k.id);
      x += r;
      add(k.id, x, z, 0.6);
      const el = document.createElement('div');
      el.className = 'tag';
      el.textContent = `${k.id} · ${trashGeometry(k.id).attributes.position.count / 3}`;
      labels.appendChild(el);
      tags.push({ el, p: new THREE.Vector3(x, trashGeometry(k.id).boundingBox!.max.y + 0.05, z) });
      x += r + gap;
    }
    maxX = Math.max(maxX, width);
    prevR = rowR;
  }
  const span = Math.max(maxX, z);
  camera.position.set(0, span * 0.75, z + span * 0.55);
  controls.target.set(0, 0, z * 0.55);
  fitSun(0, z / 2, span * 0.6);
  scene.fog = new THREE.Fog(0xcfe8ff, span * 2, span * 4);
  hud.textContent = `${TRASH.length} rifiuti`;
}
controls.update();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
const v = new THREE.Vector3();
if (sheet === null) renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
  for (const t of tags) {
    v.copy(t.p).project(camera);
    t.el.style.left = `${((v.x + 1) / 2) * innerWidth}px`;
    t.el.style.top = `${((1 - v.y) / 2) * innerHeight}px`;
  }
});
(window as unknown as { ready: boolean }).ready = true;
