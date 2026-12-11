// Prima/dopo: quando una zona si apre si scatta una foto da un punto fisso e bello sopra la zona ("prima");
// quando la zona arriva al 90% la si rifà dallo stesso punto e si mostra il confronto con la tendina
// trascinabile "Com'era · Com'è" (al 100% la foto "dopo" si aggiorna in silenzio). Dalla Mappa si riaprono.
// Foto 640×360 JPEG (~40-70 kB l'una) in IndexedDB; se IndexedDB non c'è, localStorage; se fallisce anche
// quello restano in memoria finché la pagina è aperta. Nessun errore di salvataggio deve rompere il gioco.
import * as THREE from 'three';
import { ZONES } from './data';
import { groundY } from './terrain';
import { css, drawLogo, rrect, shareOrSave, canShareFiles } from './share';

const SW = 640, SH = 360;
/** Percentuale della zona a cui si mostra il "dopo". */
export const AFTER_AT = 0.9;
/** Sotto questa percentuale una zona aperta senza foto "prima" la può ancora avere (giocatori già avanti). */
const BEFORE_MAX = 0.4;

type Shot = { before?: Blob; after?: Blob; afterPct?: number; shown?: boolean };

const CSS = `
.ba-modal { position: fixed; inset: 0; z-index: 13; background: #1f2430b3; display: grid; place-items: center; padding: calc(14px + env(safe-area-inset-top, 0px)) var(--side-r, 12px) calc(14px + env(safe-area-inset-bottom, 0px)) var(--side, 12px); }
.ba-card { background: var(--paper, #fffaf0); border: 4px solid var(--line, #1f2430); border-radius: 22px; box-shadow: 0 8px 0 var(--line, #1f2430); padding: 16px; width: min(760px, 100%); max-height: 100%; overflow: auto; display: grid; gap: 10px; text-align: center; }
.ba-card .eyebrow { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--green-d, #2e8a3c); font-weight: 900; }
.ba-card h2 { margin: 0; font-family: var(--head); font-weight: 400; font-size: clamp(24px, 5vw, 34px); line-height: 1.05; }
.ba-card p { margin: 0; color: var(--ink-2, #5b6170); font-weight: 700; font-size: 13px; }
.ba-sl { position: relative; width: 100%; aspect-ratio: 16 / 9; border: 3px solid var(--line, #1f2430); border-radius: 14px; overflow: hidden; touch-action: none; cursor: ew-resize; background: #2b3140; }
.ba-sl img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; -webkit-user-drag: none; }
.ba-sl .ba-b { clip-path: inset(0 calc(100% - var(--x, 50%)) 0 0); }
.ba-sl .ba-h { position: absolute; top: 0; bottom: 0; left: var(--x, 50%); width: 4px; margin-left: -2px; background: #fffaf0; box-shadow: 0 0 0 2px #1f2430; pointer-events: none; }
.ba-sl .ba-h::after { content: "◀ ▶"; position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); background: var(--yellow, #ffcc33); border: 3px solid #1f2430; border-radius: 99px; padding: 5px 8px; font: 900 12px var(--body); white-space: nowrap; color: #1f2430; }
.ba-sl .ba-l { position: absolute; top: 8px; font-family: var(--head); font-size: clamp(14px, 3vw, 20px); color: #fff; -webkit-text-stroke: 2px #1f2430; paint-order: stroke fill; pointer-events: none; }
.ba-sl .ba-l.l { left: 10px; }
.ba-sl .ba-l.r { right: 10px; }
.ba-row { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.ba-row .big-btn { font-size: 17px; padding: 8px 16px; }
.ba-maprow { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.ba-maprow b { font-size: 13px; font-weight: 900; margin-right: 4px; }
.ba-maprow button { background: var(--paper, #fffaf0); border: 3px solid var(--line, #1f2430); border-radius: 10px; padding: 4px 10px; font-weight: 900; font-size: 12.5px; }
`;

