import { TRASH } from './data';
import { SLOTS, hash, type Field, type Item } from './field';
import { trashGeometry } from './models/trash';

export const TRASH_SCALE = [2.8, 2.1, 1.7, 1.35, 1.1, 1, 1];
export const PILE_SCALE = 1.33;

type Body = { id: number; height: number; y: number; speed: number; tilt: number; rotation: number };

export function createPilePhysics(field: Field) {
  const columns = new Map<number, Body[]>();
  const bodies = new Map<number, Body>();
  const active = new Set<number>();
  const it = {} as Item;
  const heights: number[] = [];
  function heightOf(id: number) {
    const { kind } = field.item(id, it);
    const trash = TRASH[kind];
    if (heights[kind] === undefined) {
      const geometry = trashGeometry(trash.id);
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox!;
      heights[kind] = (bounds.max.y - bounds.min.y) * TRASH_SCALE[trash.tier] * PILE_SCALE * 0.87;
    }
    return heights[kind] * (0.88 + hash(id, 40) * 0.24);
  }

  function column(cell: number) {
    const existing = columns.get(cell);
    if (existing) return existing;
    const ids = field.piles.get(cell);
    if (!ids) return;
    let floor = 0;
    const stack: Body[] = [];
    for (const id of ids) {
      if (field.isRemoved(id)) continue;
      const height = heightOf(id);
      const body = { id, height, y: floor, speed: 0, tilt: 0, rotation: 0 };
      stack.push(body);
      bodies.set(id, body);
      floor += height;
    }
    columns.set(cell, stack);
    return stack;
  }

  function wake(id: number) {
    const cell = Math.floor(id / SLOTS);
    if (bodies.has(id)) active.add(cell);
  }

  function update(dt: number, moved: (id: number) => void) {
    if (dt <= 0) return;
    const step = Math.min(dt, 0.05);
    for (const cell of active) {
      const stack = columns.get(cell)!;
      let floor = 0;
      let moving = false;
      for (const body of stack) {
        if (field.isRemoved(body.id)) {
          bodies.delete(body.id);
          continue;
        }
        const { y, tilt } = body;
        if (y < floor) {
          body.y = floor;
          body.speed = 0;
        } else if (y > floor + 0.001 || body.speed !== 0) {
          body.speed -= 18 * step;
          body.y += body.speed * step;
          body.rotation += Math.abs(body.speed) * step * 0.55;
          if (body.y <= floor) {
            body.y = floor;
            body.speed = body.speed < -2 ? -body.speed * 0.2 : 0;
          }
          body.tilt = Math.sin(body.rotation) * (0.3 + hash(body.id, 95) * 0.38);
        } else {
          body.tilt *= Math.exp(-7 * step);
          if (Math.abs(body.tilt) < 0.005) body.tilt = 0;
        }
        floor = body.y + body.height;
        moving ||= body.speed !== 0;
        if (body.y !== y || body.tilt !== tilt) {
          moved(body.id);
          moving = true;
        }
      }
      if (!moving) active.delete(cell);
    }
  }

  function pose(item: Item) {
    column(item.cell);
    return bodies.get(item.id);
  }

  function reset() {
    columns.clear();
    bodies.clear();
    active.clear();
  }

  return { pose, wake, update, reset };
}
