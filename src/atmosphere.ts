// Atmosfera "polvere": il mondo sporco è un deserto ambra di rifiuti sotto un sole velato, il mondo pulito torna
// limpido. Tre pezzi, tutti guidati da `dust` (0..1, da smog.update: polvere locale + polvere di fondo della zona):
// - grade: passata finale sullo schermo (seppia e nero sollevato con la polvere, vignetta e grana sempre leggere)
// - motes: pulviscolo che il vento porta attorno alla camera
// - backdrop: oltre il bordo del mondo, montagne di rifiuti e torri di balle compattate che sfumano nella foschia
//   (prospettiva aerea fatta a mano: non usano la nebbia della scena, che a quella distanza le cancellerebbe)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { hash } from './field';

// ---------- grade ----------
export function createGrade(low: boolean) {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uDust: { value: 0 },
      uTime: { value: 0 },
      uAspect: { value: 1 },
      uGrain: { value: low ? 0.025 : 0.035 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uDust, uTime, uAspect, uGrain; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(.299, .587, .114));
        // seppia: meno saturazione, ombre marroni, luci color crema
        vec3 sepia = mix(vec3(.17, .11, .07), vec3(1.04, .94, .78), smoothstep(0., 1., l)) * (.55 + l * .6);
        c = mix(c, sepia, uDust * .32);
        c = mix(c, vec3(l) * vec3(1.06, .98, .86), uDust * .18);
        // nero sollevato (aria spessa) e un filo di contrasto sulle luci
        c = c * (1. - uDust * .1) + vec3(.13, .09, .06) * uDust * .1;
        // vignetta morbida, più forte con la polvere
        vec2 d = (vUv - .5) * vec2(uAspect, 1.);
        c *= mix(1., smoothstep(1.05, .25, length(d)), .38 + uDust * .22);
        // grana di pellicola
        c += (h(vUv * 917. + fract(uTime * 7.3) * 31.) - .5) * uGrain;
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  return {
    pass,
    update(dust: number, t: number, aspect: number) {
      pass.uniforms.uDust.value = dust;
      pass.uniforms.uTime.value = t;
      pass.uniforms.uAspect.value = aspect;
    },
  };
}

