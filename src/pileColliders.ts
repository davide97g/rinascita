import { Box, ConvexPolyhedron, Vec3 } from 'cannon-es';
import { Vector3, type BufferGeometry } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';

const round = new Set([
  'lattina', 'lattina2', 'bottiglia', 'bottiglia2', 'patatine', 'bicchiere',
  'prongles', 'nutolla', 'sacco', 'scarpa', 'gomma', 'vernice',
]);

// Estremi del modello lungo gli assi e le diagonali di un cubo (14 direzioni: involucro di ≤14 vertici; con anche i
// bordi erano 26 e la proiezione SAT di cannon si prendeva più di metà del frame).
const directions: Vector3[] = [];
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
  const n = Math.abs(x) + Math.abs(y) + Math.abs(z);
  if (n === 1 || n === 3) directions.push(new Vector3(x, y, z));
}

type Hull = { vertices: Vector3[]; faces: number[][] };
const hulls = new Map<string, Hull>();

function hullOf(id: string, geometry: BufferGeometry) {
  const cached = hulls.get(id);
  if (cached) return cached;
  const position = geometry.getAttribute('position');
  const point = new Vector3();
  const extremes = new Map<number, Vector3>();
  for (const direction of directions) {
    let best = -Infinity, index = 0;
    for (let i = 0; i < position.count; i++) {
      const value = point.fromBufferAttribute(position, i).dot(direction);
      if (value > best) {
        best = value;
        index = i;
      }
    }
    extremes.set(index, new Vector3().fromBufferAttribute(position, index));
  }
  const vertices = [...extremes.values()];
  const hull = new ConvexHull().setFromPoints(vertices);
  const indices = new Map(vertices.map((p, i) => [p, i]));
  const faces = hull.faces.map(({ edge }) => [edge.head(), edge.next.head(), edge.next.next.head()].map((v) => indices.get(v.point)!));
  const result = { vertices, faces };
  hulls.set(id, result);
  return result;
}

export function pileCollider(id: string, geometry: BufferGeometry, half: Vec3, center: Vec3, scale: number) {
  if (!round.has(id)) return new Box(half);
  const { vertices, faces } = hullOf(id, geometry);
  return new ConvexPolyhedron({
    vertices: vertices.map((p) => new Vec3(p.x * scale - center.x, p.y * scale - center.y, p.z * scale - center.z)),
    faces,
  });
}
