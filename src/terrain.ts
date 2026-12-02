// Terreno: griglia da 4 m su tutto il mondo, colorata da una texture "sporco" (una cella = un texel):
// sporco = terra grigio-bruna punteggiata di coriandoli di plastica, pulito = prato vivo. Più mare e spiaggia.
import * as THREE from 'three';
import { BIG_BASE, CELL, HALF, N, WORLD, heightAt, type Field } from './field';

const NODES = N + 1;
const H = new Float32Array(NODES * NODES);
for (let j = 0; j < NODES; j++) for (let i = 0; i < NODES; i++) H[j * NODES + i] = heightAt(i * CELL - HALF, j * CELL - HALF);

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
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k);
    const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL);
    pos.setY(k, H[j * NODES + i]);
  }
  geo.computeVertexNormals();
  const uniforms = { uDirt: { value: tex }, uTime: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vW;
uniform sampler2D uDirt;
uniform float uTime;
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
  vec3 g1 = vec3(0.22, 0.52, 0.12), g2 = vec3(0.38, 0.66, 0.16), g3 = vec3(0.62, 0.70, 0.22);
  vec3 grass = mix(g1, g2, smoothstep(.3, .7, n));
  grass = mix(grass, g3, smoothstep(.62, .8, n2) * .55);
  grass *= .88 + .2 * n3;
  // sporco: terra grigio-bruna, macchie d'olio, coriandoli di plastica colorata
  vec3 s1 = vec3(0.36, 0.30, 0.24), s2 = vec3(0.24, 0.21, 0.19), oil = vec3(0.10, 0.10, 0.12);
  vec3 soil = mix(s1, s2, smoothstep(.35, .75, n));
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
  col = mix(col, vec3(.86, .78, .58) * (.92 + .12 * n3), beach);
  diffuseColor.rgb = col;
}`,
      );
  };
  const terrain = new THREE.Mesh(geo, mat);
  terrain.receiveShadow = true;

  // ---------- mare ----------
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x2f8fb8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 });
  const su = { uTime: uniforms.uTime };
  seaMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, su);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;\nuniform float uTime;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float w = sin(vW.x*.05 + uTime*.6) * sin(vW.z*.04 - uTime*.5) * .5 + .5;
float foam = smoothstep(.93, 1., sin(length(vW.xz) * .18 - uTime * 1.3) * .5 + .5) * smoothstep(820., 700., length(vW.xz));
diffuseColor.rgb = mix(vec3(.12,.45,.62), vec3(.25,.7,.8), w) + foam * .5;`,
      );
  };
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), seaMat);
  sea.position.y = -1.2;
  sea.receiveShadow = true;

  const group = new THREE.Group();
  group.add(terrain, sea);
  return { group, terrain, refreshAll, refreshCells, bigGone, uniforms, tex };
}
