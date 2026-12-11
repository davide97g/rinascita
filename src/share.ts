// Condividi: foto della scena con una cartolina sopra (logo TRASH-ME, kg raccolti, % del mondo, livello) e,
// se il browser lo sa fare, una clip di 6 secondi del canvas (MediaRecorder, solo mentre registra: zero costo
// il resto del tempo). Sul telefono usa il menu di condivisione (Web Share con il file), altrimenti scarica.
// Gli stili stanno qui (iniettati una volta) per non toccare index.html.

export type ShareStats = { kg: string; world: string; level: number; title: string; zone: string };

const CSS = `
.sh-modal { position: fixed; inset: 0; z-index: 13; background: #1f2430b3; display: grid; place-items: center; padding: calc(14px + env(safe-area-inset-top, 0px)) var(--side-r, 12px) calc(14px + env(safe-area-inset-bottom, 0px)) var(--side, 12px); }
.sh-card { background: var(--paper, #fffaf0); border: 4px solid var(--line, #1f2430); border-radius: 22px; box-shadow: 0 8px 0 var(--line, #1f2430); padding: 16px; width: min(720px, 100%); max-height: 100%; overflow: auto; display: grid; gap: 10px; text-align: center; }
.sh-card .eyebrow { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: var(--green-d, #2e8a3c); font-weight: 900; }
.sh-card h2 { margin: 0; font-family: var(--head); font-weight: 400; font-size: clamp(24px, 5vw, 32px); line-height: 1.05; }
.sh-card p { margin: 0; color: var(--ink-2, #5b6170); font-weight: 700; font-size: 13px; }
.sh-prev { width: 100%; max-height: 58vh; object-fit: contain; border: 3px solid var(--line, #1f2430); border-radius: 14px; background: #2b3140; display: block; }
.sh-row { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
.sh-row .big-btn { font-size: 17px; padding: 8px 16px; }
.sh-row .ghost { justify-self: auto; }
.sh-rec { position: fixed; z-index: 13; bottom: calc(96px + var(--pad, 0px) + env(safe-area-inset-bottom, 0px)); left: 50%; transform: translateX(-50%); background: #ff5a4a; color: #fff; border: 3px solid var(--line, #1f2430); border-radius: 99px; padding: 4px 14px; font-weight: 900; font-size: 14px; box-shadow: 0 3px 0 var(--line, #1f2430); pointer-events: none; animation: shrec 1s ease-in-out infinite alternate; }
@keyframes shrec { to { opacity: .55; } }
`;
export function css(id: string, text: string) {
  if (document.getElementById(id)) return;
  const st = document.createElement('style');
  st.id = id;
  st.textContent = text;
  document.head.appendChild(st);
}