// ---------- pulviscolo ----------
const CREAM = new THREE.Color(1, 0.95, 0.85);
export function createMotes(low: boolean) {
  const n = low ? 220 : 520;
  const BOX = new THREE.Vector3(46, 16, 46);
  const pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = hash(i, 11) * BOX.x;
    pos[i * 3 + 1] = hash(i, 12) * BOX.y;
    pos[i * 3 + 2] = hash(i, 13) * BOX.z;
    seed[i] = hash(i, 14);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const uniforms = {
    uT: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uBox: { value: BOX },
    uAlpha: { value: 0 },
    uColor: { value: new THREE.Color(0xf0d2a8) },
    uPx: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float seed; uniform float uT, uPx; uniform vec3 uCam, uBox; varying float vA;
      void main(){
        // il vento spinge verso +x/+z, ogni granello ondeggia; il box si ripete attorno alla camera
        vec3 w = vec3(2.2 + seed * 1.6, sin(uT * .7 + seed * 40.) * .35, 1.1 + seed) * uT;
        w.y += sin(uT * (.9 + seed) + seed * 17.) * .6;
        vec3 p = mod(position + w - uCam, uBox) - uBox * .5 + uCam;
        p.y = uCam.y - 3. + mod(position.y + w.y, uBox.y);
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        float dist = -mv.z;
        vA = smoothstep(.6, 3., dist) * (1. - smoothstep(14., 23., dist)) * (.35 + seed * .65);
        gl_PointSize = uPx * (1.2 + seed * 2.4) * 18. / max(dist, .5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uAlpha; uniform vec3 uColor; varying float vA;
      void main(){ vec2 q = gl_PointCoord - .5; float r = dot(q, q); if (r > .25) discard;
        gl_FragColor = vec4(uColor, uAlpha * vA * smoothstep(.25, .0, r)); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  return {
    points: pts,
    update(cam: THREE.Vector3, t: number, dust: number, air: THREE.Color, dpr: number) {
      uniforms.uT.value = t;
      uniforms.uCam.value.copy(cam);
      uniforms.uPx.value = dpr;
      uniforms.uAlpha.value = 0.08 + dust * 0.62;
      uniforms.uColor.value.copy(air).lerp(CREAM, 0.55);
      pts.visible = uniforms.uAlpha.value > 0.01;
    },
  };
}

// ---------- orizzonte ----------
/** Silhouette oltre il bordo: catena di cumuli, torri di balle compattate, gru e tralicci. */
export function createBackdrop(fog: THREE.Fog) {
  const parts: THREE.BufferGeometry[] = [];
  const add = (geo: THREE.BufferGeometry, layer: number) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.getAttribute('position').count;
    g.setAttribute('layer', new THREE.BufferAttribute(new Float32Array(n).fill(layer), 1));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const box = (x: number, y: number, z: number, w: number, hgt: number, d: number, ry: number, layer: number, rz = 0) => {
    const b = new THREE.BoxGeometry(1, 1, 1);
    b.applyMatrix4(m.compose(p.set(x, y, z), q.setFromEuler(e.set(0, ry, rz)), sc.set(w, hgt, d)));
    add(b, layer);
  };

  // catena di cumuli: colline bitorzolute (blob schiacciati che si sovrappongono) con relitti grossi sopra
  for (let ring = 0; ring < 2; ring++) {
    const R = ring ? 1500 : 1100, seg = ring ? 70 : 95, layer = ring ? 0.88 : 0.66;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const hgt = (ring ? 70 : 35) + hash(i, 300 + ring) * (ring ? 150 : 80) + Math.sin(a * 3 + ring * 2) * 22;
      for (let k = 0; k < 3; k++) {
        const ka = a + (k - 1) * (Math.PI / seg) * 0.9 + (hash(i * 5 + k, 305) - 0.5) * 0.02;
        const kr = R + (hash(i * 5 + k, 306) - 0.5) * 90;
        const kh = hgt * (0.55 + hash(i * 5 + k, 307) * 0.5);
        const blob = new THREE.IcosahedronGeometry(1, 1);
        blob.applyMatrix4(m.compose(p.set(Math.cos(ka) * kr, -6, Math.sin(ka) * kr), q.setFromEuler(e.set(0, hash(i * 5 + k, 308) * 6, 0)), sc.set(60 + hash(i * 5 + k, 309) * 55, kh, 50 + hash(i * 5 + k, 310) * 40)));
        add(blob, layer);
      }
      // relitti sulla cresta: auto, container, frigoriferi (scatole storte)
      for (let k = 0; k < 2; k++) {
        const ka = a + (hash(i * 7 + k, 330 + ring) - 0.5) * 0.05;
        const kr = R + (hash(i * 7 + k, 340) - 0.5) * 50;
        box(Math.cos(ka) * kr, hgt * (0.5 + hash(i * 7 + k, 350) * 0.35), Math.sin(ka) * kr, 14 + hash(i, 360 + k) * 26, 8 + hash(i, 370 + k) * 14, 10 + hash(i, 380 + k) * 18, hash(i, 390 + k) * 6, layer, (hash(i, 400 + k) - 0.5) * 0.9);
      }
    }
  }
  // torri di balle compattate: pile di cubi leggermente sfalsati, alte come grattacieli
  for (let i = 0; i < 34; i++) {
    const a = (i / 34) * Math.PI * 2 + hash(i, 500) * 0.15;
    const R = 1200 + hash(i, 501) * 420;
    const w = 26 + hash(i, 502) * 34;
    const floors = 6 + Math.floor(hash(i, 503) * 14);
    let y = 0;
    const layer = 0.45 + ((R - 1200) / 420) * 0.4;
    for (let f = 0; f < floors; f++) {
      const hh = w * (0.55 + hash(i * 31 + f, 504) * 0.35);
      const shrink = 1 - (f / floors) * 0.35;
      box(Math.cos(a) * R + (hash(i * 31 + f, 505) - 0.5) * 6, y + hh / 2, Math.sin(a) * R + (hash(i * 31 + f, 506) - 0.5) * 6, w * shrink, hh, w * shrink * (0.8 + hash(i, 507) * 0.3), a + (hash(i * 31 + f, 508) - 0.5) * 0.25, layer);
      y += hh * 0.98;
    }
  }
  // gru e tralicci: aste sottili, si leggono solo come linee nella foschia
  for (let i = 0; i < 9; i++) {
    const a = hash(i, 600) * Math.PI * 2;
    const R = 1050 + hash(i, 601) * 300;
    const hgt = 140 + hash(i, 602) * 120;
    const x = Math.cos(a) * R, z = Math.sin(a) * R, ry = hash(i, 603) * 6;
    box(x, hgt / 2, z, 5, hgt, 5, ry, 0.5);
    const jib = 90 + hash(i, 604) * 60;
    box(x + Math.cos(ry) * jib * 0.3, hgt, z - Math.sin(ry) * jib * 0.3, jib, 4, 4, ry, 0.5);
    box(x, hgt + 14, z, 3, 28, 3, ry, 0.5);
  }

  const geo = mergeGeometries(parts, false)!;
  for (const g of parts) g.dispose();
  geo.computeBoundingSphere();
  const uniforms = {
    uFog: { value: fog.color },
    uDust: { value: 0 },
    uSun: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    fog: false,
    vertexShader: `
      attribute float layer; varying float vL; varying float vH; varying vec3 vN;
      void main(){ vL = layer; vH = position.y; vN = normalize(normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform vec3 uFog, uSun; uniform float uDust; varying float vL; varying float vH; varying vec3 vN;
      void main(){
        vec3 base = uFog * vec3(.42, .36, .32);
        base *= .82 + .3 * max(0., dot(vN, normalize(uSun)));
        // più lontano e più in basso = più foschia; con la polvere tutto si appiattisce verso l'aria
        float k = vL * .75 + (1. - smoothstep(0., 140., vH)) * .14;
        k = clamp(mix(k, k * .55 + .42, uDust), 0., .97);
        gl_FragColor = vec4(mix(base, uFog, k), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.5;
  return {
    mesh,
    update(dust: number, sun: THREE.Vector3) {
      uniforms.uDust.value = dust;
      uniforms.uSun.value.copy(sun);
    },
  };
}
