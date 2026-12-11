import { Body, GSSolver, Heightfield, Quaternion, Vec3, World, type Shape } from 'cannon-es';
import { TRASH } from './data';
import { CELL, PILE_TRAVEL, cellX, cellZ, hash, type Field, type Item } from './field';
import { trashGeometry } from './models/trash';
import { groundY } from './terrain';
import { pileCollider } from './pileColliders';

export const TRASH_SCALE = [2.8, 2.1, 1.7, 1.35, 1.1, 1, 1];
const STEP = 1 / 60;
const SETTLE_STEPS = 100;
const MAX_ACTIVE = 6; // cumuli che si assestano insieme (col Magnete se ne svegliano decine)
const BUDGET_MS = 4; // tempo massimo di fisica per frame: oltre, i cumuli rimasti aspettano il frame dopo

type Piece = {
  id: number;
  scale: number;
  shape: Shape;
  offset: Vec3;
  position: Vec3;
  quaternion: Quaternion;
  mass: number;
};
type Pile = {
  x: number;
  z: number;
  ground: Heightfield;
  pieces: Piece[];
};
type Simulation = { world: World; pile: Pile; bodies: Map<Piece, Body>; steps: number };

function makeWorld() {
  const solver = new GSSolver();
  solver.iterations = 9;
  solver.tolerance = 0.001;
  const world = new World({ gravity: new Vec3(0, -9.82, 0), solver, allowSleep: true });
  world.defaultContactMaterial.friction = 0.69;
  world.defaultContactMaterial.restitution = 0.035;
  return world;
}

