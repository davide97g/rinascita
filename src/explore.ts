// Esplorazione: luoghi con un nome nascosti nella foschia (una lanterna alta li segnala da lontano), casse sepolte
// sotto i cumuli (spuntano quando attorno è pulito) e la mappa velata (si scopre dove passa Bidino).
// Posizioni deterministiche per mondo (hash usa world.salt). Lo stato sta in State.explore.
import * as THREE from 'three';
import { STATIONS, ZONES } from './data';
import { HALF, WORLD, cellOf, hash, world, zoneAt, type Field, type Item } from './field';
import { activePlace } from './worlds';
import { groundY } from './terrain';

export type ExploreState = { places: number[]; chests: number[]; fog: string };
export const freshExplore = (): ExploreState => ({ places: [], chests: [], fog: '' });

/** Nebbia della mappa: griglia di FOG×FOG quadrati da WORLD/FOG metri (16 m), un bit l'uno. */
export const FOG = 96;
const FOG_CELL = WORLD / FOG;
const SEE_R = 56; // quanto scopre Bidino attorno a sé

const NAMES: string[][] = [
  [],
  ['Il Cimitero delle Lavatrici', 'La Collina dei Materassi', 'Il Pozzo dei Telecomandi'],
  ['Il Vecchio Autogrill', 'La Torre dei Copertoni', 'Il Cinema all’Aperto'],
  ['Il Ponte dei Carrelli', 'Il Luna Park Arrugginito', 'La Stazione Fantasma'],
  ['La Cattedrale dei Frigo', 'Il Bosco delle Antenne', 'La Serra Rotta'],
  ['La Nave Arenata', 'Il Faro Spento', 'La Spiaggia delle Ciabatte'],
];
/** Crediti di una cassa per zona: circa un quarto dell'attrezzo che serve lì. */
export const CHEST_REWARD = [10, 25, 600, 6000, 40000, 150000];
export const PLACE_REWARD = (zone: number) => CHEST_REWARD[zone] * 0.5;

export type Place = { i: number; zone: number; name: string; x: number; z: number };
export type Chest = { i: number; zone: number; x: number; z: number; place: number }; // place = -1: sepolta a caso

function spotOk(x: number, z: number, zone: number, taken: { x: number; z: number }[], gap: number, stGap: number) {
  if (zoneAt(x, z) !== zone || Math.hypot(x, z) > 735) return false;
  if (world.real && world.mask?.[cellOf(x, z)]) return false; // luogo vero: non dentro un palazzo o nel fiume
  for (const st of STATIONS) if (Math.hypot(st.x - x, st.z - z) < stGap) return false;
  for (const t of taken) if (Math.hypot(t.x - x, t.z - z) < gap) return false;
  return true;
}
/** La cella libera (niente edifici né acqua) più vicina a (x, z), entro 30 m. */
function freeNear(x: number, z: number): [number, number] | null {
  for (let r = 0; r <= 30; r += 2)
    for (let k = 0; k < Math.max(1, Math.round(r * 1.6)); k++) {
      const a = (k / Math.max(1, Math.round(r * 1.6))) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!world.mask?.[cellOf(px, pz)]) return [px, pz];
    }
  return null;
}
/** Luoghi e casse di questo mondo (chiamare dopo aver scelto il mondo: dipende da world.salt). */
export function layout(): { places: Place[]; chests: Chest[] } {
  const places: Place[] = [], chests: Chest[] = [];
  const real = activePlace();
  for (let zone = 1; zone < ZONES.length; zone++) {
    const r0 = ZONES[zone - 1].r, r1 = ZONES[zone].r;
    if (real) {
      // luogo vero: i posti coi nomi veri (monumenti, chiese, parchi, piazze), spostati sulla cella libera più vicina
      let got = 0;
      for (const sp of real.spots) {
        if (sp.zone !== zone || got >= 3) continue;
        const at = freeNear(sp.x, sp.z);
        if (!at || !spotOk(at[0], at[1], zone, places, 70, 30)) continue;
        places.push({ i: places.length, zone, name: sp.name, x: at[0], z: at[1] });
        got++;
      }
      if (got >= 3) continue;
    }
    NAMES[zone].forEach((name, k) => {
      if (real && places.filter((p) => p.zone === zone).length >= 3) return;
      for (let t = 0; t < 40; t++) {
        const a = ((k + 0.2 + hash(zone * 31 + k, 700 + t) * 0.6) / NAMES[zone].length) * Math.PI * 2 + zone * 1.1;
        const r = r0 + 22 + hash(zone * 31 + k, 800 + t) * (r1 - r0 - 44);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!spotOk(x, z, zone, places, 90, 45)) continue;
        places.push({ i: places.length, zone, name, x, z });
        break;
      }
    });
  }
  for (const p of places) {
    const a = hash(p.i, 900) * Math.PI * 2;
    chests.push({ i: chests.length, zone: p.zone, x: p.x + Math.cos(a) * 4.5, z: p.z + Math.sin(a) * 4.5, place: p.i });
  }
  for (let zone = 1; zone < ZONES.length; zone++) {
    const r0 = ZONES[zone - 1].r, r1 = ZONES[zone].r;
    for (let k = 0; k < 3; k++) {
      for (let t = 0; t < 40; t++) {
        const a = hash(zone * 57 + k, 1000 + t) * Math.PI * 2, r = r0 + 12 + hash(zone * 57 + k, 1100 + t) * (r1 - r0 - 24);
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!spotOk(x, z, zone, [...places, ...chests], 40, 25)) continue;
        chests.push({ i: chests.length, zone, x, z, place: -1 });
        break;
      }
    }
  }
  return { places, chests };
}

