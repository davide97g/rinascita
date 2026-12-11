// Ciclo giorno-notte: un giorno intero dura ~22 minuti di gioco (alba, giorno, tramonto dorato, una notte blu
// corta, di nuovo l'alba). Non sostituisce i colori del mondo: li MOLTIPLICA. Cielo, nebbia, emisfero, sole,
// esposizione e bloom tengono un "valore base" (quello che ha messo il resto del gioco, anche se cambia per zona o
// mondo) e qui sopra si applica solo una tinta. Se qualcun altro riscrive un colore, il nuovo diventa la base.
// In più: stelle, luna e bagliore del tramonto in un secondo cielo additivo, lucciole sull'erba pulita la sera,
// lampioni alle isole ecologiche che si accendono col buio. `?time=0..1` blocca l'ora (0 alba, 0.33 mezzogiorno,
// 0.68 tramonto, 0.85 notte), `?day=60` accorcia il giorno a 60 secondi (per provarlo).
import * as THREE from 'three';
import { groundY } from './terrain';

/** Secondi di gioco per un giorno intero. */
export const DAY_SECONDS = 22 * 60;
/** Ora con cui parte un giocatore nuovo: mattina. */
const START = 0.1;

type RGB = [number, number, number];
type Key = {
  u: number; // frazione del giorno
  el: number; // elevazione del sole (gradi), negativa di notte
  top: RGB; // tinte (moltiplicano il colore base, spazio lineare)
  hor: RGB;
  hs: RGB; // emisfero cielo
  hg: RGB; // emisfero terra
  hi: number; // intensità emisfero (fattore)
  kc: RGB; // colore luce principale (sole o luna)
  ki: number; // intensità luce principale (fattore)
  ex: number; // esposizione (fattore)
  bl: number; // bloom: forza in più
  st: number; // stelle 0..1
  gl: number; // bagliore all'orizzonte dalla parte del sole
  gc: RGB; // colore del bagliore
};
const ONE: RGB = [1, 1, 1];
// fotogrammi chiave del giorno; tra uno e l'altro si interpola dolcemente
const K: Key[] = [
  { u: 0.0, el: 0, top: [0.5, 0.46, 0.76], hor: [1.3, 0.68, 0.55], hs: [0.95, 0.72, 0.78], hg: [0.85, 0.7, 0.7], hi: 0.62, kc: [1, 0.58, 0.42], ki: 0.32, ex: 1.0, bl: 0.12, st: 0.05, gl: 0.8, gc: [1, 0.42, 0.3] },
  { u: 0.06, el: 16, top: [0.88, 0.9, 1], hor: [1.12, 0.97, 0.88], hs: [1, 0.95, 0.92], hg: [1, 0.95, 0.9], hi: 0.88, kc: [1, 0.86, 0.72], ki: 0.82, ex: 1.02, bl: 0.03, st: 0, gl: 0.25, gc: [1, 0.7, 0.45] },
  { u: 0.14, el: 40, top: ONE, hor: ONE, hs: ONE, hg: ONE, hi: 1, kc: ONE, ki: 1, ex: 1, bl: 0, st: 0, gl: 0, gc: [1, 0.8, 0.5] },
  { u: 0.33, el: 58, top: ONE, hor: ONE, hs: ONE, hg: ONE, hi: 1, kc: ONE, ki: 1, ex: 1, bl: 0, st: 0, gl: 0, gc: [1, 0.8, 0.5] },
  { u: 0.52, el: 36, top: ONE, hor: ONE, hs: ONE, hg: ONE, hi: 1, kc: [1, 0.97, 0.92], ki: 1, ex: 1, bl: 0, st: 0, gl: 0.05, gc: [1, 0.7, 0.35] },
  { u: 0.61, el: 14, top: [0.82, 0.78, 0.9], hor: [1.32, 0.86, 0.52], hs: [1.12, 0.86, 0.6], hg: [1.16, 0.86, 0.56], hi: 0.86, kc: [1, 0.68, 0.36], ki: 0.95, ex: 1.04, bl: 0.05, st: 0, gl: 0.5, gc: [1, 0.55, 0.22] },
  { u: 0.675, el: 0, top: [0.42, 0.34, 0.66], hor: [1.45, 0.55, 0.24], hs: [0.95, 0.6, 0.55], hg: [0.85, 0.6, 0.5], hi: 0.62, kc: [1, 0.45, 0.2], ki: 0.42, ex: 1.0, bl: 0.12, st: 0, gl: 1.1, gc: [1, 0.38, 0.12] },
  { u: 0.73, el: -9, top: [0.13, 0.13, 0.36], hor: [0.55, 0.36, 0.55], hs: [0.38, 0.4, 0.75], hg: [0.32, 0.3, 0.45], hi: 0.5, kc: [0.6, 0.68, 1], ki: 0.12, ex: 1.18, bl: 0.2, st: 0.45, gl: 0.45, gc: [0.85, 0.3, 0.45] },
  { u: 0.8, el: -28, top: [0.045, 0.06, 0.17], hor: [0.17, 0.22, 0.42], hs: [0.3, 0.42, 0.85], hg: [0.24, 0.27, 0.42], hi: 0.36, kc: [0.55, 0.68, 1], ki: 0.26, ex: 1.18, bl: 0.18, st: 1, gl: 0, gc: [0.5, 0.4, 0.8] },
  { u: 0.91, el: -28, top: [0.045, 0.06, 0.17], hor: [0.17, 0.22, 0.42], hs: [0.3, 0.42, 0.85], hg: [0.24, 0.27, 0.42], hi: 0.36, kc: [0.55, 0.68, 1], ki: 0.26, ex: 1.18, bl: 0.18, st: 1, gl: 0, gc: [0.5, 0.4, 0.8] },
  { u: 0.96, el: -9, top: [0.17, 0.17, 0.42], hor: [0.7, 0.48, 0.62], hs: [0.45, 0.45, 0.78], hg: [0.36, 0.33, 0.48], hi: 0.52, kc: [0.6, 0.66, 1], ki: 0.1, ex: 1.18, bl: 0.18, st: 0.5, gl: 0.5, gc: [0.9, 0.4, 0.55] },
];
const smooth = (x: number) => x * x * (3 - 2 * x);
const lerp3 = (a: RGB, b: RGB, k: number, out: THREE.Color) => out.setRGB(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);

