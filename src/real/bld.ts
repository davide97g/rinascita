// Edifici di un luogo vero, senza three (li usano worlds.ts per le celle e buildings.ts per il 3D).
import type { PlaceData } from './place';

export type Bld = { h: number; rings: number[][]; cx: number; cz: number }; // anelli in metri [x0,z0,x1,z1…]

/** Edifici decodificati dal pacchetto (anelli in metri). */
export function parseBuildings(p: PlaceData): Bld[] {
  const out: Bld[] = [];
  for (const b of p.bld) {
    const rings: number[][] = [];
    let o = 2;
    for (let r = 0; r < b[1]; r++) {
      const n = b[o++];
      const ring = new Array<number>(n * 2);
      for (let i = 0; i < n * 2; i++) ring[i] = b[o + i] / 10;
      o += n * 2;
      rings.push(ring);
    }
    if (!rings.length) continue;
    const r0 = rings[0];
    let cx = 0, cz = 0;
    for (let i = 0; i < r0.length; i += 2) (cx += r0[i]), (cz += r0[i + 1]);
    out.push({ h: b[0] / 10, rings, cx: cx / (r0.length / 2), cz: cz / (r0.length / 2) });
  }
  return out;
}

/** Punto dentro l'edificio (pari/dispari su tutti gli anelli: i cortili restano fuori). */
export function insideBld(b: Bld, x: number, z: number) {
  let inside = false;
  for (const r of b.rings) {
    const n = r.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = r[i * 2], zi = r[i * 2 + 1], xj = r[j * 2], zj = r[j * 2 + 1];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
  }
  return inside;
}