// ---------- archivio ----------
const DB = 'trash-me-shots', STORE = 'shots', LS = 'trash-me-shot-';
function idb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
}
const b64 = (b: Blob) => new Promise<string>((res) => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result));
  fr.onerror = () => res('');
  fr.readAsDataURL(b);
});
async function unb64(s?: string) {
  if (!s) return undefined;
  try {
    return await (await fetch(s)).blob();
  } catch {
    return undefined;
  }
}

export type BeforeAfterOpts = {
  renderer: THREE.WebGLRenderer;
  /** disegna la scena com'è adesso (composer.render) */
  render: () => void;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  sunDir: THREE.Vector3;
  /** carica rifiuti e natura attorno a (x,z) per la camera data (sincrono) */
  load: (x: number, z: number, cam: THREE.Camera) => void;
  /** rimette rifiuti e natura attorno al giocatore */
  restore: () => void;
  /** dimensione del disegno per lo scatto (w,h) e ritorno a quella dello schermo (null) */
  size?: (wh: [number, number] | null) => void;
  /** luce fissa per le foto (stessa ora per prima e dopo), poi torna quella del gioco */
  light: (u: number | null) => void;
  zonePct: (z: number) => number;
  zoneOpen: (z: number) => boolean;
  q: URLSearchParams;
  onOpen?: () => void;
};

