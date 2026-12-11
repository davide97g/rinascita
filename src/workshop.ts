// L'officina del rifugio: il negozio diventa un posto nel mondo. Banco da lavoro con terminale a tubo catodico,
// pannello degli attrezzi, braccio-lampada e una pedana gialla: Bidino ci sale sopra e l'officina si apre.
// Lo schermo mostra i crediti e lampeggia quando c'è qualcosa da comprare; allora si accende anche il faro
// sopra il banco, visibile da lontano (così si torna al rifugio). Lo Shop col tasto B resta per comodità.
import * as THREE from 'three';
import { PI, box, cyl, glow, group, mat, mesh, metal, rbox, sphere } from './models/kit';

export const BENCH_PAD = 1.7; // raggio della pedana

export function buildWorkshop() {
  const g = group();
  // pedana gialla con strisce di pericolo
  const padTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#e8a93a';
    x.fillRect(0, 0, 128, 128);
    x.fillStyle = '#1c1712';
    for (let i = -128; i < 256; i += 32) {
      x.beginPath();
      x.moveTo(i, 0);
      x.lineTo(i + 16, 0);
      x.lineTo(i + 16 - 128, 128);
      x.lineTo(i - 128, 128);
      x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 1);
    return t;
  })();
  const rim = new THREE.Mesh(new THREE.RingGeometry(BENCH_PAD - 0.22, BENCH_PAD, 48, 1), new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.7 }));
  rim.rotation.x = -PI / 2;
  rim.position.y = 0.07;
  const plate = mesh(cyl(BENCH_PAD - 0.2, BENCH_PAD - 0.2, 0.06, 40), metal(0x5d5a55, 0.55), { p: [0, 0.03, 0] }, false);
  plate.receiveShadow = true;
  const padGlow = new THREE.Mesh(new THREE.RingGeometry(BENCH_PAD + 0.02, BENCH_PAD + 0.2, 48), new THREE.MeshBasicMaterial({ color: 0xffc860, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  padGlow.rotation.x = -PI / 2;
  padGlow.position.y = 0.09;
  g.add(rim, plate, padGlow);

  // banco: dietro la pedana (verso -z)
  const bench = group([], { p: [0, 0, -2.3] });
  const steel = metal(0x6d6a64, 0.5), dark = mat(0x2a2622, { rough: 0.8 }), rust = mat(0x8a4a26, { rough: 0.9 });
  bench.add(mesh(rbox(3.2, 0.12, 1.1, 0.03), mat(0x6b4a2e, { rough: 0.85 }), { p: [0, 1.02, 0] })); // piano in legno
  for (const x of [-1.5, 1.5]) for (const z of [-0.45, 0.45]) bench.add(mesh(box(0.1, 1, 0.1), steel, { p: [x, 0.5, z] }));
  bench.add(mesh(box(3.0, 0.06, 0.9), steel, { p: [0, 0.35, 0] })); // ripiano basso
  bench.add(mesh(rbox(0.7, 0.4, 0.5, 0.04), rust, { p: [-1.0, 0.58, 0] }), mesh(rbox(0.5, 0.3, 0.4, 0.04), mat(0xb8302a), { p: [0.9, 0.53, 0.1] })); // cassette
  // pannello forato con gli attrezzi
  const peg = mesh(box(3.2, 1.6, 0.06), mat(0x9c8a6a, { rough: 0.9 }), { p: [0, 2.0, -0.55] });
  bench.add(peg);
  const tools = [
    [-1.2, 2.2, 0.08, 0.7], [-0.95, 2.1, 0.06, 0.9], [-0.7, 2.25, 0.1, 0.5], [0.85, 2.15, 0.07, 0.8], [1.1, 2.0, 0.12, 0.6], [1.3, 2.3, 0.05, 0.5],
  ] as const;
  for (const [x, y, w, h] of tools) bench.add(mesh(box(w, h, 0.05), metal(0xaab0b6, 0.35), { p: [x, y, -0.5] }));
  // terminale a tubo catodico al centro
  const crt = group([], { p: [0, 1.08, -0.05] });
  crt.add(mesh(rbox(1.05, 0.85, 0.8, 0.08), mat(0xd8cfb8, { rough: 0.6 }), { p: [0, 0.45, -0.05] }));
  crt.add(mesh(box(0.86, 0.66, 0.02), dark, { p: [0, 0.47, 0.36] }));
  const sc = document.createElement('canvas');
  sc.width = 256;
  sc.height = 192;
  const screenTex = new THREE.CanvasTexture(sc);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, color: new THREE.Color(1.6, 1.6, 1.6) });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), screenMat);
  screen.position.set(0, 0.47, 0.375);
  crt.add(screen);
  crt.add(mesh(rbox(0.9, 0.08, 0.35, 0.02), mat(0xc8bfa8), { p: [0, 0.02, 0.45], r: [0.15, 0, 0] })); // tastiera
  crt.rotation.x = -0.08;
  bench.add(crt);
  // braccio-lampada
  const arm = group([mesh(cyl(0.12, 0.14, 0.08, 12), dark, { p: [0, 0.04, 0] }), mesh(cyl(0.03, 0.03, 0.9, 6), steel, { p: [0, 0.45, 0], r: [0, 0, 0.3] }), mesh(cyl(0.03, 0.03, 0.7, 6), steel, { p: [-0.35, 1.05, 0], r: [0, 0, -1.0] })], { p: [1.2, 1.08, 0.1] });
  const shade = mesh(cyl(0.06, 0.18, 0.2, 12, true), mat(0x3a3530), { p: [-0.7, 1.25, 0], r: [0, 0, 2.2] });
  arm.add(shade, mesh(sphere(0.06, 8, 6), glow(0xffd590, 2), { p: [-0.66, 1.2, 0] }));
  bench.add(arm);
  // tettoia di lamiera
  bench.add(mesh(box(0.08, 3.0, 0.08), steel, { p: [-1.75, 1.5, -0.6] }), mesh(box(0.08, 3.0, 0.08), steel, { p: [1.75, 1.5, -0.6] }));
  bench.add(mesh(box(3.9, 0.06, 1.8), mat(0x7a6f60, { metal: 0.6, rough: 0.6 }), { p: [0, 3.05, 0.1], r: [0.12, 0, 0] }));
  // insegna
  const signC = document.createElement('canvas');
  signC.width = 512;
  signC.height = 128;
  const sx = signC.getContext('2d')!;
  sx.fillStyle = '#1a1611';
  sx.fillRect(0, 0, 512, 128);
  sx.strokeStyle = '#f2b13c';
  sx.lineWidth = 8;
  sx.strokeRect(6, 6, 500, 116);
  sx.fillStyle = '#f2b13c';
  sx.font = '900 76px "Big Shoulders Display", "Arial Narrow", sans-serif';
  sx.textAlign = 'center';
  sx.textBaseline = 'middle';
  sx.fillText('OFFICINA', 256, 68);
  const signTex = new THREE.CanvasTexture(signC);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.5 }));
  sign.position.set(0, 3.0, 1.02);
  sign.rotation.x = 0.12;
  bench.add(sign);
  // faro: si accende quando c'è qualcosa da comprare
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.18, 0.08) });
  const beacon = new THREE.Mesh(sphere(0.16, 12, 8), beaconMat);
  beacon.position.set(1.6, 3.3, 0.2);
  bench.add(beacon, mesh(cyl(0.1, 0.12, 0.12, 10), dark, { p: [1.6, 3.15, 0.2] }));
  const haloC = document.createElement('canvas');
  haloC.width = haloC.height = 64;
  const hx = haloC.getContext('2d')!;
  const gr = hx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#fff2d0');
  gr.addColorStop(0.3, '#ffb84088');
  gr.addColorStop(1, '#ff900000');
  hx.fillStyle = gr;
  hx.fillRect(0, 0, 64, 64);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(haloC), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }));
  halo.position.copy(beacon.position);
  halo.scale.setScalar(4);
  bench.add(halo);
  g.add(bench);
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m !== rim && m !== padGlow && m !== screen) m.castShadow = true;
  });

  let sig = '', blink = 0;
  function draw(credits: string, line: string, alert: boolean, on: boolean) {
    const x = sc.getContext('2d')!;
    x.fillStyle = '#0f0d08';
    x.fillRect(0, 0, 256, 192);
    x.fillStyle = '#f2b13c';
    x.font = '700 18px "JetBrains Mono", monospace';
    x.fillText('> OFFICINA RIFUGIO', 14, 28);
    x.font = '900 52px "Big Shoulders Display", "Arial Narrow", sans-serif';
    x.fillText(credits, 14, 92, 228);
    x.font = '700 15px "JetBrains Mono", monospace';
    x.fillStyle = alert && on ? '#fff1c8' : '#c9902e';
    x.fillText(line, 14, 134, 228);
    x.fillStyle = '#f2b13c';
    if (on) x.fillRect(14, 150, 12, 18); // cursore
    // righe di scansione
    x.fillStyle = '#00000055';
    for (let y = 0; y < 192; y += 3) x.fillRect(0, y, 256, 1);
    screenTex.needsUpdate = true;
  }
  return {
    group: g,
    /** Ogni frame: crediti e riga del terminale, se c'è da comprare, se Bidino è vicino (la pedana si accende). */
    update(t: number, credits: string, line: string, alert: boolean, near: number) {
      blink = Math.floor(t * 2) % 2;
      const k = credits + '|' + line + '|' + alert + '|' + blink;
      if (k !== sig) {
        sig = k;
        draw(credits, line, alert, !!blink);
      }
      const pulse = 0.5 + Math.sin(t * 5) * 0.5;
      beaconMat.color.setRGB(alert ? 3 * (0.4 + pulse * 0.6) : 0.25, alert ? 1.8 * (0.4 + pulse * 0.6) : 0.18, alert ? 0.5 : 0.08);
      halo.material.opacity = alert ? 0.4 + pulse * 0.5 : 0;
      halo.scale.setScalar(3 + pulse * 2);
      (padGlow.material as THREE.MeshBasicMaterial).opacity = near * (0.35 + pulse * 0.35) + (alert ? 0.15 : 0);
    },
    /** Punto da guardare quando l'officina è aperta (lo schermo), in coordinate del gruppo. */
    focus: new THREE.Vector3(0, 1.6, -2.3),
  };
}
