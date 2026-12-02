// Anteprima dei boss di zona (src/models/bosses.ts). Build:
//   bun build tools/preview-boss.ts --outfile tools/out/preview-boss.js --target browser
// Query: ?b=0..5 (un boss) · ?all (tutti in fila) · &cam=az,el,dist · &t=2 (tempo fermo) · &suck · &hp=0.5 (pezzi staccati)
import * as THREE from 'three';
import { bossKitReady, makeBoss } from '../src/models/bosses';

THREE.ColorManagement.enabled = true;
const q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe0f5);
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x8a7a60, 1.15));
const sun = new THREE.DirectionalLight(0xfff0d8, 3.2);
sun.position.set(30, 45, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, far: 200 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 48), new THREE.MeshStandardMaterial({ color: 0xa89a80, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
// Bidino per la scala: un secchiello giallo alto 1 m
const ref = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.3, 1, 16), new THREE.MeshStandardMaterial({ color: 0xffcc33 }));
ref.position.set(0, 0.5, 0);
ref.castShadow = true;

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 1000);
const info = document.getElementById('info')!;
void bossKitReady.then(() => {
  const list = q.has('all') ? [0, 1, 2, 3, 4, 5] : [Number(q.get('b') ?? 0)];
  const bosses = list.map((z, i) => {
    const m = makeBoss(z);
    m.group.position.x = (i - (list.length - 1) / 2) * 18;
    scene.add(m.group);
    const hp = Number(q.get('hp') ?? 1);
    const order = m.parts.map((_, k) => k).sort((a, b) => m.parts[a].order - m.parts[b].order);
    const gone = Math.floor((1 - hp) * order.length);
    for (let k = 0; k < gone; k++) m.hide(order[k]);
    return m;
  });
  const one = bosses[0];
  ref.position.x = bosses.length === 1 ? one.radius + 2 : 0;
  ref.position.z = bosses.length === 1 ? 2 : 8;
  scene.add(ref);
  info.textContent = bosses.map((m, i) => `${list[i]}: tris ${m.tris} (pezzi ${m.group.userData.trisParts}, deco ${m.group.userData.trisDeco}) · ${m.parts.length} pezzi · r ${m.radius} h ${m.height}`).join('\n');
  const [az, el, dist] = (q.get('cam') || (bosses.length > 1 ? '0,0.25,70' : `0.5,0.25,${one.height * 2.4}`)).split(',').map(Number);
  const h = q.has('all') ? 5 : one.height * 0.45;
  camera.position.set(Math.sin(az) * Math.cos(el) * dist, h + Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist);
  camera.lookAt(0, h, 0);
  const freeze = q.has('t') ? Number(q.get('t')) : null;
  let t = 0, last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t = freeze ?? t + dt;
    for (const m of bosses) m.anim(t, dt, { suck: q.has('suck') ? 1 : 0, hurt: 0, hp: Number(q.get('hp') ?? 1), dead: 0 });
    renderer.render(scene, camera);
  };
  requestAnimationFrame(loop);
});