export function createBeforeAfter(o: BeforeAfterOpts) {
  css('ba-css', CSS);
  const shots = new Map<number, Shot>();
  let db: IDBDatabase | null = null, ready = false;
  const busy = new Set<number>();

  async function load() {
    db = await idb();
    try {
      if (db) {
        await new Promise<void>((res) => {
          const tx = db!.transaction(STORE, 'readonly');
          const st = tx.objectStore(STORE);
          const r = st.openCursor();
          r.onsuccess = () => {
            const c = r.result;
            if (!c) return res();
            shots.set(Number(c.key), c.value as Shot);
            c.continue();
          };
          r.onerror = () => res();
        });
      } else {
        for (let z = 0; z < ZONES.length; z++) {
          const raw = localStorage.getItem(LS + z);
          if (!raw) continue;
          const j = JSON.parse(raw);
          shots.set(z, { before: await unb64(j.before), after: await unb64(j.after), afterPct: j.afterPct, shown: j.shown });
        }
      }
    } catch {}
    if (o.q.has('reset')) {
      // partita nuova: le foto vecchie non valgono più
      for (const z of [...shots.keys()]) shots.delete(z);
      for (let z = 0; z < ZONES.length; z++) void put(z);
    }
    ready = true;
  }
  async function put(z: number) {
    const s = shots.get(z);
    try {
      if (db) {
        const tx = db.transaction(STORE, 'readwrite');
        if (s) tx.objectStore(STORE).put(s, z);
        else tx.objectStore(STORE).delete(z);
        return;
      }
      if (!s) return localStorage.removeItem(LS + z);
      localStorage.setItem(LS + z, JSON.stringify({ before: s.before && (await b64(s.before)), after: s.after && (await b64(s.after)), afterPct: s.afterPct, shown: s.shown }));
    } catch {
      // archivio pieno o vietato: le foto restano in memoria
    }
  }
  const loaded = load();
  /** Cancella tutte le foto, anche dall'archivio (mondo nuovo, partita nuova); finisce quando la scrittura è salva. */
  async function wipe() {
    shots.clear();
    try {
      if (db) {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).clear();
        await new Promise<void>((res) => ((tx.oncomplete = tx.onerror = tx.onabort = () => res())));
      } else for (let z = 0; z < ZONES.length; z++) localStorage.removeItem(LS + z);
    } catch {}
  }

  // ---------- il punto di vista fisso di ogni zona ----------
  /** Camera sopra la zona: dal bordo interno dell'anello guarda verso l'esterno, un po' dall'alto. */
  function viewpoint(z: number) {
    if (z === 0) {
      const t = new THREE.Vector3(2, 0, -2);
      t.y = groundY(t.x, t.z);
      const p = new THREE.Vector3(-19, 0, 17);
      p.y = groundY(p.x, p.z) + 11;
      return { pos: p, target: t, cx: 0, cz: 0 };
    }
    const r0 = ZONES[z - 1].r, r1 = ZONES[z].r, w = r1 - r0;
    const a = 0.7 + z * 2.2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const R = r0 + w * 0.55;
    const t = new THREE.Vector3(ca * R, 0, sa * R);
    t.y = groundY(t.x, t.z);
    const back = r0 - Math.min(14, w * 0.08);
    const side = 0.12;
    const p = new THREE.Vector3(Math.cos(a - side) * back, 0, Math.sin(a - side) * back);
    p.y = Math.max(groundY(p.x, p.z), t.y) + 12 + w * 0.12;
    return { pos: p, target: t, cx: (p.x + t.x) / 2, cz: (p.z + t.z) / 2 };
  }

  // ---------- lo scatto ----------
  const cam2 = new THREE.PerspectiveCamera();
  /** Fotografa la zona dal suo punto fisso. Sincrono sul disegno (prima che il browser mostri il frame). */
  function snap(z: number): Promise<Blob | null> {
    const cv = o.renderer.domElement;
    const { camera, sun, sunDir } = o;
    const save = { pos: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov, aspect: camera.aspect };
    const out = document.createElement('canvas');
    out.width = SW;
    out.height = SH;
    try {
      const vp = viewpoint(z);
      // canvas a 1280×720 per lo scatto (poi rimpicciolito a 640×360: più nitido, uguale su telefono e desktop)
      o.size?.([SW * 2, SH * 2]);
      const W = cv.width, H = cv.height, A = W / H;
      // ritaglio 16:9 al centro del canvas, con campo visivo orizzontale fisso (62°) qualunque sia lo schermo
      const cw = A >= 16 / 9 ? H * (16 / 9) : W, ch = A >= 16 / 9 ? H : W * (9 / 16);
      const tanH = Math.tan((62 * Math.PI) / 360) / (cw / W);
      camera.fov = (2 * Math.atan(tanH / A) * 180) / Math.PI;
      camera.aspect = A;
      camera.position.copy(vp.pos);
      camera.lookAt(vp.target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      cam2.copy(camera);
      o.load(vp.cx, vp.cz, cam2);
      // ombre attorno al punto inquadrato
      const sc = sun.shadow.camera;
      sc.left = sc.bottom = -150;
      sc.right = sc.top = 150;
      sc.updateProjectionMatrix();
      o.light(0.42);
      sun.target.position.copy(vp.target);
      sun.position.copy(vp.target).addScaledVector(sunDir, 250);
      sun.target.updateMatrixWorld();
      o.render();
      out.getContext('2d')!.drawImage(cv, (W - cw) / 2, (H - ch) / 2, cw, ch, 0, 0, SW, SH);
    } catch {
      return Promise.resolve(null);
    } finally {
      camera.position.copy(save.pos);
      camera.quaternion.copy(save.q);
      camera.fov = save.fov;
      camera.aspect = save.aspect;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      sun.shadow.camera.right = -1; // main.ts lo rifà alla misura giusta al prossimo frame
      o.size?.(null);
      o.light(null);
      o.restore();
      o.render();
    }
    return new Promise((res) => out.toBlob((b) => res(b), 'image/jpeg', 0.82));
  }

  async function shoot(z: number, kind: 'before' | 'after') {
    if (busy.has(z)) return null;
    busy.add(z);
    try {
      const b = await snap(z);
      if (!b) return null;
      const s = shots.get(z) || {};
      s[kind] = b;
      if (kind === 'after') s.afterPct = o.zonePct(z);
      shots.set(z, s);
      await put(z);
      return s;
    } finally {
      busy.delete(z);
    }
  }

  /** Chiamata quando una zona si apre: foto "prima". */
  async function zoneOpened(z: number) {
    await loaded;
    if (shots.get(z)?.before && !o.q.has('reshoot')) return;
    await shoot(z, 'before');
  }
  /** Ogni secondo circa: foto "prima" mancanti, "dopo" al 90% (con la finestra) e al 100% (in silenzio). */
  let tickBusy = false;
  async function tick() {
    if (!ready || tickBusy || modal) return;
    tickBusy = true;
    try {
      for (let z = 0; z < ZONES.length; z++) {
        if (!o.zoneOpen(z)) continue;
        const s = shots.get(z), pct = o.zonePct(z);
        if (!s?.before) {
          if (pct < BEFORE_MAX) await shoot(z, 'before');
          continue;
        }
        if (pct >= AFTER_AT && !s.shown) {
          const n = await shoot(z, 'after');
          if (n) {
            n.shown = true;
            await put(z);
            show(z, true);
          }
          break;
        }
        if (pct >= 0.9995 && (s.afterPct ?? 0) < 0.9995 && s.shown) {
          await shoot(z, 'after');
          break;
        }
      }
    } finally {
      tickBusy = false;
    }
  }

  // ---------- la tendina ----------
  let modal: HTMLElement | null = null;
  const urls: string[] = [];
  function close() {
    modal?.remove();
    modal = null;
    urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  }
  function show(z: number, fresh = false) {
    const s = shots.get(z);
    if (!s?.before || !s.after) return;
    close();
    o.onOpen?.();
    const ub = URL.createObjectURL(s.before), ua = URL.createObjectURL(s.after);
    urls.push(ub, ua);
    modal = document.createElement('div');
    modal.className = 'ba-modal';
    modal.innerHTML = `<div class="ba-card" role="dialog" aria-label="Prima e dopo">
      <div class="eyebrow"></div><h2></h2>
      <div class="ba-sl" tabindex="0" role="slider" aria-label="Prima e dopo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50">
        <img class="ba-a" alt="Com'è adesso"><img class="ba-b" alt="Com'era"><div class="ba-h"></div>
        <div class="ba-l l">Com'era</div><div class="ba-l r">Com'è</div>
      </div>
      <p></p><div class="ba-row"></div></div>`;
    modal.querySelector('.eyebrow')!.textContent = fresh ? `${ZONES[z].name} al ${Math.round(o.zonePct(z) * 100)}%` : 'Prima e dopo';
    modal.querySelector('h2')!.textContent = `Com'era · Com'è`;
    modal.querySelector('p')!.textContent = `${ZONES[z].name}: trascina la tendina per confrontare.`;
    (modal.querySelector('.ba-a') as HTMLImageElement).src = ua;
    (modal.querySelector('.ba-b') as HTMLImageElement).src = ub;
    const sl = modal.querySelector('.ba-sl') as HTMLElement;
    const set = (k: number) => {
      k = Math.max(0, Math.min(1, k));
      sl.style.setProperty('--x', (k * 100).toFixed(1) + '%');
      sl.setAttribute('aria-valuenow', String(Math.round(k * 100)));
      sl.dataset.k = String(k);
    };
    const at = (e: PointerEvent) => {
      const r = sl.getBoundingClientRect();
      set((e.clientX - r.left) / r.width);
    };
    let drag = false;
    sl.addEventListener('pointerdown', (e) => {
      drag = true;
      sl.setPointerCapture(e.pointerId);
      at(e);
    });
    sl.addEventListener('pointermove', (e) => drag && at(e));
    sl.addEventListener('pointerup', () => (drag = false));
    sl.addEventListener('pointercancel', () => (drag = false));
    sl.addEventListener('keydown', (e) => {
      const k = Number(sl.dataset.k ?? 0.5);
      if (e.key === 'ArrowLeft') set(k - 0.05);
      else if (e.key === 'ArrowRight') set(k + 0.05);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    // all'apertura la tendina scorre da sola una volta: si capisce subito cosa fa
    set(0.92);
    let t0 = 0;
    const intro = (t: number) => {
      if (!modal || drag) return;
      t0 ||= t;
      const k = Math.min(1, (t - t0) / 1400);
      set(0.92 - 0.42 * (1 - (1 - k) ** 3));
      if (k < 1) requestAnimationFrame(intro);
    };
    requestAnimationFrame(intro);
    const row = modal.querySelector('.ba-row')!;
    const sh = document.createElement('button');
    sh.className = 'big-btn';
    sh.textContent = canShareFiles() ? 'Condividi' : 'Scarica';
    sh.onclick = async () => {
      const b = await pair(z);
      if (b) void shareOrSave(b, `trash-me-${z + 1}-prima-dopo.jpg`, `${ZONES[z].name} su Trash-Me: com'era e com'è.`);
    };
    const ok = document.createElement('button');
    ok.className = 'ghost';
    ok.textContent = 'Chiudi';
    ok.onclick = close;
    row.append(sh, ok);
    modal.addEventListener('click', (e) => e.target === modal && close());
    document.body.appendChild(modal);
  }
  /** Immagine da condividere: le due foto affiancate con le scritte. */
  async function pair(z: number): Promise<Blob | null> {
    const s = shots.get(z);
    if (!s?.before || !s.after) return null;
    try {
      const [ib, ia] = await Promise.all([createImageBitmap(s.before), createImageBitmap(s.after)]);
      const head = 84, pad = 16;
      const cv = document.createElement('canvas');
      cv.width = SW * 2 + pad * 3;
      cv.height = SH + head + pad;
      const g = cv.getContext('2d')!;
      g.fillStyle = '#fffaf0';
      g.fillRect(0, 0, cv.width, cv.height);
      drawLogo(g, pad + 4, 56, 44);
      g.fillStyle = '#1f2430';
      g.font = '800 32px "Big Shoulders Display", "Arial Narrow", sans-serif';
      g.textAlign = 'right';
      g.fillText(ZONES[z].name, cv.width - pad - 4, 54);
      g.textAlign = 'left';
      [ib, ia].forEach((im, i) => {
        const x = pad + i * (SW + pad), y = head;
        g.save();
        rrect(g, x, y, SW, SH, 16);
        g.clip();
        g.drawImage(im, x, y, SW, SH);
        g.restore();
        g.lineWidth = 4;
        g.strokeStyle = '#1f2430';
        rrect(g, x, y, SW, SH, 16);
        g.stroke();
        const label = i ? "Com'è" : "Com'era";
        g.font = '800 32px "Big Shoulders Display", "Arial Narrow", sans-serif';
        g.lineJoin = 'round';
        g.lineWidth = 6;
        g.strokeText(label, x + 16, y + 42);
        g.fillStyle = i ? '#7be36b' : '#ffffff';
        g.fillText(label, x + 16, y + 42);
        g.fillStyle = '#1f2430';
      });
      return await new Promise((res) => cv.toBlob((b) => res(b), 'image/jpeg', 0.9));
    } catch {
      return null;
    }
  }

  /** Riga per la Mappa: un bottone per ogni zona che ha già prima e dopo. */
  function mapRow(pane: HTMLElement) {
    const zs = [...shots.entries()].filter(([, s]) => s.before && s.after).map(([z]) => z).sort((a, b) => a - b);
    if (!zs.length) return;
    const row = document.createElement('div');
    row.className = 'ba-maprow';
    row.innerHTML = '<b>Prima e dopo</b>';
    for (const z of zs) {
      const b = document.createElement('button');
      b.textContent = ZONES[z].name;
      b.onclick = () => show(z);
      row.appendChild(b);
    }
    pane.appendChild(row);
  }

  return { zoneOpened, tick, show, mapRow, snap, pair, viewpoint, shots, wipe, close, isOpen: () => !!modal, loaded };
}