/** Condivide un file col menu del telefono; se non si può, lo scarica. Va chiamata dentro un click. */
export async function shareOrSave(blob: Blob, name: string, text: string) {
  const file = new File([blob], name, { type: blob.type });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Trash-Me', text });
      return 'shared';
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return 'aborted';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'saved';
}
export const canShareFiles = () => {
  try {
    return !!navigator.canShare?.({ files: [new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
};

/** Rettangolo arrotondato (anche dove roundRect non c'è). */
export function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
const HEAD = '"Big Shoulders Display", "Arial Narrow", sans-serif', BODY = '"Barlow", system-ui, sans-serif';
/** Logo TRASH-ME come nel titolo: giallo, contorno scuro, trattino verde, un po' storto. */
export function drawLogo(g: CanvasRenderingContext2D, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.05);
  g.font = `${size}px ${HEAD}`;
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  const parts: [string, string][] = [['TRASH', '#ffcc33'], ['-', '#48c25a'], ['ME', '#ffcc33']];
  let cx = 0;
  for (const [t, c] of parts) {
    g.fillStyle = '#1f2430';
    g.fillText(t, cx, size * 0.08);
    g.lineWidth = size * 0.14;
    g.strokeStyle = '#1f2430';
    g.strokeText(t, cx, 0);
    g.fillStyle = c;
    g.fillText(t, cx, 0);
    cx += g.measureText(t).width;
  }
  g.restore();
}

export function createShare(o: { canvas: HTMLCanvasElement; render: () => void; stats: () => ShareStats; anchor: HTMLElement | null; onOpen?: () => void }) {
  css('share-css', CSS);
  void document.fonts?.load(`40px ${HEAD}`).catch(() => {});
  void document.fonts?.load(`800 20px ${BODY}`).catch(() => {});
  const btn = document.createElement('button');
  btn.className = 'icon-btn';
  btn.id = 'shareBtn';
  btn.textContent = 'Condividi';
  btn.title = 'Foto o clip da condividere';
  btn.addEventListener('click', () => open());
  o.anchor?.after(btn);

  let modal: HTMLElement | null = null;
  function close() {
    if (!modal) return;
    for (const el of modal.querySelectorAll<HTMLImageElement | HTMLVideoElement>('[data-url]')) URL.revokeObjectURL(el.dataset.url!);
    modal.remove();
    modal = null;
    o.canvas.focus();
  }

  /** Foto della scena (subito, nello stesso task del disegno) con la cartolina sopra. */
  function photo(): Promise<Blob | null> {
    o.render();
    const src = o.canvas;
    const k = Math.min(1, 1600 / Math.max(src.width, src.height));
    const W = Math.round(src.width * k), H = Math.round(src.height * k);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d')!;
    g.drawImage(src, 0, 0, W, H);
    card(g, W, H, o.stats());
    return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
  }
  function card(g: CanvasRenderingContext2D, W: number, H: number, st: ShareStats) {
    const u = Math.min(W, H) / 400; // unità: 1 = 1 px su un lato corto di 400
    // velo in basso perché il testo si legga su qualsiasi scena
    const gr = g.createLinearGradient(0, H * 0.55, 0, H);
    gr.addColorStop(0, 'rgba(31,36,48,0)');
    gr.addColorStop(1, 'rgba(31,36,48,.55)');
    g.fillStyle = gr;
    g.fillRect(0, H * 0.55, W, H * 0.45);
    const cw = Math.min(W - 24 * u, 230 * u), ch = 112 * u, x = 12 * u, y = H - ch - 12 * u;
    g.fillStyle = '#1f2430';
    rrect(g, x, y + 4 * u, cw, ch, 14 * u);
    g.fill();
    g.fillStyle = '#fffaf0';
    rrect(g, x, y, cw, ch, 14 * u);
    g.fill();
    g.lineWidth = 3 * u;
    g.strokeStyle = '#1f2430';
    g.stroke();
    drawLogo(g, x + 12 * u, y + 34 * u, 30 * u);
    g.fillStyle = '#1f2430';
    g.font = `${21 * u}px ${HEAD}`;
    g.fillText(`${st.kg} raccolti`, x + 12 * u, y + 62 * u, cw - 24 * u);
    g.font = `800 ${11.5 * u}px ${BODY}`;
    g.fillStyle = '#2e8a3c';
    g.fillText(`mondo pulito ${st.world} · ${st.zone}`, x + 12 * u, y + 80 * u, cw - 24 * u);
    // livello: pallino blu + titolo
    const lx = x + 22 * u, ly = y + 97 * u;
    g.fillStyle = '#3aa0ff';
    g.beginPath();
    g.arc(lx, ly, 9 * u, 0, 7);
    g.fill();
    g.lineWidth = 2 * u;
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `${11 * u}px ${HEAD}`;
    g.textAlign = 'center';
    g.fillText(String(st.level), lx, ly + 4 * u);
    g.textAlign = 'left';
    g.fillStyle = '#5b6170';
    g.font = `900 ${11 * u}px ${BODY}`;
    g.fillText(`Livello ${st.level} · ${st.title}`, lx + 14 * u, ly + 4 * u, cw - 46 * u);
  }

  /** Finestra di anteprima con Condividi/Scarica. */
  function show(eyebrow: string, title: string, media: HTMLElement, blob: Blob, name: string, text: string, extra?: HTMLElement) {
    close();
    o.onOpen?.();
    modal = document.createElement('div');
    modal.className = 'sh-modal';
    modal.innerHTML = `<div class="sh-card" role="dialog" aria-label="Condividi"><div class="eyebrow"></div><h2></h2><div class="sh-m"></div><div class="sh-row"></div></div>`;
    modal.querySelector('.eyebrow')!.textContent = eyebrow;
    modal.querySelector('h2')!.textContent = title;
    modal.querySelector('.sh-m')!.appendChild(media);
    const row = modal.querySelector('.sh-row')!;
    const go = document.createElement('button');
    go.className = 'big-btn';
    go.textContent = canShareFiles() ? 'Condividi' : 'Scarica';
    go.onclick = () => void shareOrSave(blob, name, text);
    row.appendChild(go);
    if (extra) row.appendChild(extra);
    const x = document.createElement('button');
    x.className = 'ghost';
    x.textContent = 'Chiudi';
    x.onclick = close;
    row.appendChild(x);
    modal.addEventListener('click', (e) => e.target === modal && close());
    document.body.appendChild(modal);
  }

  async function open() {
    const blob = await photo();
    if (!blob) return;
    const st = o.stats();
    const img = document.createElement('img');
    img.className = 'sh-prev';
    img.alt = 'Foto da condividere';
    img.src = img.dataset.url = URL.createObjectURL(blob);
    let clipBtn: HTMLButtonElement | undefined;
    if (canClip()) {
      clipBtn = document.createElement('button');
      clipBtn.className = 'ghost';
      clipBtn.textContent = 'Clip 6 s';
      clipBtn.onclick = () => {
        close();
        void clip(6);
      };
    }
    show('Condividi', 'Guarda che pulizia', img, blob, 'trash-me.png', `Ho raccolto ${st.kg} su Trash-Me: il mondo è pulito al ${st.world}!`, clipBtn);
  }

  // ---------- clip: registra il canvas per qualche secondo ----------
  const clipType = () => {
    if (typeof MediaRecorder === 'undefined') return '';
    for (const t of ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']) if (MediaRecorder.isTypeSupported?.(t)) return t;
    return '';
  };
  const canClip = () => !!clipType() && typeof o.canvas.captureStream === 'function';
  let recording = false;
  async function clip(seconds: number) {
    if (recording) return;
    const type = clipType();
    if (!type) return;
    recording = true;
    const rec = document.createElement('div');
    rec.className = 'sh-rec';
    document.body.appendChild(rec);
    try {
      const stream = o.canvas.captureStream(30);
      const mr = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5e6 });
      const parts: Blob[] = [];
      mr.ondataavailable = (e) => e.data.size && parts.push(e.data);
      const done = new Promise<void>((r) => (mr.onstop = () => r()));
      mr.start(500);
      const t0 = performance.now();
      while (performance.now() - t0 < seconds * 1000) {
        rec.textContent = `● REC ${Math.ceil(seconds - (performance.now() - t0) / 1000)} s`;
        await new Promise((r) => setTimeout(r, 200));
      }
      mr.stop();
      await done;
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(parts, { type: type.split(';')[0] });
      const v = document.createElement('video');
      v.className = 'sh-prev';
      v.src = v.dataset.url = URL.createObjectURL(blob);
      v.muted = true;
      v.loop = true;
      v.autoplay = true;
      v.playsInline = true;
      const st = o.stats();
      show('Clip', `${seconds} secondi di pulizia`, v, blob, type.includes('mp4') ? 'trash-me.mp4' : 'trash-me.webm', `Trash-Me: ${st.kg} raccolti, mondo pulito al ${st.world}`);
    } catch {
      // niente clip: pazienza
    } finally {
      rec.remove();
      recording = false;
    }
  }

  return { open, photo, clip, close, button: btn, isOpen: () => !!modal };
}