export function createPilePhysics(field: Field) {
  const staging = makeWorld();
  let preparing: Simulation | undefined;
  const piles = new Map<number, Pile>();
  const pieces = new Map<number, Piece>();
  const pending = new Set<number>();
  const active = new Map<number, Simulation>();
  const it = {} as Item;
  const renderOrigin = new Vec3();
  let elapsed = 0, turn = 0;

  function addBody(world: World, piece: Piece) {
    const body = new Body({
      mass: piece.mass, shape: piece.shape, position: piece.position, quaternion: piece.quaternion,
      linearDamping: 0.42, angularDamping: 0.57, sleepSpeedLimit: 0.14, sleepTimeLimit: 0.24,
    });
    world.addBody(body);
    return body;
  }

  function startPile(pile: Pile, world: World) {
    const ground = new Body({ shape: pile.ground, position: new Vec3(pile.x - CELL * 1.5, 0, pile.z + CELL * 1.5) });
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(ground);
    const bodies = new Map<Piece, Body>();
    for (const piece of pile.pieces) {
      if (!field.isRemoved(piece.id)) bodies.set(piece, addBody(world, piece));
    }
    return { world, pile, bodies, steps: 0 };
  }

  function applyPose(piece: Piece, body: Body) {
    piece.position.copy(body.position);
    piece.quaternion.copy(body.quaternion);
    const pos = field.pilePositions.get(piece.id);
    if (pos) {
      pos.x = piece.position.x;
      pos.z = piece.position.z;
    } else {
      field.pilePositions.set(piece.id, { x: piece.position.x, z: piece.position.z });
    }
  }

  function step(sim: Simulation) {
    sim.world.step(STEP);
    sim.steps++;
    for (const [piece, body] of sim.bodies) {
      // Dissipa gli eccessi sui pendii ripidi: evita che il singolo cumulo invada le celle lontane.
      body.velocity.y = Math.min(2.2, body.velocity.y);
      const dx = body.position.x - sim.pile.x, dz = body.position.z - sim.pile.z;
      const d = Math.hypot(dx, dz);
      if (d <= PILE_TRAVEL) continue;
      body.position.x = sim.pile.x + (dx / d) * PILE_TRAVEL;
      body.position.z = sim.pile.z + (dz / d) * PILE_TRAVEL;
      body.aabbNeedsUpdate = true;
      const outward = (body.velocity.x * dx + body.velocity.z * dz) / d;
      if (outward <= 0) continue;
      body.velocity.x -= outward * dx / d;
      body.velocity.z -= outward * dz / d;
    }
  }

  function finish(sim: Simulation) {
    for (const [piece, body] of sim.bodies) {
      pieces.set(piece.id, piece);
      applyPose(piece, body);
    }
    for (const b of [...sim.world.bodies]) sim.world.removeBody(b);
  }

  function discardCollected(sim: Simulation) {
    for (const [piece, body] of sim.bodies) {
      if (field.isRemoved(piece.id)) {
        sim.world.removeBody(body);
        sim.bodies.delete(piece);
      }
    }
  }

  function build(cell: number, ids: number[]) {
    const x = cellX(cell) + CELL + (hash(cell, 96) - 0.5) * 0.65;
    const z = cellZ(cell) + CELL + (hash(cell, 97) - 0.5) * 0.65;
    const originX = x - CELL * 1.5, originZ = z + CELL * 1.5;
    const terrain = Array.from({ length: 7 }, (_, i) =>
      Array.from({ length: 7 }, (_, j) => groundY(originX + i * CELL / 2, originZ - j * CELL / 2)),
    );
    const pile: Pile = { x, z, ground: new Heightfield(terrain, { elementSize: CELL / 2 }), pieces: [] };
    const angle = hash(cell, 98) * Math.PI * 2;
    const spread = 1.12 + hash(cell, 99) * 0.28;
    const footprint: { x: number; z: number; dx: number; dz: number; top: number }[] = [];
    for (const id of ids) {
      if (field.isRemoved(id)) continue;
      const item = field.item(id, it), trash = TRASH[item.kind];
      const scale = TRASH_SCALE[trash.tier] * (trash.tier < 4 ? 1.16 : 1) * (0.88 + hash(id, 40) * 0.24);
      const geometry = trashGeometry(trash.id);
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingBox!;
      const half = new Vec3(
        (bounds.max.x - bounds.min.x) * scale * 0.5,
        (bounds.max.y - bounds.min.y) * scale * 0.5,
        (bounds.max.z - bounds.min.z) * scale * 0.5,
      );
      const center = new Vec3(
        (bounds.max.x + bounds.min.x) * scale * 0.5,
        (bounds.max.y + bounds.min.y) * scale * 0.5,
        (bounds.max.z + bounds.min.z) * scale * 0.5,
      );
      const quaternion = new Quaternion();
      // Prima del rilascio, nessun collider può intersecarne un altro.
      quaternion.setFromEuler(0, item.yaw, 0);
      const sine = Math.abs(Math.sin(item.yaw)), cosine = Math.abs(Math.cos(item.yaw));
      const dx = half.x * cosine + half.z * sine, dz = half.z * cosine + half.x * sine;
      let px = x, pz = z, base = Infinity, best = Infinity;
      for (let slot = 0; slot < 19; slot++) {
        const a = angle + slot * Math.PI * 2 / 9;
        const radius = slot === 0 ? 0 : (slot <= 9 ? spread * 0.65 : spread * 1.3);
        const sx = x + Math.cos(a) * radius + (hash(id, 1) - 0.5) * 0.28;
        const sz = z + Math.sin(a) * radius + (hash(id, 2) - 0.5) * 0.28;
        let floor = Math.max(
          groundY(sx - dx, sz - dz), groundY(sx + dx, sz - dz),
          groundY(sx - dx, sz + dz), groundY(sx + dx, sz + dz),
        );
        const ground = floor;
        for (const shape of footprint) {
          if (Math.abs(shape.x - sx) < shape.dx + dx && Math.abs(shape.z - sz) < shape.dz + dz) {
            floor = Math.max(floor, shape.top);
          }
        }
        const cost = (floor - ground) + radius * 0.22 + hash(id, slot + 100) * 0.09;
        if (cost >= best) continue;
        px = sx;
        pz = sz;
        base = floor + 0.025;
        best = cost;
      }
      const py = base + half.y;
      footprint.push({ x: px, z: pz, dx, dz, top: py + half.y });
      const piece: Piece = {
        id, scale, shape: pileCollider(trash.id, geometry, half, center, scale), offset: center, position: new Vec3(px, py, pz), quaternion,
        mass: Math.max(0.08, Math.sqrt(trash.kg)),
      };
      pile.pieces.push(piece);
    }
    piles.set(cell, pile);
    return startPile(pile, staging);
  }

  function prepare(x: number, z: number, moved: (id: number) => void) {
    // i cumuli già mossi (aspirati, Magnete, onda) hanno la precedenza: intanto quelli nuovi aspettano
    if (active.size || pending.size) return;
    if (!preparing) {
      let nearest: number | undefined, distance = 33 ** 2;
      for (const cell of field.piles.keys()) {
        if (piles.has(cell)) continue;
        const d = (cellX(cell) + CELL - x) ** 2 + (cellZ(cell) + CELL - z) ** 2;
        if (d >= distance) continue;
        nearest = cell;
        distance = d;
      }
      if (nearest === undefined) return;
      preparing = build(nearest, field.piles.get(nearest)!);
    }
    // Pubblica la posa solo dopo l'assestamento, con pochi millisecondi di lavoro per frame.
    const sim = preparing;
    discardCollected(sim);
    const deadline = performance.now() + 2.5;
    do {
      step(sim);
    } while (sim.steps < SETTLE_STEPS && performance.now() < deadline);
    if (sim.bodies.size && sim.steps < SETTLE_STEPS) return;
    finish(sim);
    for (const piece of sim.bodies.keys()) moved(piece.id);
    preparing = undefined;
  }

  function pose(item: Item) {
    const piece = pieces.get(item.id);
    if (!piece) return;
    // Il centro di massa è al centro del collider. L'origine grafica è sul fondo del modello.
    piece.quaternion.vmult(piece.offset, renderOrigin);
    piece.position.vsub(renderOrigin, renderOrigin);
    return { origin: renderOrigin, rotation: piece.quaternion, scale: piece.scale };
  }

  function wake(id: number) {
    if (!pieces.delete(id)) return;
    field.pilePositions.delete(id);
    pending.add(field.pileMembership.get(id)!);
  }

  function update(dt: number, moved: (id: number) => void) {
    if (dt <= 0 || (!pending.size && !active.size)) return;
    for (const cell of pending) {
      const current = active.get(cell);
      if (current) {
        discardCollected(current);
        for (const body of current.bodies.values()) body.wakeUp();
        current.steps = 0;
      } else {
        if (active.size >= MAX_ACTIVE) continue;
        active.set(cell, startPile(piles.get(cell)!, makeWorld()));
      }
      pending.delete(cell);
    }
    // al massimo 2 passi a frame e BUDGET_MS di lavoro: se un frame è lento non si recupera tutto subito (sennò il
    // frame dopo è ancora più lento); i cumuli si passano il turno, così nessuno resta congelato
    elapsed = Math.min(elapsed + dt, STEP * 2);
    const deadline = performance.now() + BUDGET_MS;
    while (elapsed >= STEP) {
      elapsed -= STEP;
      const list = [...active];
      for (let k = 0; k < list.length; k++) {
        const [cell, sim] = list[(turn + k) % list.length];
        if (performance.now() > deadline) {
          turn = (turn + k) % list.length;
          elapsed = 0;
          return;
        }
        step(sim);
        for (const [piece, body] of sim.bodies) {
          applyPose(piece, body);
          moved(piece.id);
        }
        if (sim.steps >= SETTLE_STEPS || [...sim.bodies.values()].every((b) => b.sleepState === Body.SLEEPING)) active.delete(cell);
      }
    }
  }

  function reset() {
    piles.clear();
    pieces.clear();
    active.clear();
    pending.clear();
    field.pilePositions.clear();
    for (const body of [...staging.bodies]) staging.removeBody(body);
    preparing = undefined;
    elapsed = 0;
  }

  return { pose, wake, prepare, update, reset };
}