/** Colore "tracciato": la base è quello che il resto del gioco ci scrive; qui si moltiplica per una tinta. */
function tColor(get: () => THREE.Color | undefined | null) {
  let obj: THREE.Color | null = null;
  const base = new THREE.Color(), last = new THREE.Color();
  /** `mix`/`amt`: dopo la tinta si sfuma verso un colore assoluto (la polvere), senza toccare la base. */
  return (mul: THREE.Color, k = 1, mix?: THREE.Color, amt = 0) => {
    const c = get();
    if (!c) return;
    if (c !== obj || !c.equals(last)) {
      obj = c;
      base.copy(c);
    }
    c.copy(base).multiply(mul).multiplyScalar(k);
    if (mix && amt > 0) c.lerp(mix, Math.min(1, amt));
    last.copy(c);
  };
}
/** Numero tracciato: base × f + add. */
function tNum<T extends object>(o: T, key: keyof T) {
  let base = o[key] as number, last = base;
  return (f: number, add = 0) => {
    const v = o[key] as number;
    if (v !== last) base = v;
    const n = base * f + add;
    (o as Record<keyof T, number>)[key] = n;
    last = n;
  };
}

export type DayNightOpts = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  renderer: THREE.WebGLRenderer;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  /** direzione del sole usata da main per piazzare la luce e le ombre: qui la si aggiorna in place */
  sunDir: THREE.Vector3;
  bloom: { strength: number; threshold: number };
  /** isole ecologiche: gruppo + faro + anello (i lampioni vanno accanto, i fari brillano di più al buio) */
  stations: { group: THREE.Object3D; beam: THREE.Mesh; ring: THREE.Mesh }[];
  /** posizione del lampione del rifugio (luce a terra) */
  homeLamp?: THREE.Vector3;
  low: boolean;
  q: URLSearchParams;
};

