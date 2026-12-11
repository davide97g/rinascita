// Materiali dei rifiuti più ricchi, senza texture nuove: tutto nello shader del materiale unico (trashMaterial).
// - ogni pezzo un po' diverso dal gemello (luminosità dall'hash della posizione), invecchiato, sporco alla base
// - metallo: chiazze di ruggine (rumore nello spazio del mondo), lucido dove è pulito e qualche scintilla al sole
//   (la prende il bloom); elettrodomestici verniciati: meno ruggine
// - vetro: lucido, bordo chiaro controluce
// - plastica e sacchi scuri: riflesso d'olio iridescente ai bordi
// Una variante del materiale per classe (define), quindi niente rami nello shader.
import * as THREE from 'three';
import type { Mat } from './data';

export type LookClass = 'metal' | 'tech' | 'glass' | 'plastic' | 'other';
export const lookOf = (m: Mat): LookClass => (m === 'metal' ? 'metal' : m === 'tech' ? 'tech' : m === 'glass' ? 'glass' : m === 'plastic' || m === 'soft' || m === 'rubber' ? 'plastic' : 'other');

/** Uniform condivise: direzione del sole nello spazio della camera e quanto sole c'è (0 di notte / nella polvere). */
export const lookUniforms = { uSunView: { value: new THREE.Vector3(0, 1, 0) }, uSunK: { value: 1 } };
const _d = new THREE.Vector3();
export function updateLook(sunDir: THREE.Vector3, camera: THREE.Camera, sunK: number) {
  lookUniforms.uSunView.value.copy(_d.copy(sunDir).normalize().transformDirection(camera.matrixWorldInverse));
  lookUniforms.uSunK.value = sunK;
}

const DEFINES: Record<LookClass, Record<string, string>> = {
  metal: { TM_RUST: '', TM_RUST_LO: '0.4', TM_ROUGH: '0.26', TM_GLINT: '' },
  tech: { TM_RUST: '', TM_RUST_LO: '0.56', TM_ROUGH: '0.34', TM_GLINT: '' },
  glass: { TM_ROUGH: '0.08', TM_GLASS: '' },
  plastic: { TM_ROUGH: '0.42', TM_OIL: '' },
  other: {},
};

const NOISE = `
float tmHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float tmNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tmHash(i), tmHash(i + vec3(1,0,0)), f.x), mix(tmHash(i + vec3(0,1,0)), tmHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(tmHash(i + vec3(0,0,1)), tmHash(i + vec3(1,0,1)), f.x), mix(tmHash(i + vec3(0,1,1)), tmHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float tmFbm(vec3 p) { return tmNoise(p) * 0.55 + tmNoise(p * 2.03) * 0.3 + tmNoise(p * 4.1) * 0.15; }
`;

/**
 * Applica il look a un clone di trashMaterial. `extraVertex` è il pezzo di vertex shader che c'era già (la dissolvenza
 * al bordo del raggio), da mettere dopo begin_vertex insieme al nostro.
 */
export function applyLook(m: THREE.MeshStandardMaterial, cls: LookClass, uniforms: Record<string, THREE.IUniform>, extraVertexHead: string, extraVertex: string) {
  m.defines = { ...(m.defines || {}), ...DEFINES[cls] };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, lookUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${extraVertexHead}\nvarying vec3 vTmW;\nvarying vec3 vTmInst;\nvarying float vTmY;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${extraVertex}
#ifdef USE_INSTANCING
  vTmInst = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  vTmW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vTmInst = vec3(0.0);
  vTmW = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
  vTmY = position.y;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uSunView;\nuniform float uSunK;\nvarying vec3 vTmW;\nvarying vec3 vTmInst;\nvarying float vTmY;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  float tmH = tmHash(floor(vTmInst * 3.1) + 0.5);
  diffuseColor.rgb *= 0.72 + 0.5 * tmH;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.04, 0.94, 0.78), 0.3);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.1, 0.075), smoothstep(0.35, 0.0, vTmY) * 0.6);
  diffuseColor.rgb *= 0.82 + 0.36 * tmNoise(vTmW * 3.0 + 7.0); // macchie di sporco
  float tmRust = 0.0;
#ifdef TM_RUST
  float tmN = tmFbm(vTmW * 6.0 + tmH * 17.0);
  tmRust = smoothstep(TM_RUST_LO, TM_RUST_LO + 0.14, tmN);
  vec3 tmRc = mix(vec3(0.32, 0.12, 0.04), vec3(0.66, 0.31, 0.1), tmNoise(vTmW * 18.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, tmRc, tmRust);
#endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
#ifdef TM_ROUGH
  roughnessFactor = mix(TM_ROUGH, 0.95, tmRust);
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  vec3 tmV = normalize(vViewPosition);
  float tmFres = pow(1.0 - abs(dot(normal, tmV)), 3.0);
#ifdef TM_GLINT
  float tmSpec = pow(max(dot(normal, normalize(uSunView + tmV)), 0.0), 48.0);
  float tmSp = step(0.88, tmHash(floor(vTmW * 16.0)));
  totalEmissiveRadiance += vec3(1.0, 0.86, 0.62) * (tmSp * 3.0 + 0.25) * tmSpec * (1.0 - tmRust) * uSunK;
#endif
#ifdef TM_GLASS
  totalEmissiveRadiance += vec3(0.95, 0.88, 0.72) * tmFres * 0.45 * (0.4 + 0.6 * uSunK);
#endif
#ifdef TM_OIL
  float tmLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  vec3 tmFilm = 0.5 + 0.5 * cos(6.2832 * (tmFres * 1.6 + tmFbm(vTmW * 1.3) + vec3(0.0, 0.33, 0.67)));
  float tmF2 = pow(1.0 - abs(dot(normal, tmV)), 2.4);
  totalEmissiveRadiance += tmFilm * tmF2 * smoothstep(0.4, 0.04, tmLum) * 0.3 * (0.4 + 0.6 * uSunK);
#endif`,
      );
  };
  m.customProgramCacheKey = () => 'tmlook-' + cls + '-' + extraVertex;
}
