import * as THREE from 'three';
import { CELL, cellOf, hash, type Field } from './field';
import { groundY } from './terrain';

export function createSmog(field: Field, fog: THREE.Fog, sky: { top: THREE.Color; horizon: THREE.Color }, low: boolean) {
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
      varying vec2 patch;
      varying float opacity;
      varying float phase;
      void main() {
        vec4 center = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
        phase = instanceMatrix[3].x * .17 + instanceMatrix[3].z * .19;
        patch = uv * 2. - 1.;
        opacity = density * smoothstep(2., 12., -center.z) * (1. - smoothstep(35., 70., -center.z));
        center.xy += position.xy * vec2(23., 5.);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      uniform float time;
      uniform vec3 color;
      varying vec2 patch;
      varying float opacity;
      varying float phase;
      void main() {
        float waves = sin(patch.x * 8. + patch.y * 3. + phase + time * .36) * .17
                    + sin(patch.x * 15. - patch.y * 8. - time * .59) * .09 + .65;
        float mist = pow(max(0., 1. - dot(patch, patch)), 2.) * waves;
        gl_FragColor = vec4(color, opacity * mist);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, size * size);
  mesh.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  const day = new THREE.Color(0x69705a), dark = new THREE.Color(0x34392d);
  let sampleAt = -Infinity;
  let amount = 0;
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

  // Il ciclo giorno/notte imposta prima luce e colori del cielo, poi lo smog li attenua.
  function update(x: number, z: number, dt: number, now: number, night: number, force = false) {
    uniforms.time.value = now;
    const tint = uniforms.color.value.copy(day).lerp(dark, night);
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
    amount = force ? target : THREE.MathUtils.damp(amount, target, 2.2, dt);
    fog.near = THREE.MathUtils.lerp(120, 23, amount);
    fog.far = THREE.MathUtils.lerp(low ? 650 : 950, 116, amount);
    fog.color.lerp(tint, amount * 0.8);
    sky.horizon.lerp(tint, amount * 0.86);
    sky.top.lerp(tint, amount * 0.65);
    return amount;
  }

  return { mesh, update };
}