export function createDayNight(o: DayNightOpts) {
  const { scene, camera, renderer, hemi, sun, sunDir, bloom, q } = o;
  const fixed = q.has('time') ? Math.min(1, Math.max(0, Number(q.get('time')) || 0)) % 1 : null;
  const cycle = Number(q.get('day')) > 0 ? Number(q.get('day')) : DAY_SECONDS;
  // azimut del sole "di mezzogiorno" del gioco originale: a mezzogiorno la luce resta quella di prima
  const AZ0 = Math.atan2(0.32, 0.5);

  // ---------- cielo: trova la cupola di main.ts (uniform top/hor/sun) ----------
  type SkyU = { top?: { value: THREE.Color }; hor?: { value: THREE.Color }; sun?: { value: THREE.Vector3 }; dust?: { value: number } };
  let skyU: SkyU | null = null, skyAt = 0;
  const findSky = () => {
    for (const c of camera.children) {
      const m = (c as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      if (m && (m as THREE.ShaderMaterial).isShaderMaterial && m.uniforms?.top && m.uniforms?.hor) return m.uniforms as SkyU;
    }
    return null;
  };

  // ---------- secondo cielo additivo: stelle, luna, bagliore all'orizzonte ----------
  const night = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: {
      uSun: { value: new THREE.Vector3(0, 1, 0) },
      uMoon: { value: new THREE.Vector3(0, 1, 0) },
      uStars: { value: 0 },
      uMoonA: { value: 0 },
      uGlow: { value: 0 },
      uGlowC: { value: new THREE.Color() },
      uT: { value: 0 },
    },
    vertexShader: 'varying vec3 vD; void main(){ vD = (modelMatrix * vec4(position, 0.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 uSun, uMoon, uGlowC; uniform float uStars, uMoonA, uGlow, uT; varying vec3 vD;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 d = normalize(vD);
        vec3 c = vec3(0.);
        float up = smoothstep(-.01, .06, d.y);
        if (uStars > .001) {
          vec3 g = d * 180.; vec3 i = floor(g); vec3 f = fract(g) - .5;
          float r = h3(i);
          float s = step(.972, r) * smoothstep(.3, .0, length(f)) * (.55 + .45 * sin(uT * (1.5 + r * 4.) + r * 60.));
          float big = step(.996, r);
          c += mix(vec3(.75, .82, 1.), vec3(1., .92, .8), fract(r * 37.)) * s * (1. + big * 2.) * uStars * up * smoothstep(.0, .2, d.y) * 2.2;
          // via lattea: una fascia appena accennata
          float band = exp(-pow(dot(d, normalize(vec3(.35, .45, -.82))) * 4., 2.));
          c += vec3(.18, .2, .32) * band * uStars * up * .35 * (.6 + .4 * h3(floor(d * 60.)));
        }
        if (uMoonA > .001) {
          float m = dot(d, uMoon);
          float disc = smoothstep(.99955, .99972, m);
          // crateri finti: macchie più scure sul disco
          float spot = .82 + .18 * h3(floor(d * 900.));
          c += vec3(.9, .94, 1.) * disc * 2.2 * spot * uMoonA;
          c += vec3(.35, .45, .75) * (pow(max(m, 0.), 900.) * .5 + pow(max(m, 0.), 40.) * .07) * uMoonA * up;
        }
        if (uGlow > .001) {
          vec2 a = normalize(d.xz + 1e-5), b = normalize(uSun.xz + 1e-5);
          float s = max(0., dot(a, b) * .5 + .5);
          float lowS = exp(-max(d.y, 0.) * 5.);
          c += uGlowC * uGlow * (pow(s, 7.) * 1.3 + pow(s, 1.5) * .2) * lowS * smoothstep(-.03, .03, d.y);
          // disco del sole caldo vicino all'orizzonte
          float sd = dot(d, uSun);
          c += uGlowC * uGlow * pow(max(sd, 0.), 80.) * .8;
        }
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const nightSky = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 16), night);
  nightSky.renderOrder = -1;
  nightSky.frustumCulled = false;
  camera.add(nightSky);

  // ---------- lucciole ----------
  const FN = o.low ? 48 : 110;
  const ffMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.9, 0.45), fog: true });
  const flies = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 6, 4), ffMat, FN);
  flies.frustumCulled = false;
  flies.count = 0;
  scene.add(flies);
  const ff = Array.from({ length: FN }, () => ({ x: 0, y: 0, z: 0, ph: Math.random() * 100, sp: 0.6 + Math.random() * 0.8, on: false }));
  let ffAt = -9, ffX = 1e9, ffZ = 1e9;

  // ---------- lampioni alle isole ecologiche + pozze di luce a terra ----------
  const lampPos: THREE.Vector3[] = [];
  const poolPos: THREE.Vector3[] = [];
  const _v = new THREE.Vector3();
  o.stations.forEach((st, i) => {
    if (i === 0) return; // l'isola del rifugio ha già il lampione della casetta
    st.group.updateMatrixWorld(true);
    const p = st.group.localToWorld(_v.set(5.4, 0, -0.6)).clone();
    p.y = groundY(p.x, p.z);
    lampPos.push(p);
    const pool = st.group.localToWorld(_v.set(2.2, 0, 0.6)).clone();
    pool.y = groundY(pool.x, pool.z) + 0.14;
    poolPos.push(pool);
  });
  if (o.homeLamp) poolPos.push(o.homeLamp.clone().setY(groundY(o.homeLamp.x, o.homeLamp.z) + 0.14));
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6);
  poleGeo.translate(0, 2.1, 0);
  const arm = new THREE.BoxGeometry(0.9, 0.08, 0.08);
  arm.translate(-0.4, 4.15, 0);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2b3140, roughness: 0.6 }), lampPos.length);
  const arms = new THREE.InstancedMesh(arm, poles.material as THREE.Material, lampPos.length);
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.92, 0.7) });
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 10, 6), headMat, lampPos.length);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _y = new THREE.Vector3(0, 1, 0);
  lampPos.forEach((p, i) => {
    const rot = Math.atan2(-p.x, -p.z) + Math.PI / 2;
    _q.setFromAxisAngle(_y, rot);
    poles.setMatrixAt(i, _m.compose(p, _q, _s));
    arms.setMatrixAt(i, _m.compose(p, _q, _s));
    _v.set(-0.8, 4.0, 0).applyQuaternion(_q).add(p);
    heads.setMatrixAt(i, _m.compose(_v, _q.identity(), _s));
  });
  poles.castShadow = arms.castShadow = true;
  for (const m of [poles, arms, heads]) {
    m.computeBoundingSphere();
    scene.add(m);
  }
  // pozza di luce: un disco a gradiente, additivo, appoggiato a terra
  const pc = document.createElement('canvas');
  pc.width = pc.height = 64;
  {
    const g = pc.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  const poolTex = new THREE.CanvasTexture(pc);
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: new THREE.Color(1, 0.7, 0.35), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 });
  const poolGeo = new THREE.PlaneGeometry(13, 13);
  poolGeo.rotateX(-Math.PI / 2);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, poolPos.length);
  poolPos.forEach((p, i) => pools.setMatrixAt(i, _m.compose(p, _q.identity(), _s)));
  pools.computeBoundingSphere();
  pools.renderOrder = 1;
  scene.add(pools);

  // ---------- valori tracciati ----------
  const tTop = tColor(() => skyU?.top?.value), tHor = tColor(() => skyU?.hor?.value);
  const tFog = tColor(() => scene.fog?.color);
  const tHs = tColor(() => hemi.color), tHg = tColor(() => hemi.groundColor), tKc = tColor(() => sun.color);
  const tHi = tNum(hemi, 'intensity'), tKi = tNum(sun, 'intensity'), tEx = tNum(renderer, 'toneMappingExposure');
  const tBs = tNum(bloom, 'strength'), tBt = tNum(bloom, 'threshold');
  const beamMat = o.stations[0]?.beam.material as THREE.MeshBasicMaterial | undefined;
  const ringMat = o.stations[0]?.ring.material as THREE.MeshBasicMaterial | undefined;
  const tBeam = tColor(() => beamMat?.color), tRing = tColor(() => ringMat?.color);

  const cur = { top: new THREE.Color(), hor: new THREE.Color(), hs: new THREE.Color(), hg: new THREE.Color(), kc: new THREE.Color(), gc: new THREE.Color() };
  const W = new THREE.Color(1, 1, 1);
  const hzC = new THREE.Color(), hzTop = new THREE.Color(), hzLight = new THREE.Color();
  const SUN_DUST = new THREE.Color(1, 0.62, 0.34);
  const sunV = new THREE.Vector3(), moonV = new THREE.Vector3();
  /** Stato del giorno all'ora u: interpola i fotogrammi chiave. */
  function sample(u: number) {
    u = ((u % 1) + 1) % 1;
    let i = K.length - 1;
    for (let k = 0; k < K.length; k++) if (K[k].u <= u) i = k;
    const a = K[i], b = K[(i + 1) % K.length];
    const span = (b.u - a.u + 1) % 1 || 1;
    const k = smooth(((u - a.u + 1) % 1) / span);
    const n = (x: number, y: number) => x + (y - x) * k;
    lerp3(a.top, b.top, k, cur.top);
    lerp3(a.hor, b.hor, k, cur.hor);
    lerp3(a.hs, b.hs, k, cur.hs);
    lerp3(a.hg, b.hg, k, cur.hg);
    lerp3(a.kc, b.kc, k, cur.kc);
    lerp3(a.gc, b.gc, k, cur.gc);
    return { el: n(a.el, b.el), hi: n(a.hi, b.hi), ki: n(a.ki, b.ki), ex: n(a.ex, b.ex), bl: n(a.bl, b.bl), st: n(a.st, b.st), gl: n(a.gl, b.gl) };
  }

  const state = { u: fixed ?? START, night: 0, dusk: 0, game: fixed ?? START };
  /** Applica l'ora u a luci, cielo, nebbia ed effetti. */
  function apply(u: number, haze?: { amount: number; color: THREE.Color }) {
    const S = sample(u);
    state.u = ((u % 1) + 1) % 1;
    // sole: da est (alba, u=0) a ovest (tramonto, u≈0.675), poi sotto l'orizzonte; la luna di notte
    const dayK = Math.min(1, state.u / 0.675);
    const az = AZ0 + (dayK - 0.5) * 2 * 1.75;
    const el = (S.el * Math.PI) / 180;
    sunV.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    const mk = (((state.u - 0.69 + 1) % 1) / 0.3); // la luna sorge al crepuscolo e tramonta prima dell'alba
    const mOn = mk >= 0 && mk <= 1 ? Math.sin(mk * Math.PI) : 0;
    const maz = AZ0 + Math.PI * 0.15 + (mk - 0.5) * 2.4;
    const mel = Math.max(0.05, mOn) * 0.62;
    moonV.set(Math.cos(mel) * Math.cos(maz), Math.sin(mel), Math.cos(mel) * Math.sin(maz));
    // luce principale: il sole finché è (quasi) sopra l'orizzonte, poi la luna. L'intensità passa da ~0 allo scambio.
    const useSun = state.u < 0.7 || state.u > 0.975;
    if (useSun) {
      const ke = Math.max(el, (8 * Math.PI) / 180);
      sunDir.set(Math.cos(ke) * Math.cos(az), Math.sin(ke), Math.cos(ke) * Math.sin(az));
    } else {
      const ke = Math.max(mel, (32 * Math.PI) / 180);
      sunDir.set(Math.cos(ke) * Math.cos(maz), Math.sin(ke), Math.cos(ke) * Math.sin(maz));
    }
    // vicino allo scambio sole/luna la luce si spegne del tutto (niente salti d'ombra)
    const sw = Math.min(Math.abs(state.u - 0.7), Math.abs(state.u - 0.975));
    const swK = Math.min(1, sw / 0.012);
    state.night = Math.min(1, Math.max(0, S.st));
    state.dusk = Math.max(0, Math.min(1, (S.st + S.gl * 0.3) * 1.2 - 0.05));

    if (performance.now() - skyAt > 2000 || !skyU) {
      skyAt = performance.now();
      skyU = findSky();
    }
    // polvere: l'aria prende il colore della polvere (tinto dall'ora: arancio al tramonto, scura di notte);
    // il sole si vela e si scalda, la luce diffusa cresce (ombre più morbide), il cielo diventa un muro ambra
    const hazeAmount = haze?.amount ?? 0;
    const hz = hzC.copy(haze?.color ?? W).multiply(cur.hor);
    hzTop.copy(hz).multiplyScalar(0.82);
    hzLight.copy(hz).multiplyScalar(1.6);
    tTop(cur.top, 1, hzTop, hazeAmount * 0.9);
    tHor(cur.hor, 1, hz, hazeAmount * 0.96);
    tFog(cur.hor, 1, hz, hazeAmount * 0.98);
    if (skyU?.sun) skyU.sun.value.copy(sunV);
    if (skyU?.dust) skyU.dust.value = hazeAmount;
    tHs(cur.hs, 1, hzLight, hazeAmount * 0.55);
    tHg(cur.hg, 1, hzLight, hazeAmount * 0.3);
    tHi(S.hi * (1 + hazeAmount * 0.18));
    tKc(cur.kc, 1, SUN_DUST, hazeAmount * 0.6);
    tKi(S.ki * swK * (1 - hazeAmount * 0.42));
    tEx(S.ex * (1 - hazeAmount * 0.08));
    tBs(1 + S.bl, 0);
    tBt(1 - S.bl * 0.35);
    // fari e anelli delle isole brillano di più col buio
    tBeam(W, 1 + state.night * 0.6);
    tRing(W, 1 + state.night * 0.2);
    night.uniforms.uSun.value.copy(sunV);
    night.uniforms.uMoon.value.copy(moonV);
    night.uniforms.uStars.value = S.st;
    night.uniforms.uMoonA.value = mOn * Math.min(1, S.st * 1.5 + 0.15);
    night.uniforms.uGlow.value = S.gl;
    night.uniforms.uGlowC.value.copy(cur.gc).multiplyScalar(0.4);
    nightSky.visible = S.st > 0.001 || S.gl > 0.001 || mOn * S.st > 0.001;
    // lampioni: si accendono al tramonto
    const lamp = Math.min(1, Math.max(0, (S.st + S.gl * 0.25) * 1.3));
    headMat.color.setRGB(1, 0.92, 0.7).multiplyScalar(0.6 + lamp * 3.2);
    poolMat.opacity = lamp * 0.42;
    pools.visible = lamp > 0.01;
    return S;
  }

  /** Ogni frame. `play` = secondi giocati (l'ora segue il gioco, non l'orologio). */
  function update(dt: number, play: number, px: number, pz: number, clean: (x: number, z: number) => boolean, t: number, haze?: Parameters<typeof apply>[1]) {
    const u = fixed ?? (START + play / cycle) % 1;
    state.game = u;
    apply(u, haze);
    night.uniforms.uT.value = t;
    // lucciole: dove l'erba è pulita, quando fa buio
    const want = state.night > 0.2 ? Math.round(FN * Math.min(1, (state.night - 0.2) * 1.6)) : 0;
    if (want === 0) {
      flies.count = 0;
      return;
    }
    if (t - ffAt > 1 || Math.abs(px - ffX) + Math.abs(pz - ffZ) > 25) {
      ffAt = t;
      ffX = px;
      ffZ = pz;
      for (let i = 0; i < FN; i++) {
        const f = ff[i];
        if (f.on && Math.abs(f.x - px) + Math.abs(f.z - pz) < 50 && Math.random() > 0.04) continue;
        f.on = false;
        for (let k = 0; k < 3; k++) {
          const a = Math.random() * 6.283, r = 4 + Math.random() * 34;
          const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
          if (clean(x, z)) {
            f.x = x;
            f.z = z;
            f.y = groundY(x, z) + 0.3 + Math.random() * 1.4;
            f.on = true;
            break;
          }
        }
      }
    }
    let n = 0;
    for (let i = 0; i < FN && n < want; i++) {
      const f = ff[i];
      if (!f.on) continue;
      const p = f.ph + t * f.sp;
      // lampeggio lento: accesa ~metà del tempo
      const blink = Math.max(0, Math.sin(p * 1.3) * 1.6 - 0.4);
      _v.set(f.x + Math.sin(p * 0.7) * 1.6, f.y + Math.sin(p * 1.1) * 0.35, f.z + Math.cos(p * 0.55) * 1.6);
      flies.setMatrixAt(n++, _m.compose(_v, _q.identity(), _s.setScalar(Math.min(1, blink) * (0.8 + 0.4 * Math.sin(p * 9)))));
    }
    _s.set(1, 1, 1);
    flies.count = n;
    flies.instanceMatrix.needsUpdate = true;
  }

  return {
    update,
    /** Forza un'ora per un attimo (foto prima/dopo con la stessa luce) e poi rimette quella del gioco. */
    apply,
    state,
    fixed,
    cycle,
    hideFlies: () => (flies.count = 0),
  };
}
