// Terreno: griglia da 4 m su tutto il mondo, colorata da una texture "sporco" (una cella = un texel):
// sporco = terra grigio-bruna punteggiata di coriandoli di plastica, pulito = prato vivo. Più mare e spiaggia.
import * as THREE from 'three';
import { BIG_BASE, CELL, HALF, N, WORLD, heightAt, type Field } from './field';
import { activeTheme, soilAt, surfaceAt } from './worlds';

const NODES = N + 1;
const H = new Float32Array(NODES * NODES);
/** Altezze dei nodi del mondo attivo (worlds.applyWorld prima): le calcola createTerrain. */
function buildHeights() {
  for (let j = 0; j < NODES; j++) for (let i = 0; i < NODES; i++) H[j * NODES + i] = heightAt(i * CELL - HALF, j * CELL - HALF);
}

/** Altezza del terreno come la disegna la griglia (bilineare): i rifiuti ci si appoggiano esatti. */
export function groundY(x: number, z: number): number {
  const fx = Math.min(N - 1e-4, Math.max(0, (x + HALF) / CELL)), fz = Math.min(N - 1e-4, Math.max(0, (z + HALF) / CELL));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const a = H[j * NODES + i], b = H[j * NODES + i + 1], c = H[(j + 1) * NODES + i], d = H[(j + 1) * NODES + i + 1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Normale approssimata (per inclinare i rifiuti sul pendio). */
export function groundNormal(x: number, z: number, out = new THREE.Vector3()) {
  const e = 1.5;
  return out.set(groundY(x - e, z) - groundY(x + e, z), 2 * e, groundY(x, z - e) - groundY(x, z + e)).normalize();
}

export function createTerrain(field: Field) {
  buildHeights();
  const TH = activeTheme();
  // ---------- texture dello sporco ----------
  const dirt = new Uint8Array(N * N);
  const tex = new THREE.DataTexture(dirt, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const cellValue = (c: number) => {
    if (field.cellZone[c] < 0) return 0;
    const n0 = field.cellN0[c];
    if (!n0) return field.cellCount[c] === 0 && hasBigNear(c) ? 200 : 0;
    return Math.round(40 + 215 * (field.cellN[c] / n0));
  };
  // celle svuotate da un colosso: restano sporche finché il colosso c'è (l'impronta)
  const bigCover = new Int32Array(N * N).fill(-1);
  {
    for (let l = 0; l < field.big.length; l++) {
      if (field.big[l] < 0) continue;
      const x = field.bigPos[l * 2], z = field.bigPos[l * 2 + 1], r = 3;
      for (let i = Math.floor((x - r + HALF) / CELL); i <= Math.floor((x + r + HALF) / CELL); i++)
        for (let j = Math.floor((z - r + HALF) / CELL); j <= Math.floor((z + r + HALF) / CELL); j++) if (i >= 0 && j >= 0 && i < N && j < N) bigCover[j * N + i] = l;
    }
  }
  function hasBigNear(c: number) {
    const l = bigCover[c];
    return l >= 0 && !field.isRemoved(BIG_BASE + l);
  }
  function refreshAll() {
    for (let c = 0; c < N * N; c++) dirt[c] = cellValue(c);
    tex.needsUpdate = true;
  }
  function refreshCells(cells: Iterable<number>) {
    let any = false;
    for (const c of cells) {
      const v = cellValue(c);
      if (dirt[c] !== v) {
        dirt[c] = v;
        any = true;
      }
    }
    if (any) tex.needsUpdate = true;
  }
  /** Il colosso l è stato tolto: libera la sua impronta. */
  function bigGone(l: number) {
    const cells: number[] = [];
    for (let c = 0; c < N * N; c++) if (bigCover[c] === l) cells.push(c);
    refreshCells(cells);
  }

  // ---------- mesh ----------
  const geo = new THREE.PlaneGeometry(WORLD, WORLD, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  // carattere delle zone (worlds.ts): aS = acqua, lastricato, campi, sabbia; aT = colore dello sporco + lush
  const aS = new Float32Array(pos.count * 4), aT = new Float32Array(pos.count * 4), sf: number[] = [], so: number[] = [];
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k);
    const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL);
    pos.setY(k, H[j * NODES + i]);
    surfaceAt(x, z, H[j * NODES + i], sf);
    soilAt(x, z, so);
    aS.set([sf[0], sf[1], sf[2], sf[3]], k * 4);
    aT.set([so[0], so[1], so[2], sf[4]], k * 4);
  }
  geo.setAttribute('aS', new THREE.BufferAttribute(aS, 4));
  geo.setAttribute('aT', new THREE.BufferAttribute(aT, 4));
  geo.computeVertexNormals();
  const v3 = (c: number[]) => new THREE.Vector3(c[0], c[1], c[2]);
  const uniforms = {
    uDirt: { value: tex }, uTime: { value: 0 },
    uG1: { value: v3(TH.grass[0]) }, uG2: { value: v3(TH.grass[1]) }, uG3: { value: v3(TH.grass[2]) },
    uPave: { value: v3(TH.pave) }, uSand: { value: v3(TH.sand) }, uRowA: { value: v3(TH.rows[0]) }, uRowB: { value: v3(TH.rows[1]) },
    uW1: { value: v3(TH.water[0]) }, uW2: { value: v3(TH.water[1]) }, uIce: { value: TH.ice ? 1 : 0 }, uSnow: { value: TH.snow ? 1 : 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;\nattribute vec4 aS, aT;\nvarying vec4 vS, vT;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvS = aS; vT = aT;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vW;
varying vec4 vS, vT;
uniform sampler2D uDirt;
uniform float uTime;
uniform vec3 uG1, uG2, uG3, uPave, uSand, uRowA, uRowB, uW1, uW2;
uniform float uIce, uSnow;
float gWet = 0.;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fb(vec2 p){ return vn(p)*.5 + vn(p*2.1)*.27 + vn(p*4.3)*.15 + vn(p*8.7)*.08; }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec2 uv = (vW.xz + ${HALF.toFixed(1)}) / ${WORLD.toFixed(1)};
  float d = texture2D(uDirt, uv).r;
  float n = fb(vW.xz * 0.08), n2 = fb(vW.xz * 0.6 + 7.), n3 = vn(vW.xz * 2.3);
  // prato: due verdi, chiazze più gialle, fiorellini puntiformi
  // (colori del tema: worlds.ts)
  vec3 grass = mix(uG1, uG2, smoothstep(.3, .7, n));
  grass = mix(grass, uG3, smoothstep(.62, .8, n2) * .55);
  grass *= .88 + .2 * n3;
  // valle più verde, pianura più gialla
  grass *= mix(vec3(1.), vT.w > 0. ? vec3(.78, 1.08, .72) : vec3(1.18, 1.04, .62), abs(vT.w) * (1. - uSnow));
  // campi a strisce (maglia 48 m): arati, coltivati o prato, con siepe sul bordo
  if (vS.z > .01) {
    vec2 pc = floor(vW.xz / 48.), pf = fract(vW.xz / 48.);
    float ph = h21(pc + .5), dir = step(.5, h21(pc + 3.1));
    float u = mix(vW.x, vW.z, dir), st = sin(u * 2.6) * .5 + .5;
    vec3 rc = ph < .42 ? mix(uRowA, uRowA * .62, st) : ph < .74 ? mix(uRowB, uRowB * vec3(.7, .85, .5), st) : grass;
    float edge = smoothstep(.015, .035, min(min(pf.x, 1. - pf.x), min(pf.y, 1. - pf.y)));
    grass = mix(grass, rc * (.9 + .15 * n3), vS.z * edge);
  }
  // asfalto / lastricato: crepe e toppe
  vec3 pave = uPave * (.86 + .22 * n3) * (1. - .35 * step(.985, vn(vW.xz * 1.3)));
  float pv = smoothstep(.3, .6, vS.y); // bordi netti
  grass = mix(grass, pave, pv);
  grass = mix(grass, uSand * (.92 + .12 * n3), vS.w);
  // sporco: terra della zona (grigio-bruna in discarica), macchie d'olio, coriandoli di plastica colorata
  vec3 s1 = vT.rgb, s2 = vT.rgb * vec3(.66, .7, .78), oil = vec3(0.10, 0.10, 0.12);
  vec3 soil = mix(s1, s2, smoothstep(.35, .75, n));
  soil = mix(soil, pave * .9, pv * .55);
  if (vS.z > .01) { vec2 pc = floor(vW.xz / 48.); float u = mix(vW.x, vW.z, step(.5, h21(pc + 3.1))); soil *= 1. - vS.z * .12 * (sin(u * 2.6) * .5 + .5); } // i solchi si intuiscono sotto lo sporco
  soil = mix(soil, uSand * .7, vS.w * .45);
  soil = mix(soil, oil, smoothstep(.72, .82, n2) * .6);
  vec2 cg = floor(vW.xz * 7.);
  float sp = h21(cg);
  vec3 conf = sp < .25 ? vec3(.85,.18,.15) : sp < .5 ? vec3(.2,.45,.85) : sp < .75 ? vec3(.92,.9,.85) : vec3(.95,.75,.2);
  float speck = step(.8, h21(cg + 3.7)) * step(length(fract(vW.xz * 7.) - .5), .2);
  soil = mix(soil, conf, speck * .7 * smoothstep(.3, .8, d));
  soil *= .85 + .25 * n3;
  // confine sporco/pulito frastagliato dal rumore, con un bordo di terra smossa
  float t = smoothstep(.12, .3, d + (n2 - .5) * .22);
  vec3 col = mix(grass, soil, t);
  col = mix(col, vec3(.42, .33, .22), (1. - abs(t * 2. - 1.)) * .35);
  // spiaggia sotto i 0,8 m vicino al mare
  float beach = smoothstep(.8, -.4, vW.y) * smoothstep(560., 700., length(vW.xz));
  col = mix(col, uSand * (.92 + .12 * n3), beach);
  // battigia: sabbia bagnata e schiuma che sale e scende
  float sw = -1.18 + .22 * (sin(uTime * .7 + length(vW.xz) * .02) * .5 + .5);
  float wetS = smoothstep(sw + .35, sw, vW.y) * beach;
  col *= 1. - wetS * .35;
  col = mix(col, vec3(.95), smoothstep(.07, .0, abs(vW.y - sw - .02)) * beach * (.6 + .4 * vn(vW.xz * .8 + uTime * .3)));
  // fiume, canale, lago, oasi: increspature che scorrono (o ghiaccio con crepe)
  float wm = smoothstep(.44, .56, vS.x); // aS.x è lineare nella distanza dalla riva
  if (wm > .0) {
    float rip = vn(vW.xz * .35 + vec2(uTime * .4, uTime * .25)) * .6 + vn(vW.xz * 1.1 - uTime * .5) * .4;
    vec3 wc = mix(uW1, uW2, rip) + smoothstep(.78, .95, rip) * .25;
    float cr = step(.94, vn(vW.xz * .9)) + step(.975, vn(vW.xz * 2.7 + 3.)) ;
    vec3 ic = mix(uW1, uW2, n) * (1. - cr * .18) + smoothstep(.7, .9, n2) * .1;
    wc = mix(wc, ic, uIce);
    col = mix(col, wc, wm * (1. - t * .45));
    gWet = wm * (1. - t * .6);
  }
  diffuseColor.rgb = col;
}`,
      );
  };
  // l'acqua (e il ghiaccio) luccicano
  const prevCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prevCompile(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, gWet);');
  };
  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;

  // ---------- mare ----------
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x2f8fb8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 });
  // profondità dell'acqua (texture): onde che arrivano a riva e schiuma sulla battigia
  const depth = new Uint8Array(NODES * NODES);
  for (let k = 0; k < depth.length; k++) depth[k] = Math.round(Math.min(1, Math.max(0, (-1.2 - H[k]) / 6)) * 255);
  const depthTex = new THREE.DataTexture(depth, NODES, NODES, THREE.RedFormat, THREE.UnsignedByteType);
  depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter;
  depthTex.needsUpdate = true;
  const su = { uTime: uniforms.uTime, uDepth: { value: depthTex }, uSea1: { value: v3(TH.sea[0]) }, uSea2: { value: v3(TH.sea[1]) } };
  seaMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, su);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;\nuniform float uTime;\nuniform sampler2D uDepth;\nuniform vec3 uSea1, uSea2;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 duv = (vW.xz + ${(HALF + CELL / 2).toFixed(1)}) / ${(WORLD + CELL).toFixed(1)};
float dep = (duv.x < 0. || duv.y < 0. || duv.x > 1. || duv.y > 1.) ? 1. : texture2D(uDepth, duv).r;
float w = sin(vW.x*.05 + uTime*.6) * sin(vW.z*.04 - uTime*.5) * .5 + .5;
vec3 sc = mix(uSea2 * 1.15, uSea1, smoothstep(.0, .5, dep));
sc = mix(sc, sc * 1.25, w * .5);
// onde: creste che corrono verso riva nell'acqua bassa, schiuma sulla battigia
float crest = smoothstep(.86, 1., sin(dep * 70. + uTime * 1.6 + sin(vW.x * .05 + vW.z * .04) * 2.) * .5 + .5) * smoothstep(.3, .03, dep);
float shore = smoothstep(.045, .0, dep) * (.55 + .45 * sin(uTime * .9 + vW.x * .07 + vW.z * .05));
diffuseColor.rgb = sc + (crest * .45 + shore * .7) * vec3(1.);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{ vec2 g = vec2(cos(vW.x * .31 + uTime * 1.3) + cos((vW.x + vW.z) * .17 - uTime * .9) * .7, cos(vW.z * .27 - uTime * 1.1) + cos((vW.x - vW.z) * .23 + uTime * .7) * .7) * .07;
  normal = normalize(normal + (viewMatrix * vec4(g.x, 0., g.y, 0.)).xyz); }`,
      );
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), seaMat);
  sea.position.y = -1.2;
  sea.receiveShadow = true;

  const group = new THREE.Group();
  group.add(terrain, sea);
  return { group, terrain, refreshAll, refreshCells, bigGone, uniforms, tex };
}
