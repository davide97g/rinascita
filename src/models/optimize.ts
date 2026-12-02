// Fonde le parti ferme di un modello in poche mesh: un robot da 200 pezzi diventa una decina di draw call.
// Quali parti si muovono lo scopre facendo girare l'animazione: chi cambia posizione, rotazione, scala,
// visibilità o materiale resta com'è; il resto si fonde per materiale (il colore va nei vertici) sotto il
// primo antenato che si muove. I punti d'aggancio (bocchettone, mano, sedile) non si toccano.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const matState = (m: THREE.Material) => {
  const s = m as THREE.MeshStandardMaterial;
  return [s.color?.getHex(), s.emissive?.getHex(), s.emissiveIntensity, s.opacity, s.visible, s.map?.uuid, (s.map as any)?.offset?.x, (s.map as any)?.offset?.y].join();
};
const objState = (o: THREE.Object3D) => [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray(), o.visible ? 1 : 0].map((x) => (+x).toFixed(5)).join();

const sharedMats = new Map<string, THREE.Material>();
function sharedFor(m: THREE.Material): THREE.Material | null {
  if (!(m instanceof THREE.MeshStandardMaterial) && !(m instanceof THREE.MeshBasicMaterial)) return null;
  if ((m as any).onBeforeCompile && (m as any).onBeforeCompile.toString().length > 30) return null; // shader su misura
  const s = m as THREE.MeshStandardMaterial;
  const key = [m.type, s.roughness, s.metalness, s.emissive?.getHex(), s.emissiveIntensity, m.transparent, m.opacity, s.map?.uuid, s.flatShading, m.side, m.blending, m.depthWrite, m.alphaTest, s.vertexColors].join();
  let out = sharedMats.get(key);
  if (!out) {
    out = m.clone();
    (out as THREE.MeshStandardMaterial).color.set(0xffffff);
    (out as THREE.MeshStandardMaterial).vertexColors = true;
    sharedMats.set(key, out);
  }
  return out;
}

/**
 * @param root il modello
 * @param exercise fa girare l'animazione in più stati (fermo, in moto, aspira…)
 * @param keep oggetti da non fondere mai (agganci usati dal gioco)
 */
export function optimizeModel(root: THREE.Object3D, exercise: () => void, keep: (THREE.Object3D | undefined)[] = []) {
  root.updateMatrixWorld(true);
  const before = new Map<THREE.Object3D, string>();
  const mats = new Map<THREE.Material, string>();
  root.traverse((o) => {
    before.set(o, objState(o));
    const m = (o as THREE.Mesh).material;
    if (m) for (const x of Array.isArray(m) ? m : [m]) mats.set(x, matState(x));
  });
  const moved = new Set<THREE.Object3D>();
  const changedMat = new Set<THREE.Material>();
  // più giri: alcune animazioni si muovono solo dopo un po' (molle, smorzamenti)
  for (let i = 0; i < 3; i++) {
    exercise();
    root.traverse((o) => {
      if (before.get(o) !== objState(o)) moved.add(o);
      const m = (o as THREE.Mesh).material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) if (mats.get(x) !== matState(x)) changedMat.add(x);
    });
  }
  for (const k of keep) if (k) moved.add(k);
  moved.add(root);
  root.updateMatrixWorld(true);

  const anchorOf = (o: THREE.Object3D) => {
    let a = o.parent!;
    while (!moved.has(a)) a = a.parent!;
    return a;
  };
  type Bucket = { anchor: THREE.Object3D; mat: THREE.Material; cast: boolean; recv: boolean; meshes: THREE.Mesh[] };
  const buckets = new Map<string, Bucket>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as any).isInstancedMesh || (m as any).isSkinnedMesh || moved.has(m) || m.children.length) return;
    if (Array.isArray(m.material) || changedMat.has(m.material) || !m.visible || m.renderOrder) return;
    if (m.geometry.morphAttributes && Object.keys(m.geometry.morphAttributes).length) return;
    const sm = sharedFor(m.material);
    if (!sm) return;
    // un genitore nascosto (non animato) nasconderebbe anche la parte fusa: lascia stare
    for (let p = m.parent; p && p !== root; p = p.parent) if (!p.visible) return;
    const anchor = anchorOf(m);
    const key = anchor.uuid + '|' + sm.uuid + '|' + m.castShadow + m.receiveShadow;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { anchor, mat: sm, cast: m.castShadow, recv: m.receiveShadow, meshes: [] }));
    b.meshes.push(m);
  });

  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4(), col = new THREE.Color();
  let before_ = 0, after = 0;
  for (const b of buckets.values()) {
    if (b.meshes.length < 2) continue;
    inv.copy(b.anchor.matrixWorld).invert();
    const useUv = !!(b.mat as THREE.MeshStandardMaterial).map;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of b.meshes) {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      rel.multiplyMatrices(inv, m.matrixWorld);
      g.applyMatrix4(rel);
      if (rel.determinant() < 0) {
        // specchiata: rigira i triangoli
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i += 3) for (const k of Object.keys(g.attributes)) {
          const a = g.attributes[k] as THREE.BufferAttribute;
          for (let c = 0; c < a.itemSize; c++) {
            const t = a.getComponent(i + 1, c);
            a.setComponent(i + 1, c, a.getComponent(i + 2, c));
            a.setComponent(i + 2, c, t);
          }
        }
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.position.count;
      const src = (m.material as THREE.MeshStandardMaterial).color || col.set(0xffffff);
      const old = (m.material as THREE.MeshStandardMaterial).vertexColors ? (g.attributes.color as THREE.BufferAttribute | undefined) : undefined;
      const cols = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        cols[i * 3] = src.r * (old ? old.getX(i) : 1);
        cols[i * 3 + 1] = src.g * (old ? old.getY(i) : 1);
        cols[i * 3 + 2] = src.b * (old ? old.getZ(i) : 1);
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      if (!useUv) g.deleteAttribute('uv');
      else if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(k)) g.deleteAttribute(k);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.recv;
    b.anchor.add(mesh);
    for (const m of b.meshes) m.removeFromParent();
    before_ += b.meshes.length;
    after++;
  }
  return { before: before_, after };
}