// ---------- modelli ----------
const wood = new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.9 });
const darkWood = new THREE.MeshStandardMaterial({ color: 0x4e3521, roughness: 0.9 });
const iron = new THREE.MeshStandardMaterial({ color: 0x3b3a38, roughness: 0.6, metalness: 0.6 });
const brass = new THREE.MeshStandardMaterial({ color: 0xd9a63a, roughness: 0.35, metalness: 0.8 });
const glowTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#ffffffff');
  gr.addColorStop(0.25, '#ffffffaa');
  gr.addColorStop(1, '#ffffff00');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const glowMat = (color: number) =>
  new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });

// colonna di luce sopra i luoghi non ancora scoperti: sfuma verso l'alto e passa la foschia
const beamTex = (() => {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d')!, gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#ffffff00');
  gr.addColorStop(0.6, '#ffffff55');
  gr.addColorStop(1, '#ffffffcc');
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
})();
const beamGeo = new THREE.CylinderGeometry(0.9, 1.4, 70, 14, 1, true).translate(0, 35, 0);

function boardTexture(text: string) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2a1d12';
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#f2b13c';
  g.lineWidth = 8;
  g.strokeRect(8, 8, 496, 144);
  g.fillStyle = '#f4ead8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = 64;
  do g.font = `800 ${size}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  while (g.measureText(text.toUpperCase()).width > 440 && (size -= 4) > 24);
  g.fillText(text.toUpperCase(), 256, 84, 440);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type PlaceView = { group: THREE.Group; board: THREE.MeshStandardMaterial; lamp: THREE.Sprite; lampMat: THREE.SpriteMaterial; bulb: THREE.MeshStandardMaterial; beam: THREE.Mesh; beamMat: THREE.MeshBasicMaterial };
function buildPlace(p: Place, found: boolean): PlaceView {
  const g = new THREE.Group();
  g.position.set(p.x, groundY(p.x, p.z), p.z);
  g.rotation.y = hash(p.i, 950) * Math.PI * 2;
  // cartello: due pali e la tavola col nome (??? finché non lo scopri)
  for (const sx of [-1.3, 1.3]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), darkWood);
    post.position.set(sx, 1.3, -0.13); // dietro la tavola: non copre il nome
    g.add(post);
  }
  const board = new THREE.MeshStandardMaterial({ map: boardTexture(found ? p.name : '? ? ?'), roughness: 0.85 });
  const tab = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.97, 0.08), [wood, wood, wood, wood, board, board]);
  tab.position.set(0, 2.05, 0);
  tab.rotation.z = (hash(p.i, 951) - 0.5) * 0.08;
  g.add(tab);
  // lanterna su un palo alto: si vede da lontano nella foschia
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 9, 6), iron);
  pole.position.set(2.4, 4.5, -0.6);
  g.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 0.08), iron);
  arm.position.set(2.85, 8.9, -0.6);
  g.add(arm);
  const bulb = new THREE.MeshStandardMaterial({ color: 0x332211, emissive: found ? 0x7dffa0 : 0xffb347, emissiveIntensity: 2.5 });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.5, 8), bulb);
  lantern.position.set(3.3, 8.55, -0.6);
  g.add(lantern);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.25, 8), iron);
  cap.position.set(3.3, 8.9, -0.6);
  g.add(cap);
  const lampMat = glowMat(found ? 0x7dffa0 : 0xffb347);
  const lamp = new THREE.Sprite(lampMat);
  lamp.position.set(3.3, 8.55, -0.6);
  lamp.scale.setScalar(5);
  lamp.renderOrder = 5;
  g.add(lamp);
  const beamMat = new THREE.MeshBasicMaterial({ map: beamTex, color: 0xffb347, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(3.3, 8.6, -0.6);
  beam.visible = !found;
  beam.renderOrder = 4;
  g.add(beam);
  return { group: g, board, lamp, lampMat, bulb, beam, beamMat };
}

type ChestView = { group: THREE.Group; lid: THREE.Group; glint: THREE.Sprite; glintMat: THREE.SpriteMaterial; y0: number };
function buildChest(c: Chest): ChestView {
  const g = new THREE.Group();
  const y0 = groundY(c.x, c.z);
  g.position.set(c.x, y0, c.z);
  g.rotation.y = hash(c.i, 960) * Math.PI * 2;
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.62, 0.72), wood);
  body.position.y = 0.31;
  g.add(body);
  for (const sx of [-0.38, 0.38]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.64, 0.74), iron);
    band.position.set(sx, 0.31, 0);
    g.add(band);
  }
  const lid = new THREE.Group();
  lid.position.set(0, 0.62, -0.36);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.1, 10, 1, false, 0, Math.PI), darkWood);
  top.rotation.z = Math.PI / 2;
  top.position.set(0, 0, 0.36);
  lid.add(top);
  for (const sx of [-0.38, 0.38]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 0.1, 10, 1, false, 0, Math.PI), iron);
    band.rotation.z = Math.PI / 2;
    band.position.set(sx, 0, 0.36);
    lid.add(band);
  }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.06), brass);
  lock.position.set(0, -0.02, 0.73);
  lid.add(lock);
  g.add(lid);
  const glintMat = glowMat(0xffe08a);
  glintMat.opacity = 0;
  const glint = new THREE.Sprite(glintMat);
  glint.position.y = 0.9;
  glint.scale.setScalar(1.6);
  g.add(glint);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return { group: g, lid, glint, glintMat, y0 };
}

// ---------- controllo ----------
export type ExploreCtx = {
  scene: THREE.Scene;
  field: Field;
  P: { x: number; z: number };
  state: () => ExploreState;
  zoneOpen: (z: number) => boolean;
  onPlace: (p: Place) => void;
  onChest: (c: Chest) => void;
  dust: (x: number, z: number) => void;
};
export function createExplore(ctx: ExploreCtx) {
  let { places, chests } = layout();
  let pv: (PlaceView | null)[] = [], cv: (ChestView | null)[] = [];
  let fog = new Uint8Array((FOG * FOG) / 8);
  const shown = new Map<number, number>(); // cassa -> 0..1 quanto è uscita
  const opening = new Map<number, number>(); // cassa -> secondi dall'apertura
  let checkAt = 0, fogDirty = false;
  const it0 = {} as Item;

  function decodeFog(b64: string) {
    fog = new Uint8Array((FOG * FOG) / 8);
    if (!b64) return;
    try {
      const bin = atob(b64);
      for (let i = 0; i < Math.min(bin.length, fog.length); i++) fog[i] = bin.charCodeAt(i);
    } catch {}
  }
  function encodeFog() {
    let s = '';
    for (let i = 0; i < fog.length; i++) s += String.fromCharCode(fog[i]);
    return btoa(s);
  }
  const seen = (gi: number, gj: number) => (fog[(gj * FOG + gi) >> 3] >> ((gj * FOG + gi) & 7)) & 1;
  function reveal(x: number, z: number) {
    const i0 = Math.max(0, Math.floor((x - SEE_R + HALF) / FOG_CELL)), i1 = Math.min(FOG - 1, Math.floor((x + SEE_R + HALF) / FOG_CELL));
    const j0 = Math.max(0, Math.floor((z - SEE_R + HALF) / FOG_CELL)), j1 = Math.min(FOG - 1, Math.floor((z + SEE_R + HALF) / FOG_CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const cx = (i + 0.5) * FOG_CELL - HALF, cz = (j + 0.5) * FOG_CELL - HALF;
        if (Math.hypot(cx - x, cz - z) > SEE_R) continue;
        const k = j * FOG + i;
        if (fog[k >> 3] & (1 << (k & 7))) continue;
        fog[k >> 3] |= 1 << (k & 7);
        fogDirty = true;
      }
  }

  function build() {
    for (const v of pv) v && ctx.scene.remove(v.group);
    for (const v of cv) v && ctx.scene.remove(v.group);
    const st = ctx.state();
    pv = places.map((p) => {
      const v = buildPlace(p, st.places.includes(p.i));
      ctx.scene.add(v.group);
      return v;
    });
    cv = chests.map((c) => {
      if (st.chests.includes(c.i)) return null; // già aperta: sparita
      const v = buildChest(c);
      v.group.visible = false;
      ctx.scene.add(v.group);
      return v;
    });
    shown.clear();
    opening.clear();
    decodeFog(st.fog);
    if (!st.fog) {
      // prima volta (salvataggi di prima della mappa velata): si vede già dove hai pulito
      const f = ctx.field, n = Math.round(Math.sqrt(f.cellZone.length)), cs = WORLD / n;
      for (let c = 0; c < f.cellZone.length; c++) {
        if (f.cellZone[c] < 0 || !f.cellN0[c] || f.cellClean(c) < 0.2) continue;
        const k = Math.floor((((c / n) | 0) + 0.5) * cs / FOG_CELL) * FOG + Math.floor(((c % n) + 0.5) * cs / FOG_CELL);
        fog[k >> 3] |= 1 << (k & 7);
      }
      st.fog = encodeFog();
    }
  }
  /** Mondo cambiato (o stato ricaricato): ricalcola tutto. */
  function reset() {
    ({ places, chests } = layout());
    build();
  }
  build();

  /** Rifiuti rimasti sopra la cassa: spunta quando ne resta al massimo uno. */
  function buried(c: Chest) {
    let n = 0;
    ctx.field.near(c.x, c.z, 3.2, (it) => {
      if (Math.hypot(it.x - c.x, it.z - c.z) < 3.2) n++;
    });
    return n > 1;
  }

  function update(dt: number, now: number) {
    const { P } = ctx;
    const st = ctx.state();
    if (now > checkAt) {
      checkAt = now + 0.4;
      reveal(P.x, P.z);
      if (fogDirty) {
        st.fog = encodeFog();
        fogDirty = false;
      }
      // luoghi: scoperti quando ci arrivi vicino
      for (const p of places) {
        if (st.places.includes(p.i)) continue;
        if (Math.hypot(p.x - P.x, p.z - P.z) > 20) continue;
        st.places.push(p.i);
        const v = pv[p.i]!;
        v.board.map?.dispose();
        v.board.map = boardTexture(p.name);
        v.board.needsUpdate = true;
        v.lampMat.color.setHex(0x7dffa0);
        v.bulb.emissive.setHex(0x7dffa0);
        v.beam.visible = false;
        ctx.onPlace(p);
      }
      // casse vicine: escono quando sopra è pulito
      for (const c of chests) {
        const v = cv[c.i];
        if (!v || st.chests.includes(c.i)) continue;
        const d = Math.hypot(c.x - P.x, c.z - P.z);
        if (d > 70) continue;
        if (!shown.has(c.i) && !buried(c)) {
          shown.set(c.i, 0);
          v.group.visible = true;
          ctx.dust(c.x, c.z);
        }
      }
    }
    for (let i = 0; i < places.length; i++) {
      const v = pv[i];
      if (!v) continue;
      const p = places[i];
      const d = Math.abs(p.x - P.x) + Math.abs(p.z - P.z);
      v.group.visible = d < 520;
      const found = st.places.includes(i);
      // la lanterna pulsa finché il luogo non è scoperto; da lontano più grande (si vede nella foschia)
      const far = Math.min(1, d / 300);
      v.lamp.scale.setScalar((found ? 3 : 4.5 + Math.sin(now * 3 + i) * 0.8) * (1 + far * 4));
      if (!found) v.beamMat.opacity = (0.3 + far * 0.5) * (0.85 + Math.sin(now * 2 + i) * 0.15); // da vicino discreta
      v.lampMat.opacity = found ? 0.55 : 0.85;
    }
    for (const c of chests) {
      const v = cv[c.i];
      if (!v) continue;
      const d = Math.hypot(c.x - P.x, c.z - P.z);
      if (opening.has(c.i)) {
        const t = opening.get(c.i)! + dt;
        opening.set(c.i, t);
        v.lid.rotation.x = -Math.min(1, t * 3) * 1.9;
        v.glintMat.opacity = Math.max(0, 1 - t);
        v.glint.scale.setScalar(1.6 + t * 4);
        if (t > 1.6) {
          v.group.scale.setScalar(Math.max(0.001, 1 - (t - 1.6) * 3));
          if (t > 2) {
            ctx.scene.remove(v.group);
            cv[c.i] = null;
            opening.delete(c.i);
          }
        }
        continue;
      }
      const k = shown.get(c.i);
      if (k === undefined) {
        // ancora sepolta: un luccichio ogni tanto tra i rifiuti, se sei vicino
        v.group.visible = d < 30;
        if (v.group.visible) {
          v.group.position.y = v.y0 - 0.7;
          const blink = Math.max(0, Math.sin(now * 1.7 + c.i * 2.3) - 0.93) / 0.07;
          v.glintMat.opacity = blink;
          v.glint.position.y = 1.0;
          v.lid.visible = false;
          for (const ch of v.group.children) if (ch !== v.glint) ch.visible = false;
        }
        continue;
      }
      if (k < 1) {
        for (const ch of v.group.children) ch.visible = true;
        v.lid.visible = true;
        shown.set(c.i, Math.min(1, k + dt * 1.5));
      }
      v.group.visible = d < 160;
      const e = shown.get(c.i)!;
      v.group.position.y = v.y0 - 0.7 * (1 - e) + Math.sin(now * 2 + c.i) * 0.04;
      v.glint.position.y = 0.9;
      v.glintMat.opacity = 0.35 + Math.sin(now * 4 + c.i) * 0.25;
      if (e >= 1 && d < 2.4 && ctx.zoneOpen(c.zone)) {
        st.chests.push(c.i);
        opening.set(c.i, 0);
        ctx.onChest(c);
      }
    }
  }

  return {
    update,
    reset,
    get places() {
      return places;
    },
    get chests() {
      return chests;
    },
    seen,
    /** Cassa più vicina ancora chiusa (per i test). */
    chestAt: (i: number) => chests[i],
    buried: (i: number) => buried(chests[i]),
    views: () => cv,
    it0,
  };
}
export type Explore = ReturnType<typeof createExplore>;
