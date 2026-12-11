// Il baker dei luoghi veri: da un punto (lat, lon) d'Italia al pacchetto PlaceData (src/real/place.ts).
// Legge i tile z14 di italy.pmtiles (OpenMapTiles: strade, acqua, verde, edifici con l'altezza, nomi) e
// l'elevazione Terrarium z13, e li rasterizza sulla griglia del gioco (celle da 4 m). Gira sul server (Bun) e nei
// tools, mai nel browser.
import { decodeTile, type Feature } from './mvt';
import { openPmtiles, type ReadAt } from './pmtiles';
import { decodePng } from './png';
import { C, P_CELL, P_HN, P_HSTEP, P_N, P_WORLD, PLACE_V, clearance, placeId, rleEncode, toB64, type PlaceData, type PlaceSpot, type PlaceStreet, type PlaceZone } from './place';

export type BakeEnv = {
  read: ReadAt; // italy.pmtiles
  /** Tile Terrarium z/x/y (png) o null. */
  dem: (z: number, x: number, y: number) => Promise<Uint8Array | null>;
};

const HALF = P_WORLD / 2;
const RINGS = [45, 140, 270, 430, 600, 760]; // raggi delle zone (src/data.ts ZONES)
const LAYERS = new Set(['landcover', 'landuse', 'water', 'waterway', 'transportation', 'transportation_name', 'building', 'place', 'poi']);
const Z = 14, DEMZ = 13;

type Pt = number[]; // [x0, z0, x1, z1, …] in metri locali
type Named = { name: string; x: number; z: number; kind: string; rank: number; len?: number };

