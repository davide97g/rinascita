// Modelli Quaternius (CC0, art/models/*.glb fatti da tools/prep.ts): caricati dopo l'avvio, in background. Ogni modello
// diventa una lista di parti (geometria con le trasformazioni cotte + materiale), più la versione da lontano se c'è.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type QPart = { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; foliage: boolean };
export type QModel = { name: string; parts: QPart[]; lod: QPart[] | null; height: number; radius: number };
export type QLib = Map<string, QModel>;

function collect(r: THREE.Object3D): QPart[] {
  r.updateMatrixWorld(true);
  const inv = r.matrixWorld.clone().invert();
  const out: QPart[] = [];
  r.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const g = mesh.geometry.clone();
    // meshopt quantizza: le parti tornano in float per poterle scalare e unire senza sorprese
    for (const k of Object.keys(g.attributes)) {
      const a = g.attributes[k] as THREE.BufferAttribute;
      if (a.array instanceof Float32Array && !a.normalized) continue;
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
    }
    g.applyMatrix4(inv.clone().multiply(mesh.matrixWorld));
    g.computeBoundingBox();
    out.push({ geo: g, mat, foliage: /leaf|leaves|flower|grass|clover|fern|plant/i.test(mat.name) });
  });
  return out;
}

async function load(loader: GLTFLoader, url: string, lib: QLib) {
  const gltf = await loader.loadAsync(url);
  const roots = new Map<string, THREE.Object3D>();
  for (const c of gltf.scene.children) roots.set(c.name, c);
  for (const [name, root] of roots) {
    if (name.endsWith('__lod')) continue;
    const parts = collect(root);
    const lodRoot = roots.get(name + '__lod');
    const lod = lodRoot ? collect(lodRoot) : null;
    const box = new THREE.Box3();
    for (const p of parts) {
      box.union(p.geo.boundingBox!);
      const m = p.mat;
      if (p.foliage) {
        m.alphaTest = Math.max(m.alphaTest, 0.45);
        m.transparent = false;
        m.side = THREE.DoubleSide;
      }
      m.roughness = Math.max(m.roughness ?? 1, 0.85);
      m.metalness = Math.min(m.metalness ?? 0, 0.2);
    }
    if (lod)
      for (const l of lod)
        if (!l.geo.attributes.uv) {
          // corteccia semplificata: niente UV né normali nel file, un colore solo della texture basta da lontano
          l.geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(l.geo.attributes.position.count * 2).fill(0.5), 2));
          l.geo.computeVertexNormals();
        }
    const size = box.getSize(new THREE.Vector3());
    lib.set(name, { name, parts, lod, height: Math.max(0.05, box.max.y), radius: Math.max(size.x, size.z) / 2 });
  }
}

let pending: Promise<QLib | null> | null = null;
/** I modelli (una volta sola); null se non si caricano: il gioco resta con quelli fatti in codice. */
export function loadQuaternius(): Promise<QLib | null> {
  if (new URLSearchParams(location.search).has('noq')) return Promise.resolve(null);
  if (!pending) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const lib: QLib = new Map();
    pending = Promise.all([load(loader, './art/models/nature.glb', lib), load(loader, './art/models/props.glb', lib)])
      .then(() => lib)
      .catch((e) => {
        console.warn('modelli Quaternius non caricati', e);
        return null;
      });
  }
  return pending;
}

/** Le parti di un modello portate a un'altezza data (geometrie nuove, materiali condivisi). */
export function scaledParts(parts: QPart[], s: number): QPart[] {
  return parts.map((p) => ({ ...p, geo: p.geo.clone().scale(s, s, s) }));
}
