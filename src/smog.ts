import * as THREE from 'three';
import { CELL, cellOf, hash, type Field } from './field';
import { groundY } from './terrain';

export function createSmog(field: Field, fog: THREE.Fog, low: boolean) {
  const size = low ? 7 : 9;
  const spacing = 12;
  const geometry = new THREE.PlaneGeometry(1, 1);
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(size * size), 1);
  geometry.setAttribute('density', alpha);
  const uniforms = { time: { value: 0 }, color: { value: new THREE.Color() } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float density;
      varying vec2 vPatch;
      varying float opacity;
      varying float phase;
      void main() {
        vec4 center = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
        phase = instanceMatrix[3].x * .17 + instanceMatrix[3].z * .19;
        vPatch = uv * 2. - 1.;
        opacity = density * smoothstep(2., 12., -center.z) * (1. - smoothstep(35., 70., -center.z));
        center.xy += position.xy * vec2(23., 5.);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 color;
      varying vec2 vPatch;
      varying float opacity;
      varying float phase;
      void main() {
        float waves = sin(vPatch.x * 8. + vPatch.y * 3. + phase + time * .36) * .17
                    + sin(vPatch.x * 15. - vPatch.y * 8. - time * .59) * .09 + .65;
        float mist = pow(max(0., 1. - dot(vPatch, vPatch)), 2.) * waves;
        gl_FragColor = vec4(color, opacity * mist);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, size * size);
  mesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  // polvere: le lame di smog sono ocra scuro; l'aria (cielo e nebbia, in daynight) va verso l'ambra
  const day = new THREE.Color(0x8a6a48), dark = new THREE.Color(0x3a2e27);
  const airDay = new THREE.Color(0xc39066), airNight = new THREE.Color(0x6a5446);
  let sampleAt = -Infinity;
  const haze = { amount: 0, color: new THREE.Color(), local: 0 };
  let target = 0;

  function pollution(x: number, z: number) {
    let count = 0, remaining = 0;
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        const c = cellOf(x + i * CELL, z + j * CELL);
        if (c < 0 || !field.cellN0[c]) continue;
        count += field.cellN0[c];
        remaining += field.cellN[c];
      }
    }
    const ratio = count ? remaining / count : 0;
    return ratio * THREE.MathUtils.smoothstep(count, 7, 42);
  }

  // Lo smog aggiorna la visibilità e passa al ciclo giorno/notte il colore dell’aria.
  /** `base` = polvere di fondo della zona (0..1): l'orizzonte resta velato finché la zona non è pulita. */
  function update(x: number, z: number, dt: number, now: number, night: number, base = 0, force = false) {
    uniforms.time.value = now;
    uniforms.color.value.copy(day).lerp(dark, night);
    haze.color.copy(airDay).lerp(airNight, night);
    if (force || now - sampleAt >= 0.3) {
      sampleAt = now;
      target = pollution(x, z);
      const ix = Math.round(x / spacing), iz = Math.round(z / spacing);
      for (let i = 0; i < mesh.count; i++) {
        const u = ix + i % size - (size - 1) / 2, v = iz + Math.floor(i / size) - (size - 1) / 2;
        const seed = u * 4096 + v;
        const px = (u + (hash(seed, 85) - 0.5) * 0.62) * spacing;
        const pz = (v + (hash(seed, 86) - 0.5) * 0.62) * spacing;
        const y = groundY(px, pz);
        alpha.setX(i, y <= -0.8 ? 0 : pollution(px, pz) * (0.32 + 0.37 * hash(seed, 87)));
        mesh.setMatrixAt(i, matrix.makeTranslation(px, y + 2.2, pz));
      }
      alpha.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
    haze.local = force ? target : THREE.MathUtils.damp(haze.local, target, 2.2, dt);
    const want = Math.max(haze.local, base);
    haze.amount = force ? want : THREE.MathUtils.damp(haze.amount, want, 1.4, dt);
    // aria piena di polvere: si vede poco lontano, il mondo pulito torna limpido
    fog.near = THREE.MathUtils.lerp(120, 12, haze.amount);
    fog.far = THREE.MathUtils.lerp(low ? 650 : 950, 135, Math.pow(haze.amount, 0.8));
    return haze;
  }

  return { mesh, update };
}