function merc(lat: number, lon: number) {
  return { X: (lon + 180) / 360, Y: (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2 };
}

/** Area con segno (coordinate locali, z verso sud come lo schermo): > 0 = anello esterno (orario). */
function area(r: Pt) {
  let a = 0;
  for (let i = 0; i + 3 < r.length; i += 2) a += r[i] * r[i + 3] - r[i + 2] * r[i + 1];
  return a / 2;
}

const CENTER_CLEAR = 19; // m liberi attorno al rifugio (STATION + recinto)

export async function bakePlace(env: BakeEnv, lat: number, lon: number, name0 = '', at?: { lat: number; lon: number; off: [number, number] }): Promise<PlaceData> {
  const pm = openPmtiles(env.read);
  const { X: X0, Y: Y0 } = merc(lat, lon);
  const mpu = 40075016.686 * Math.cos((lat * Math.PI) / 180); // metri per unità di Mercatore a questa latitudine
  const n = 2 ** Z;
  const span = (HALF + 60) / mpu;
  const tx0 = Math.floor((X0 - span) * n), tx1 = Math.floor((X0 + span) * n);
  const ty0 = Math.floor((Y0 - span) * n), ty1 = Math.floor((Y0 + span) * n);

  // ---------- feature in metri locali ----------
  type F = { layer: string; f: Feature; rings: Pt[] };
  const feats: F[] = [];
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++) {
      const b = await pm.tile(Z, tx, ty);
      if (!b) continue;
      for (const L of decodeTile(b, LAYERS)) {
        const k = 1 / (L.extent * n);
        for (const f of L.features) {
          const rings = f.rings.map((r) => {
            const o = new Array<number>(r.length);
            for (let i = 0; i < r.length; i += 2) {
              o[i] = (tx / n + r[i] * k - X0) * mpu;
              o[i + 1] = (ty / n + r[i + 1] * k - Y0) * mpu;
            }
            return o;
          });
          feats.push({ layer: L.name, f, rings });
        }
      }
    }

  // ---------- raster delle classi ----------
  const cls = new Uint8Array(P_N * P_N);
  const fill = (rings: Pt[], v: number) => {
    let minZ = Infinity, maxZ = -Infinity;
    for (const r of rings) for (let i = 1; i < r.length; i += 2) (minZ = Math.min(minZ, r[i])), (maxZ = Math.max(maxZ, r[i]));
    const j0 = Math.max(0, Math.floor((minZ + HALF) / P_CELL)), j1 = Math.min(P_N - 1, Math.floor((maxZ + HALF) / P_CELL));
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const zc = j * P_CELL - HALF + P_CELL / 2;
      xs.length = 0;
      for (const r of rings)
        for (let i = 0; i + 3 < r.length; i += 2) {
          const za = r[i + 1], zb = r[i + 3];
          if ((za <= zc && zb > zc) || (zb <= zc && za > zc)) xs.push(r[i] + ((zc - za) / (zb - za)) * (r[i + 2] - r[i]));
        }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] + HALF) / P_CELL - 0.5)), i1 = Math.min(P_N - 1, Math.floor((xs[k + 1] + HALF) / P_CELL - 0.5));
        for (let i = i0; i <= i1; i++) cls[j * P_N + i] = v;
      }
    }
  };
  const stroke = (r: Pt, hw: number, v: number, keep?: Set<number>) => {
    for (let s = 0; s + 3 < r.length; s += 2) {
      const ax = r[s], az = r[s + 1], bx = r[s + 2], bz = r[s + 3];
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - hw + HALF) / P_CELL)), i1 = Math.min(P_N - 1, Math.floor((Math.max(ax, bx) + hw + HALF) / P_CELL));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - hw + HALF) / P_CELL)), j1 = Math.min(P_N - 1, Math.floor((Math.max(az, bz) + hw + HALF) / P_CELL));
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const cx = i * P_CELL - HALF + P_CELL / 2, cz = j * P_CELL - HALF + P_CELL / 2;
          const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / L2));
          const ex = ax + dx * t - cx, ez = az + dz * t - cz;
          if (ex * ex + ez * ez <= hw * hw) {
            const c = j * P_N + i;
            if (!keep || !keep.has(cls[c])) cls[c] = v;
          }
        }
    }
  };
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const LC: Record<string, number> = { farmland: C.farm, wood: C.wood, grass: C.park, sand: C.sand, wetland: C.park, rock: C.ground, ice: C.ground };
  const LU: Record<string, number> = {
    residential: C.town, suburb: C.town, neighbourhood: C.town, quarter: C.town, school: C.town, kindergarten: C.town, college: C.town, university: C.town, hospital: C.town, library: C.town,
    commercial: C.paved, industrial: C.paved, retail: C.paved, garages: C.paved, railway: C.paved, military: C.paved, bus_station: C.paved,
    cemetery: C.park, pitch: C.park, playground: C.park, stadium: C.park, track: C.paved, zoo: C.park, theme_park: C.park,
  };
  for (const { layer, f, rings } of feats) if (layer === 'landcover' && f.type === 3 && LC[str(f.props.class)] !== undefined) fill(rings, LC[str(f.props.class)]);
  for (const { layer, f, rings } of feats) if (layer === 'landuse' && f.type === 3 && LU[str(f.props.class)] !== undefined) fill(rings, LU[str(f.props.class)]);
  for (const { layer, f, rings } of feats) {
    if (layer !== 'water' || f.type !== 3) continue;
    const c = str(f.props.class);
    if (c === 'swimming_pool') continue;
    fill(rings, c === 'ocean' ? C.sea : C.water);
  }
  const WW: Record<string, number> = { river: 5, canal: 4, stream: 1.6 };
  for (const { layer, f, rings } of feats) {
    if (layer !== 'waterway' || f.type !== 2 || str(f.props.brunnel) === 'tunnel') continue;
    const hw = WW[str(f.props.class)];
    if (hw) for (const r of rings) stroke(r, hw, C.water, new Set([C.sea]));
  }
  // strade: prima le piazze pedonali (poligoni), poi le linee dalle minori alle maggiori
  const ROAD: Record<string, [number, number]> = {
    motorway: [7, C.road], trunk: [7, C.road], primary: [6, C.road], secondary: [5, C.road], tertiary: [4.5, C.road], minor: [3.6, C.road],
    service: [2.6, C.road], track: [1.8, C.path], raceway: [5, C.paved], busway: [3.6, C.road], pier: [2.5, C.paved],
  };
  for (const { layer, f, rings } of feats) {
    if (layer !== 'transportation' || f.type !== 3) continue;
    const c = str(f.props.class);
    if (c === 'path' || c === 'pier' || c === 'minor' || c === 'service') fill(rings, c === 'path' ? C.square : C.paved);
  }
  const lines = feats.filter((x) => x.layer === 'transportation' && x.f.type === 2 && str(x.f.props.brunnel) !== 'tunnel');
  const order = (c: string) => ['path', 'track', 'service', 'minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'].indexOf(c);
  lines.sort((a, b) => order(str(a.f.props.class)) - order(str(b.f.props.class)));
  for (const { f, rings } of lines) {
    const c = str(f.props.class), sub = str(f.props.subclass);
    let hw: number, v: number;
    if (c === 'rail' || c === 'transit') {
      if (sub && sub !== 'rail' && sub !== 'tram' && sub !== 'light_rail') continue;
      [hw, v] = [2, C.rail];
    } else if (c === 'path') {
      if (sub === 'platform') continue;
      [hw, v] = sub === 'pedestrian' ? [3, C.square] : [1.4, C.path];
    } else if (ROAD[c]) [hw, v] = ROAD[c];
    else continue;
    for (const r of rings) stroke(r, hw, v);
  }
  // edifici: raster e poligoni per il 3D
  const bld: number[][] = [];
  for (const { layer, f, rings } of feats) {
    if (layer !== 'building' || f.type !== 3 || f.props.hide_3d === true) continue;
    const near = rings.some((r) => {
      for (let i = 0; i < r.length; i += 2) if (Math.abs(r[i]) < HALF && Math.abs(r[i + 1]) < HALF) return true;
      return false;
    });
    if (!near) continue;
    fill(rings, C.building);
    // un edificio per anello esterno, coi suoi buchi (cortili) subito dopo
    const h = Math.max(3, Number(f.props.render_height) || 6) - (Number(f.props.render_min_height) || 0);
    let cur: number[] | null = null;
    for (const r of rings) {
      if (r.length < 8) continue;
      const a = area(r);
      if (a > 0) {
        if (Math.abs(a) < 6) {
          cur = null;
          continue;
        }
        cur = [Math.round(h * 10), 0];
        bld.push(cur);
      } else if (!cur) continue;
      cur[1]++;
      const pts = r.length / 2 - 1; // l'ultimo punto ripete il primo
      cur.push(pts);
      for (let i = 0; i < pts * 2; i++) cur.push(Math.round(r[i] * 10));
    }
  }

  // le strade passano sopra i bordi degli edifici (celle da 4 m): i vicoli restano aperti
  for (const { f, rings } of lines) {
    const c = str(f.props.class), sub = str(f.props.subclass);
    if (c === 'path' ? sub !== 'pedestrian' && sub !== 'footway' : !ROAD[c] || c === 'pier') continue;
    const hw = c === 'path' ? 1.4 : Math.min(ROAD[c][0], 3);
    for (const r of rings) stroke(r, hw, c === 'path' ? C.square : C.road, new Set([C.ground, C.road, C.path, C.square, C.water, C.sea, C.park, C.wood, C.farm, C.sand, C.rail, C.paved, C.town]));
  }

  // ---------- centro: il rifugio sta in uno spazio aperto vero (piazza, parco, piazzale), non sopra le case ----------
  if (!at) {
    const cl = clearance(cls, (k) => k === C.building || k === C.water || k === C.sea);
    const mid = P_N / 2;
    let best = -1, bs = Infinity;
    for (let j = mid - 65; j <= mid + 65; j++)
      for (let i = mid - 65; i <= mid + 65; i++) {
        const c = j * P_N + i, x = (i + 0.5) * P_CELL - HALF, z = (j + 0.5) * P_CELL - HALF, d = Math.hypot(x, z);
        if (d > 260 || cl[c] < CENTER_CLEAR) continue;
        const k = cls[c], s = d * (k === C.square ? 0.6 : k === C.paved || k === C.park ? 0.85 : 1);
        if (s < bs) (bs = s), (best = c);
      }
    if (best >= 0 && bs > 6) {
      const x = ((best % P_N) + 0.5) * P_CELL - HALF, z = (Math.floor(best / P_N) + 0.5) * P_CELL - HALF;
      const X = X0 + x / mpu, Y = Y0 + z / mpu;
      const nlat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * Y))) * 180) / Math.PI, nlon = X * 360 - 180;
      return bakePlace(env, nlat, nlon, name0, { lat, lon, off: [Math.round(x), Math.round(z)] });
    }
  }

  // ---------- altezze ----------
  const demTiles = new Map<string, { w: number; h: number; ch: number; px: Uint8Array } | null>();
  const dn = 2 ** DEMZ;
  async function demTile(x: number, y: number) {
    const k = x + '/' + y;
    if (!demTiles.has(k)) {
      const b = await env.dem(DEMZ, x, y);
      demTiles.set(k, b ? decodePng(b) : null);
    }
    return demTiles.get(k)!;
  }
  const altAt = async (lx: number, lz: number) => {
    const X = X0 + lx / mpu, Y = Y0 + lz / mpu;
    const fx = X * dn * 256 - 0.5, fy = Y * dn * 256 - 0.5;
    const px0 = Math.floor(fx), py0 = Math.floor(fy), u = fx - px0, v = fy - py0;
    const s = async (px: number, py: number) => {
      const t = await demTile(Math.floor(px / 256), Math.floor(py / 256));
      if (!t) return 0;
      const i = ((py & 255) * t.w + (px & 255)) * t.ch;
      return t.px[i] * 256 + t.px[i + 1] + t.px[i + 2] / 256 - 32768;
    };
    const a = await s(px0, py0), b = await s(px0 + 1, py0), c = await s(px0, py0 + 1), d = await s(px0 + 1, py0 + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const alt = new Float64Array(P_HN * P_HN);
  for (let j = 0; j < P_HN; j++) for (let i = 0; i < P_HN; i++) alt[j * P_HN + i] = await altAt(i * P_HSTEP - HALF, j * P_HSTEP - HALF);
  const clsAt = (x: number, z: number) => {
    const i = Math.floor((x + HALF) / P_CELL), j = Math.floor((z + HALF) / P_CELL);
    return i < 0 || j < 0 || i >= P_N || j >= P_N ? C.ground : cls[j * P_N + i];
  };
  let sea = false;
  for (let c = 0; c < cls.length; c++) if (cls[c] === C.sea) (sea = true), (c = cls.length);
  const alt0 = await altAt(0, 0);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < P_HN; j++)
    for (let i = 0; i < P_HN; i++) {
      const x = i * P_HSTEP - HALF, z = j * P_HSTEP - HALF;
      if (Math.hypot(x, z) > 700 || clsAt(x, z) === C.sea) continue;
      const a = alt[j * P_HN + i];
      lo = Math.min(lo, a);
      hi = Math.max(hi, a);
    }
  const base = sea ? 0 : lo; // al mare la riva sta a quota 0, nell'entroterra il punto più basso
  const vk = Math.min(1, 90 / Math.max(1, hi - base)); // rilievo vero fino a 90 m di dislivello, oltre schiacciato
  const h = Array.from(alt, (a) => Math.round(((a - base) * vk + (sea ? 0.5 : 1)) * 10));

  // ---------- strade coi nomi (cartelli) ----------
  const st: PlaceStreet[] = [];
  for (const { layer, f, rings } of feats) {
    if (layer !== 'transportation_name' || f.type !== 2 || str(f.props.brunnel) === 'tunnel') continue;
    const nm = str(f.props['name:it']) || str(f.props.name), c = str(f.props.class);
    if (!nm || c === 'rail' || c === 'transit' || c === 'ferry' || c === 'motorway') continue;
    for (const r of rings) {
      const p: number[] = [];
      for (let i = 0; i < r.length; i += 2) if (Math.abs(r[i]) < HALF - 4 && Math.abs(r[i + 1]) < HALF - 4) p.push(Math.round(r[i] * 10), Math.round(r[i + 1] * 10));
      if (p.length >= 4) st.push({ n: nm, c, p });
    }
  }

  // ---------- nomi: zone e luoghi da esplorare ----------
  const named: Named[] = [];
  let townName = name0, townD = Infinity;
  for (const { layer, f, rings } of feats) {
    const nm = str(f.props['name:it']) || str(f.props.name);
    if (!nm || !rings[0]) continue;
    const x = rings[0][0], z = rings[0][1], d = Math.hypot(x, z);
    if (layer === 'place') {
      const c = str(f.props.class);
      if ((c === 'city' || c === 'town' || c === 'village') && d < townD) (townD = d), name0 || (townName = nm);
      if (['quarter', 'neighbourhood', 'suburb', 'hamlet', 'isolated_dwelling', 'locality', 'village'].includes(c)) named.push({ name: nm, x, z, kind: 'quartiere', rank: 1 });
    } else if (layer === 'poi') {
      const c = str(f.props.class), sub = str(f.props.subclass);
      const good = ['attraction', 'monument', 'castle', 'place_of_worship', 'museum', 'theatre', 'town_hall', 'park', 'stadium', 'library', 'college', 'art_gallery', 'cinema', 'railway', 'harbor', 'ferry_terminal', 'zoo', 'swimming', 'fountain'];
      if (!good.includes(c) && sub !== 'fountain') continue;
      if (/^(ingresso|parcheggio|fermata)/i.test(nm)) continue;
      named.push({ name: nm, x, z, kind: c === 'place_of_worship' ? 'chiesa' : c === 'park' ? 'parco' : c === 'railway' ? 'stazione' : 'luogo', rank: Number(f.props.rank) || 30 });
    } else if (layer === 'transportation_name' && f.type === 2) {
      const c = str(f.props.class);
      if (/^(piazza|piazzale|piazzetta|campo|campiello|largo)\b/i.test(nm)) named.push({ name: nm, x, z, kind: 'piazza', rank: 2 });
      else if (c && c !== 'rail' && c !== 'transit' && c !== 'ferry') {
        let len = 0;
        for (const r of rings) for (let i = 0; i + 3 < r.length; i += 2) len += Math.hypot(r[i + 2] - r[i], r[i + 3] - r[i + 1]);
        const minor = !['primary', 'secondary', 'tertiary', 'minor'].includes(c);
        named.push({ name: nm, x, z, kind: 'via', rank: 50 - Math.min(40, len / 20) + (minor ? 30 : 0), len });
      }
    }
  }
  const zoneOf = (x: number, z: number) => {
    const d = Math.hypot(x, z);
    for (let i = 0; i < RINGS.length; i++) if (d < RINGS[i]) return i;
    return -1;
  };
  const used = new Set<string>();
  const zones: PlaceZone[] = [];
  const FALLBACK = ['Il centro', 'Le vie attorno', 'I quartieri', 'Le ultime case', 'La campagna', 'Il confine'];
  for (let zi = 0; zi < 6; zi++) {
    const inner = zi ? RINGS[zi - 1] : 0, outer = RINGS[zi], mid = (inner + outer) / 2;
    const cand = named
      .filter((c) => !used.has(c.name) && Math.hypot(c.x, c.z) >= (zi ? inner : 0) && Math.hypot(c.x, c.z) < (zi ? outer : 140))
      .map((c) => ({ c, s: (c.kind === 'quartiere' ? 0 : c.kind === 'piazza' ? 8 : c.kind === 'via' ? 25 : 14) + c.rank * 0.3 + Math.abs(Math.hypot(c.x, c.z) - mid) / 40 + (zi === 0 && c.kind === 'piazza' ? -20 : 0) }))
      .sort((a, b) => a.s - b.s);
    const best = cand[0]?.c;
    if (best) used.add(best.name);
    const nm = best ? best.name : zi === 0 ? `Il centro di ${townName || 'qui'}` : FALLBACK[zi];
    const blurb = !best ? (zi === 0 ? 'Il punto da cui comincia tutto: Bidino ha piazzato qui il suo rifugio.' : 'Strade vere, rifiuti inventati. Tocca a Bidino.')
      : best.kind === 'quartiere' ? `Il quartiere ${best.name}: strade e cortili sotto i rifiuti.`
      : best.kind === 'piazza' ? `${best.name} e le vie attorno, sommerse di sacchi.`
      : best.kind === 'via' ? `Lungo ${best.name}, fino alle ultime case.`
      : `Attorno a ${best.name}, fin dove arriva lo sguardo.`;
    zones.push({ name: nm, blurb });
  }
  const spots: PlaceSpot[] = [];
  const pri = (k: string) => (k === 'piazza' ? 1 : 0); // prima monumenti, chiese, parchi, stazioni; poi le piazze
  const pool = named.filter((c) => c.kind !== 'via' && c.kind !== 'quartiere').sort((a, b) => pri(a.kind) - pri(b.kind) || a.rank - b.rank);
  for (const c of pool) {
    const zone = zoneOf(c.x, c.z);
    if (zone < 1) continue;
    if (spots.some((s) => s.name === c.name || Math.hypot(s.x - c.x, s.z - c.z) < 80)) continue;
    if (spots.filter((s) => s.zone === zone).length >= 5) continue;
    spots.push({ name: c.name, x: Math.round(c.x), z: Math.round(c.z), zone, kind: c.kind });
  }

  return {
    v: PLACE_V, id: placeId(at?.lat ?? lat, at?.lon ?? lon), name: townName || 'Luogo senza nome', lat: at?.lat ?? lat, lon: at?.lon ?? lon,
    alt: Math.round(alt0), vk: Math.round(vk * 1000) / 1000, sea, h, cls: toB64(rleEncode(cls)), bld, zones, spots, st, off: at?.off ?? [0, 0],
  };
}

/** Terrarium da AWS (pubblico, senza CORS: per questo il bake gira sul server). */
export async function fetchTerrarium(z: number, x: number, y: number): Promise<Uint8Array | null> {
  const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`);
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}
