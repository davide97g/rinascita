// Atlante delle etichette dei rifiuti: UNA CanvasTexture 2048×2048 disegnata a runtime col canvas 2D
// (forme, gradienti, testo con font di sistema; nessuna immagine, nessun font esterno).
// Marchi finti, parodie: mai loghi veri.
//
// uvOf(key) è puro (layout calcolato senza canvas): i modelli si possono costruire anche fuori dal browser.
// Il disegno avviene la prima volta che three legge l'immagine della texture (cioè al primo upload).
// flipY = true (default): la riga 0 del canvas è v = 1. Le geometrie di three hanno v che cresce verso l'alto,
// quindi un'etichetta disegnata "dritta" nel canvas appare dritta sul modello.
// Il pixel (0..8, 0..8) è bianco in entrambi gli angoli di sinistra: lì punta WHITE_UV di kit.ts.
import * as THREE from 'three';
import type { UvRect } from './kit';

const S = 2048;
const PAD = 16; // spazio tra le etichette: ognuna allarga il suo sfondo di 8 px (mipmap senza aloni)

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
type Slot = { key: string; w: number; h: number; draw: Draw };
// etichette grandi disegnate in coordinate logiche e rimpicciolite nell'atlante
// le etichette di lattine e bicchieri (oggetti da 10 cm) erano molto più dense di tutte le altre: 0.65 basta e libera spazio
const SCALE: Record<string, number> = { moca_can: 0.65, redbue_can: 0.65, mcd_cup: 0.65, amazzone: 0.65, marsk: 0.75, dhm: 0.75, vend_front: 0.75, vend_side: 0.75, pizza: 0.75, pirello: 0.75, marsk_door: 0.67, dhm_back: 0.67, mcd_sign: 0.75, prongles: 0.75, loys: 0.8, materasso: 0.5, stickers: 0.5, ikae_manual: 0.5, spartito: 0.5, bolfix: 0.6, bosh: 0.6, piano_keys: 0.5, energia: 0.7, imetto: 0.6, permaflop: 0.7, daikon: 0.7, vespina: 0.7, piaggiola: 0.6, rivva_deck: 0.5, rivva: 0.75, telefono: 0.6, crepe: 0.5, phone_face: 0.6, lambroghino: 0.6, bus_ad: 0.6, graffiti: 0.75, trenitaglia: 0.6, kaputtpillar: 0.6, vendesi: 0.8 };
const kOf = (key: string) => SCALE[key] ?? 1;

// ---------- font (di sistema, nessun caricamento) ----------
const BLACK = '"Arial Black", "Arial Rounded MT Bold", Impact, system-ui, sans-serif';
const ROUND = '"Arial Rounded MT Bold", "Arial Black", system-ui, sans-serif';
const IMPACT = 'Impact, "Arial Black", "Haettenschweiler", sans-serif';
const SCRIPT = '"Brush Script MT", "Snell Roundhand", "Segoe Script", cursive';
const SANS = 'system-ui, "Helvetica Neue", Arial, sans-serif';

// ---------- primitive di disegno ----------
function bg(c: CanvasRenderingContext2D, w: number, h: number, fill: string | CanvasGradient) {
  c.fillStyle = fill;
  c.fillRect(-8, -8, w + 16, h + 16);
}
function vgrad(c: CanvasRenderingContext2D, h: number, stops: [number, string][]) {
  const g = c.createLinearGradient(0, 0, 0, h);
  for (const [o, s] of stops) g.addColorStop(o, s);
  return g;
}
function hgrad(c: CanvasRenderingContext2D, x0: number, x1: number, stops: [number, string][]) {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  for (const [o, s] of stops) g.addColorStop(o, s);
  return g;
}
function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}
type TOpts = { align?: CanvasTextAlign; stroke?: string; sw?: number; maxW?: number; rot?: number; base?: CanvasTextBaseline; skew?: number; shadow?: string };
/** Testo centrato (default) con contorno opzionale; si stringe in orizzontale per stare in maxW. */
function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, fill: string, o: TOpts = {}) {
  c.save();
  c.translate(x, y);
  if (o.rot) c.rotate(o.rot);
  if (o.skew) c.transform(1, 0, o.skew, 1, 0, 0);
  c.font = font;
  c.textAlign = o.align ?? 'center';
  c.textBaseline = o.base ?? 'middle';
  if (o.maxW) {
    const m = c.measureText(s).width;
    if (m > o.maxW) c.scale(o.maxW / m, 1);
  }
  if (o.shadow) {
    c.fillStyle = o.shadow;
    c.fillText(s, 3, 4);
  }
  if (o.stroke) {
    c.lineJoin = 'round';
    c.strokeStyle = o.stroke;
    c.lineWidth = o.sw ?? 6;
    c.strokeText(s, 0, 0);
  }
  c.fillStyle = fill;
  c.fillText(s, 0, 0);
  c.restore();
}
/** Testo lungo un arco (centro cx,cy, raggio r, angolo centrale a, lettere verso l'esterno). */
function arcText(c: CanvasRenderingContext2D, s: string, cx: number, cy: number, r: number, a: number, font: string, fill: string, spacing = 1, inward = false) {
  c.save();
  c.font = font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const widths = [...s].map((ch) => c.measureText(ch).width * spacing);
  const total = widths.reduce((p, q) => p + q, 0);
  let ang = a - (total / r) / 2 * (inward ? -1 : 1);
  for (let i = 0; i < s.length; i++) {
    const da = widths[i] / r;
    const m = ang + (da / 2) * (inward ? -1 : 1);
    c.save();
    c.translate(cx + Math.cos(m) * r, cy + Math.sin(m) * r);
    c.rotate(m + (inward ? -Math.PI / 2 : Math.PI / 2));
    c.fillStyle = fill;
    c.fillText(s[i], 0, 0);
    c.restore();
    ang += da * (inward ? -1 : 1);
  }
  c.restore();
}
function rnd(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Sporco: macchie morbide semitrasparenti. */
function grime(c: CanvasRenderingContext2D, w: number, h: number, seed: number, n = 10, col = 'rgba(70,50,30,', a = 0.12) {
  const r = rnd(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, s = 10 + r() * Math.min(w, h) * 0.35;
    const g = c.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, col + a * 0.5 * (0.5 + r()) + ')');
    g.addColorStop(1, col + '0)');
    c.fillStyle = g;
    c.fillRect(x - s, y - s, s * 2, s * 2);
  }
}
function scratches(c: CanvasRenderingContext2D, w: number, h: number, seed: number, n = 14, col = 'rgba(255,255,255,0.35)') {
  const r = rnd(seed);
  c.save();
  c.strokeStyle = col;
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, l = 8 + r() * 40, a = r() * Math.PI;
    c.lineWidth = 0.8 + r() * 1.8;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    c.stroke();
  }
  c.restore();
}
function barcode(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number) {
  const r = rnd(seed);
  c.fillStyle = '#fff';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#111';
  let px = x + 4;
  while (px < x + w - 6) {
    const bw = 1 + Math.floor(r() * 3.2);
    if (r() > 0.4) c.fillRect(px, y + 3, bw, h - 6);
    px += bw + 1;
  }
}
function qr(c: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number) {
  const r = rnd(seed);
  const n = 21, m = s / n;
  c.fillStyle = '#fff';
  c.fillRect(x - m, y - m, s + 2 * m, s + 2 * m);
  c.fillStyle = '#111';
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (r() > 0.52) c.fillRect(x + i * m, y + j * m, m, m);
  for (const [fx, fy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
    c.fillStyle = '#111';
    c.fillRect(x + fx * m, y + fy * m, 7 * m, 7 * m);
    c.fillStyle = '#fff';
    c.fillRect(x + (fx + 1) * m, y + (fy + 1) * m, 5 * m, 5 * m);
    c.fillStyle = '#111';
    c.fillRect(x + (fx + 2) * m, y + (fy + 2) * m, 3 * m, 3 * m);
  }
}
/** Onda bianca (swoosh) attraverso l'etichetta Moca Mola. */
function swoosh(c: CanvasRenderingContext2D, w: number, y: number, amp: number, thick: number, col = '#fff') {
  c.save();
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(-10, y);
  c.bezierCurveTo(w * 0.25, y - amp, w * 0.5, y + amp, w + 10, y - amp * 0.3);
  c.lineTo(w + 10, y - amp * 0.3 + thick);
  c.bezierCurveTo(w * 0.55, y + amp + thick * 1.6, w * 0.25, y - amp + thick * 0.4, -10, y + thick * 0.5);
  c.closePath();
  c.fill();
  c.restore();
}
function mocaLogo(c: CanvasRenderingContext2D, x: number, y: number, size: number, col = '#fff', maxW?: number) {
  text(c, 'Moca Mola', x, y, `italic bold ${size}px ${SCRIPT}`, col, { stroke: col, sw: size * 0.07, maxW });
}
/** Due archi dorati (non quelli veri: più bassi, con la punta centrale arrotondata). */
function arches(c: CanvasRenderingContext2D, cx: number, base: number, w: number, h: number, col = '#ffc72c') {
  c.save();
  c.strokeStyle = col;
  c.lineWidth = w * 0.13;
  c.lineCap = 'butt';
  c.lineJoin = 'round';
  const x0 = cx - w / 2 + c.lineWidth / 2, x1 = cx + w / 2 - c.lineWidth / 2;
  const mid = (base - h * 0.42);
  c.beginPath();
  c.moveTo(x0, base);
  c.bezierCurveTo(x0, base - h * 1.25, cx, base - h * 1.25, cx, mid);
  c.bezierCurveTo(cx, base - h * 1.25, x1, base - h * 1.25, x1, base);
  c.stroke();
  c.restore();
}
/** Bue in carica (sagoma), verso destra se dir = 1. */
function bull(c: CanvasRenderingContext2D, x: number, y: number, s: number, dir: number, col: string) {
  c.save();
  c.translate(x, y);
  c.scale(s * dir, s);
  c.fillStyle = col;
  c.beginPath();
  c.ellipse(0, 0, 34, 16, -0.15, 0, Math.PI * 2); // corpo
  c.fill();
  c.beginPath();
  c.ellipse(-14, -4, 18, 19, 0, 0, Math.PI * 2); // gobba
  c.fill();
  c.beginPath(); // testa bassa in carica
  c.moveTo(26, -8);
  c.quadraticCurveTo(44, -6, 50, 10);
  c.quadraticCurveTo(46, 18, 36, 14);
  c.quadraticCurveTo(28, 8, 22, 6);
  c.fill();
  c.lineCap = 'round';
  c.strokeStyle = col;
  c.lineWidth = 4;
  c.beginPath(); // corna
  c.moveTo(38, -2);
  c.quadraticCurveTo(48, -16, 60, -12);
  c.stroke();
  c.lineWidth = 6;
  for (const [lx, a] of [[-26, -0.7], [-18, 0.5], [16, -0.6], [24, 0.7]] as const) {
    c.beginPath();
    c.moveTo(lx, 8);
    c.lineTo(lx + Math.sin(a) * 22, 8 + Math.cos(a) * 22);
    c.stroke();
  }
  c.lineWidth = 3; // coda
  c.beginPath();
  c.moveTo(-32, -6);
  c.quadraticCurveTo(-48, -20, -44, -30);
  c.stroke();
  c.restore();
}
function star(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, points: number, inner = 0.45) {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const rr2 = i % 2 ? r * inner : r;
    c.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2);
  }
  c.closePath();
}
function chip(c: CanvasRenderingContext2D, x: number, y: number, s: number, a: number, col = '#f3c64a') {
  c.save();
  c.translate(x, y);
  c.rotate(a);
  c.fillStyle = col;
  c.beginPath();
  c.ellipse(0, 0, s, s * 0.7, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(190,110,20,0.5)';
  c.beginPath();
  c.ellipse(s * 0.2, s * 0.15, s * 0.5, s * 0.3, 0.4, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,0.5)';
  c.beginPath();
  c.ellipse(-s * 0.3, -s * 0.25, s * 0.25, s * 0.12, -0.4, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

// ---------- le etichette ----------
const SLOTS: Slot[] = [
  {
    key: 'marsk', w: 1536, h: 300, draw(c, w, h) {
      // fiancata del container: lettere bianche dipinte sulle onde + stella
      bg(c, w, h, vgrad(c, h, [[0, '#6cc0e2'], [1, '#4aa3cc']]));
      grime(c, w, h, 11, 30, 'rgba(120,70,30,', 0.18);
      c.fillStyle = '#ffffff';
      rr(c, w * 0.1, h * 0.2, h * 0.6, h * 0.6, 10);
      c.fill();
      c.fillStyle = '#3d98c4';
      rr(c, w * 0.1 + 8, h * 0.2 + 8, h * 0.6 - 16, h * 0.6 - 16, 6);
      c.fill();
      c.fillStyle = '#fff';
      star(c, w * 0.1 + h * 0.3, h * 0.5, h * 0.24, 6, 0.42);
      c.fill();
      text(c, 'MARSK', w * 0.55, h * 0.53, `900 ${h * 0.62}px ${BLACK}`, '#ffffff', { maxW: w * 0.62 });
      text(c, 'MRSU 451207 3', w * 0.92, h * 0.12, `bold ${h * 0.07}px ${SANS}`, 'rgba(255,255,255,0.9)', { align: 'right' });
      // colature di ruggine
      const r = rnd(5);
      for (let i = 0; i < 22; i++) {
        const x = r() * w, l = 20 + r() * h * 0.6;
        const g = c.createLinearGradient(0, 0, 0, l);
        g.addColorStop(0, 'rgba(150,70,25,0.55)');
        g.addColorStop(1, 'rgba(150,70,25,0)');
        c.fillStyle = g;
        c.fillRect(x, 0, 3 + r() * 6, l);
      }
    },
  },
  {
    key: 'dhm', w: 1024, h: 384, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#ffd21a'], [1, '#f6bd00']]));
      // fascia rossa con le linee di velocità
      c.fillStyle = '#d40511';
      c.fillRect(-8, h * 0.72, w + 16, h * 0.14);
      for (let i = 0; i < 5; i++) c.fillRect(w * 0.08 - i * 30, h * 0.36 + i * 15, w * 0.22, 7);
      text(c, 'DHM', w * 0.5, h * 0.44, `italic 900 ${h * 0.4}px ${BLACK}`, '#d40511', { skew: -0.25, maxW: w * 0.5 });
      text(c, 'CONSEGNE LAMPO · QUASI SEMPRE', w * 0.5, h * 0.79, `italic bold ${h * 0.075}px ${BLACK}`, '#ffd21a', { maxW: w * 0.9 });
      text(c, 'Express-ish', w * 0.78, h * 0.62, `italic bold ${h * 0.06}px ${SANS}`, '#d40511');
      grime(c, w, h, 7, 24, 'rgba(90,60,20,', 0.2);
      scratches(c, w, h, 8, 40, 'rgba(120,90,30,0.4)');
    },
  },
  {
    key: 'vend_front', w: 256, h: 1024, draw(c, w, h) {
      // colonna destra del distributore: logo illuminato, pulsantiera, display, fessure
      bg(c, w, h, '#b9141c');
      const g = c.createLinearGradient(0, 0, 0, h * 0.42);
      g.addColorStop(0, '#fff6f0');
      g.addColorStop(1, '#ffd9c8');
      c.fillStyle = g;
      rr(c, 18, 24, w - 36, h * 0.4, 18);
      c.fill();
      c.fillStyle = '#e01b24';
      rr(c, 30, 36, w - 60, h * 0.4 - 24, 12);
      c.fill();
      swoosh(c, w, h * 0.3, 40, 26, '#ffffff');
      text(c, 'Moca Mola', w / 2, h * 0.17, `italic bold 72px ${SCRIPT}`, '#fff', { rot: -Math.PI / 2, stroke: '#fff', sw: 4 });
      // display
      c.fillStyle = '#101418';
      rr(c, 34, h * 0.45, w - 68, 60, 8);
      c.fill();
      text(c, '€ 0,00', w / 2, h * 0.45 + 31, `bold 36px ${'Menlo, monospace'}`, '#7dff9b');
      // pulsanti con prezzo
      for (let i = 0; i < 6; i++) {
        const y = h * 0.53 + i * 52;
        c.fillStyle = '#7a0d12';
        rr(c, 30, y, w - 60, 42, 10);
        c.fill();
        c.fillStyle = i === 2 ? '#ffe680' : '#ffd0c0';
        rr(c, 38, y + 6, 30, 30, 15);
        c.fill();
        text(c, ['1,50', '1,50', '1,80', '2,00', '1,20', 'ESAURITO'][i], w / 2 + 24, y + 22, `bold 26px ${SANS}`, '#fff', { maxW: w - 120 });
      }
      text(c, 'INSERIRE MONETE', w / 2, h * 0.86, `bold 20px ${BLACK}`, '#ffd7d0', { maxW: w - 40 });
      grime(c, w, h, 21, 12);
      scratches(c, w, h, 22, 30);
    },
  },
  {
    key: 'vend_head', w: 512, h: 128, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#ff5a4e'], [0.5, '#ff2a22'], [1, '#d11119']]));
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.fillRect(-8, 6, w + 16, 14);
      mocaLogo(c, w * 0.4, h * 0.55, 86, '#fff');
      text(c, 'Gusta il freddo!', w * 0.83, h * 0.62, `italic bold 22px ${ROUND}`, '#fff2b0', { maxW: 160 });
    },
  },
  {
    key: 'vend_side', w: 256, h: 512, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#e3242b'], [1, '#b8131b']]));
      c.save();
      c.translate(w / 2, h / 2);
      c.rotate(-Math.PI / 2);
      c.translate(-h / 2, -w / 2);
      swoosh(c, h, w * 0.68, 50, 26);
      mocaLogo(c, h / 2, w * 0.4, 96, '#fff', h * 0.85);
      c.restore();
      grime(c, w, h, 31, 14, 'rgba(60,30,20,', 0.2);
      scratches(c, w, h, 32, 40);
    },
  },
  {
    key: 'pizza', w: 512, h: 512, draw(c, w, h) {
      bg(c, w, h, '#cfa46c');
      // stampa a due colori tipica dei cartoni
      c.strokeStyle = '#b3241d';
      c.lineWidth = 10;
      rr(c, 22, 22, w - 44, h - 44, 30);
      c.stroke();
      c.lineWidth = 3;
      rr(c, 38, 38, w - 76, h - 76, 22);
      c.stroke();
      // tricolore
      c.fillStyle = '#2e8b3e';
      c.fillRect(w * 0.3, h * 0.84, w * 0.13, 16);
      c.fillStyle = '#f4ead2';
      c.fillRect(w * 0.43, h * 0.84, w * 0.14, 16);
      c.fillStyle = '#b3241d';
      c.fillRect(w * 0.57, h * 0.84, w * 0.13, 16);
      // il pizzaiolo
      const cx = w / 2, cy = h * 0.47;
      c.fillStyle = '#f4ead2';
      c.beginPath();
      c.arc(cx, cy, 92, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#b3241d';
      c.lineWidth = 6;
      c.stroke();
      c.fillStyle = '#ffffff'; // cappello
      c.beginPath();
      c.ellipse(cx, cy - 62, 58, 30, 0, 0, Math.PI * 2);
      c.ellipse(cx - 34, cy - 74, 30, 26, 0, 0, Math.PI * 2);
      c.ellipse(cx + 34, cy - 74, 30, 26, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#b3241d';
      c.lineWidth = 4;
      c.stroke();
      c.fillStyle = '#b3241d';
      c.beginPath();
      c.arc(cx - 26, cy + 2, 7, 0, Math.PI * 2);
      c.arc(cx + 26, cy + 2, 7, 0, Math.PI * 2);
      c.fill();
      c.beginPath(); // baffi
      c.moveTo(cx, cy + 22);
      c.bezierCurveTo(cx - 30, cy + 10, cx - 60, cy + 30, cx - 62, cy + 44);
      c.bezierCurveTo(cx - 40, cy + 36, cx - 20, cy + 44, cx, cy + 34);
      c.bezierCurveTo(cx + 20, cy + 44, cx + 40, cy + 36, cx + 62, cy + 44);
      c.bezierCurveTo(cx + 60, cy + 30, cx + 30, cy + 10, cx, cy + 22);
      c.fill();
      c.lineWidth = 5;
      c.beginPath(); // sorriso
      c.arc(cx, cy + 46, 18, 0.2, Math.PI - 0.2);
      c.stroke();
      arcText(c, 'PIZZA BELLA', cx, cy, 128, -Math.PI / 2, `900 54px ${BLACK}`, '#b3241d', 1.05);
      text(c, 'CALDA E BUONA!', cx, h * 0.77, `bold 34px ${ROUND}`, '#2e6b34');
      // macchie d'unto
      grime(c, w, h, 3, 9, 'rgba(120,70,20,', 0.35);
    },
  },
  {
    key: 'mcd_sign', w: 512, h: 384, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#ee2a24'], [1, '#c8141a']]));
      c.fillStyle = 'rgba(255,255,255,0.18)';
      rr(c, 14, 14, w - 28, h - 28, 26);
      c.fill();
      c.fillStyle = '#d81d1f';
      rr(c, 22, 22, w - 44, h - 44, 22);
      c.fill();
      arches(c, w / 2, h * 0.62, w * 0.62, h * 0.45);
      text(c, 'McDonaldo', w / 2, h * 0.79, `900 60px ${BLACK}`, '#ffffff', { maxW: w * 0.8 });
      text(c, 'APERTO 24H · DAL 1955 CIRCA', w / 2, h * 0.9, `bold 18px ${SANS}`, '#ffd34d', { maxW: w * 0.8 });
      grime(c, w, h, 41, 20, 'rgba(40,20,10,', 0.25);
      scratches(c, w, h, 42, 30);
    },
  },
  {
    key: 'micro_door', w: 384, h: 256, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#e9ecef'], [1, '#c9ced4']]));
      // finestra con griglia e riflesso
      c.fillStyle = '#1b2026';
      rr(c, 30, 28, w - 90, h - 56, 18);
      c.fill();
      c.save();
      rr(c, 30, 28, w - 90, h - 56, 18);
      c.clip();
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#3a4652');
      g.addColorStop(0.5, '#151a20');
      g.addColorStop(1, '#262f38');
      c.fillStyle = g;
      c.fillRect(30, 28, w - 90, h - 56);
      c.fillStyle = 'rgba(0,0,0,0.35)';
      for (let x = 30; x < w - 60; x += 7) for (let y = 28; y < h - 28; y += 7) c.fillRect(x, y, 3, 3);
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.beginPath();
      c.moveTo(60, 28);
      c.lineTo(130, 28);
      c.lineTo(70, h - 28);
      c.lineTo(20, h - 28);
      c.fill();
      c.restore();
      text(c, 'Whirlpaul', 40, h - 12, `italic bold 16px ${ROUND}`, '#5a6470', { align: 'left' });
      grime(c, w, h, 51, 10, 'rgba(90,60,30,', 0.25);
    },
  },
  {
    key: 'micro_panel', w: 128, h: 256, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#2b3036'], [1, '#1d2125']]));
      c.fillStyle = '#0b0e10';
      rr(c, 14, 16, w - 28, 44, 6);
      c.fill();
      text(c, '12:00', w / 2, 39, `bold 28px Menlo, monospace`, '#5dff8a');
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++) {
          c.fillStyle = '#3d444c';
          rr(c, 14 + j * 34, 74 + i * 30, 28, 22, 5);
          c.fill();
          text(c, String(1 + i * 3 + j).slice(-1), 28 + j * 34, 86 + i * 30, `bold 13px ${SANS}`, '#c9d1d9');
        }
      c.fillStyle = '#3f8f5a';
      rr(c, 14, 200, w - 28, 34, 8);
      c.fill();
      text(c, 'START', w / 2, 217, `bold 16px ${BLACK}`, '#fff');
      text(c, 'Whirlpaul', w / 2, h - 8, `italic bold 13px ${ROUND}`, '#aab3bc');
    },
  },
  {
    key: 'moca_can', w: 512, h: 256, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#f0262d'], [0.5, '#e0161e'], [1, '#c20f17']]));
      swoosh(c, w, h * 0.68, 26, 14);
      mocaLogo(c, w * 0.25, h * 0.42, 88, '#fff', w * 0.44);
      mocaLogo(c, w * 0.75, h * 0.42, 88, '#fff', w * 0.44);
      text(c, 'GUSTO ORIGINALE', w * 0.25, h * 0.86, `bold 16px ${SANS}`, '#fff');
      text(c, '33 cl', w * 0.75, h * 0.86, `bold 16px ${SANS}`, '#fff');
      scratches(c, w, h, 61, 20);
    },
  },
  {
    key: 'redbue_can', w: 512, h: 256, draw(c, w, h) {
      // quadri blu e argento a metà, due buoi che caricano un sole giallo
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? '#1c2e6e' : '#c8cdd6';
        c.fillRect(i * (w / 8) - (i === 0 ? 8 : 0), -8, w / 8 + (i === 0 || i === 7 ? 8 : 0), h + 16);
      }
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 4; j++) {
          c.fillStyle = (i + j) % 2 ? 'rgba(28,46,110,0.95)' : 'rgba(200,205,214,0.95)';
          c.fillRect(i * (w / 8), j * (h / 4), w / 8, h / 4);
        }
      for (const cx of [w * 0.25, w * 0.75]) {
        c.fillStyle = 'rgba(255,255,255,0.92)';
        rr(c, cx - 110, h * 0.12, 220, h * 0.76, 20);
        c.fill();
        c.fillStyle = '#ffcc00';
        c.beginPath();
        c.arc(cx, h * 0.38, 30, 0, Math.PI * 2);
        c.fill();
        bull(c, cx - 50, h * 0.42, 0.95, 1, '#d6202a');
        bull(c, cx + 50, h * 0.42, 0.95, -1, '#d6202a');
        text(c, 'Red Bue', cx, h * 0.72, `900 40px ${BLACK}`, '#d6202a', { maxW: 190 });
        text(c, 'ENERGY DRINK (FORSE)', cx, h * 0.83, `bold 12px ${SANS}`, '#1c2e6e', { maxW: 190 });
      }
      scratches(c, w, h, 71, 24);
    },
  },
  {
    key: 'mcd_cup', w: 512, h: 256, draw(c, w, h) {
      bg(c, w, h, '#da1f26');
      c.fillStyle = '#ffffff';
      for (let i = 0; i < 2; i++) {
        c.fillRect(-8, h * (0.08 + i * 0.84) - 4, w + 16, 8);
      }
      for (const cx of [w * 0.25, w * 0.75]) {
        arches(c, cx, h * 0.6, 150, 100);
        text(c, 'McDonaldo', cx, h * 0.77, `900 26px ${BLACK}`, '#fff');
      }
      c.fillStyle = '#ffc72c';
      for (const cx of [0, w * 0.5]) {
        c.beginPath();
        c.arc(cx, h * 0.5, 18, 0, Math.PI * 2);
        c.fill();
      }
      grime(c, w, h, 81, 8, 'rgba(60,30,10,', 0.2);
    },
  },
  {
    key: 'prongles', w: 512, h: 384, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#e62129'], [1, '#c4151c']]));
      for (const cx of [w * 0.25, w * 0.75]) {
        const cy = h * 0.36;
        // faccia col baffone
        c.fillStyle = '#f7e1c2';
        c.beginPath();
        c.ellipse(cx, cy, 60, 74, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#1a1a1a'; // capelli con la riga
        c.beginPath();
        c.ellipse(cx - 8, cy - 52, 58, 30, -0.1, Math.PI, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.ellipse(cx + 22, cy - 56, 36, 22, 0.2, Math.PI * 1.05, Math.PI * 2.1);
        c.fill();
        c.lineWidth = 8;
        c.strokeStyle = '#1a1a1a';
        c.lineCap = 'round';
        c.beginPath(); // sopracciglia
        c.moveTo(cx - 34, cy - 18);
        c.quadraticCurveTo(cx - 20, cy - 30, cx - 8, cy - 20);
        c.moveTo(cx + 8, cy - 20);
        c.quadraticCurveTo(cx + 20, cy - 30, cx + 34, cy - 18);
        c.stroke();
        c.fillStyle = '#1a1a1a';
        c.beginPath();
        c.arc(cx - 20, cy - 4, 6, 0, Math.PI * 2);
        c.arc(cx + 20, cy - 4, 6, 0, Math.PI * 2);
        c.fill();
        c.beginPath(); // baffi a manubrio
        c.moveTo(cx, cy + 16);
        c.bezierCurveTo(cx - 30, cy + 4, cx - 70, cy + 16, cx - 82, cy + 6);
        c.bezierCurveTo(cx - 86, cy + 30, cx - 40, cy + 44, cx, cy + 32);
        c.bezierCurveTo(cx + 40, cy + 44, cx + 86, cy + 30, cx + 82, cy + 6);
        c.bezierCurveTo(cx + 70, cy + 16, cx + 30, cy + 4, cx, cy + 16);
        c.fill();
        c.fillStyle = '#ffffff'; // farfallino
        c.beginPath();
        c.moveTo(cx, cy + 80);
        c.lineTo(cx - 30, cy + 66);
        c.lineTo(cx - 30, cy + 96);
        c.closePath();
        c.moveTo(cx, cy + 80);
        c.lineTo(cx + 30, cy + 66);
        c.lineTo(cx + 30, cy + 96);
        c.closePath();
        c.fill();
        text(c, 'Prongles', cx, h * 0.76, `900 54px ${BLACK}`, '#ffffff', { maxW: w * 0.44, stroke: '#7a0c10', sw: 6 });
        c.fillStyle = '#ffd200';
        rr(c, cx - 80, h * 0.86, 160, 30, 15);
        c.fill();
        text(c, 'ORIGINALE', cx, h * 0.86 + 15, `bold 20px ${BLACK}`, '#c4151c');
      }
      scratches(c, w, h, 91, 16);
    },
  },
  {
    key: 'loys', w: 320, h: 400, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#ffd83a'], [1, '#f6b900']]));
      // raggi del sole
      c.save();
      c.translate(w / 2, h * 0.36);
      c.fillStyle = 'rgba(255,240,150,0.7)';
      for (let i = 0; i < 16; i++) {
        c.rotate(Math.PI / 8);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(-14, -170);
        c.lineTo(14, -170);
        c.fill();
      }
      c.restore();
      c.fillStyle = '#ffe873';
      c.beginPath();
      c.arc(w / 2, h * 0.36, 88, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#e3141f'; // nastro rosso
      c.beginPath();
      c.moveTo(18, h * 0.3);
      c.quadraticCurveTo(w / 2, h * 0.24, w - 18, h * 0.3);
      c.lineTo(w - 18, h * 0.44);
      c.quadraticCurveTo(w / 2, h * 0.38, 18, h * 0.44);
      c.fill();
      text(c, "Loy's", w / 2, h * 0.355, `italic 900 76px ${BLACK}`, '#fff', { maxW: w * 0.8 });
      for (let i = 0; i < 9; i++) chip(c, 70 + (i % 3) * 90 + (i > 5 ? 20 : 0), h * 0.64 + Math.floor(i / 3) * 34, 40, i * 0.9);
      c.fillStyle = '#e3141f';
      rr(c, w * 0.2, h * 0.88, w * 0.6, 32, 16);
      c.fill();
      text(c, 'CLASSICHE', w / 2, h * 0.88 + 16, `bold 22px ${BLACK}`, '#fff');
    },
  },
  {
    key: 'nutolla', w: 512, h: 192, draw(c, w, h) {
      bg(c, w, h, '#ffffff');
      for (const cx of [w * 0.25, w * 0.75]) {
        c.save();
        c.font = `900 66px ${ROUND}`;
        c.textBaseline = 'middle';
        const a = c.measureText('n').width, b = c.measureText('utolla').width;
        const x0 = cx - (a + b) / 2;
        c.fillStyle = '#111';
        c.fillText('n', x0, h * 0.36);
        c.fillStyle = '#e2241b';
        c.fillText('utolla', x0 + a, h * 0.36);
        c.restore();
        // fetta di pane, nocciole, bicchiere di latte
        c.fillStyle = '#e8b56a';
        rr(c, cx - 70, h * 0.58, 80, 56, 14);
        c.fill();
        c.fillStyle = '#5b2f17';
        rr(c, cx - 62, h * 0.62, 64, 44, 10);
        c.fill();
        c.fillStyle = '#a5672f';
        c.beginPath();
        c.arc(cx + 34, h * 0.78, 13, 0, Math.PI * 2);
        c.arc(cx + 58, h * 0.74, 12, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#eef3f8';
        rr(c, cx + 76, h * 0.5, 30, 70, 6);
        c.fill();
      }
      grime(c, w, h, 101, 8, 'rgba(90,45,20,', 0.25);
    },
  },
  {
    key: 'amazzone', w: 512, h: 256, draw(c, w, h) {
      bg(c, w, h, '#c79a62');
      text(c, 'amazzone', w / 2, h * 0.42, `900 96px ${ROUND}`, '#1b1b1b', { maxW: w * 0.86 });
      // freccia-sorriso
      c.strokeStyle = '#f08c00';
      c.lineWidth = 14;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(w * 0.18, h * 0.62);
      c.quadraticCurveTo(w * 0.5, h * 0.82, w * 0.8, h * 0.62);
      c.stroke();
      c.fillStyle = '#f08c00';
      c.beginPath();
      c.moveTo(w * 0.84, h * 0.58);
      c.lineTo(w * 0.76, h * 0.56);
      c.lineTo(w * 0.8, h * 0.7);
      c.fill();
      text(c, 'consegna prima di ieri', w / 2, h * 0.88, `bold 22px ${SANS}`, '#3b2b1a');
    },
  },
  {
    key: 'amz_tape', w: 256, h: 64, draw(c, w, h) {
      bg(c, w, h, '#e6d6b0');
      for (let i = 0; i < 2; i++) {
        text(c, 'amazzone', w * (0.25 + i * 0.5), h * 0.42, `900 30px ${ROUND}`, '#232f3e', { maxW: w * 0.44 });
        c.strokeStyle = '#f08c00';
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(w * (0.1 + i * 0.5), h * 0.72);
        c.quadraticCurveTo(w * (0.25 + i * 0.5), h * 0.86, w * (0.4 + i * 0.5), h * 0.72);
        c.stroke();
      }
    },
  },
  {
    key: 'ship_label', w: 192, h: 256, draw(c, w, h) {
      bg(c, w, h, '#fbfbf7');
      c.fillStyle = '#111';
      c.fillRect(12, 12, w - 24, 36);
      text(c, 'PRIME', w / 2, 30, `900 26px ${BLACK}`, '#fff');
      for (let i = 0; i < 5; i++) {
        c.fillStyle = '#444';
        c.fillRect(14, 62 + i * 14, 40 + ((i * 47) % 110), 6);
      }
      barcode(c, 12, 140, w - 24, 64, 7);
      text(c, 'B-42', w - 16, h - 22, `900 30px ${BLACK}`, '#111', { align: 'right' });
    },
  },
  {
    key: 'naik', w: 256, h: 128, draw(c, w, h) {
      bg(c, w, h, '#f5f5f2');
      // il "tick" Naik: un fulmine-spunta, non uno swoosh
      c.fillStyle = '#e8352a';
      c.beginPath();
      c.moveTo(w * 0.08, h * 0.5);
      c.lineTo(w * 0.3, h * 0.74);
      c.lineTo(w * 0.95, h * 0.2);
      c.lineTo(w * 0.34, h * 0.56);
      c.lineTo(w * 0.18, h * 0.4);
      c.closePath();
      c.fill();
      text(c, 'NAIK', w * 0.72, h * 0.8, `italic 900 26px ${BLACK}`, '#222');
      grime(c, w, h, 121, 10, 'rgba(80,60,40,', 0.25);
    },
  },
  {
    key: 'pirello', w: 512, h: 512, draw(c, w, h) {
      // fianco della gomma: scritte in rilievo lungo il cerchio (ring con uv planari)
      bg(c, w, h, '#2b2c30');
      const cx = w / 2, cy = h / 2;
      c.strokeStyle = '#3a3b40';
      c.lineWidth = 3;
      for (const r of [0.66, 0.9]) {
        c.beginPath();
        c.arc(cx, cy, (r * w) / 2, 0, Math.PI * 2);
        c.stroke();
      }
      arcText(c, 'PIRELLO', cx, cy, w * 0.39, -Math.PI / 2, `italic 900 64px ${BLACK}`, '#e6e3da', 1.05);
      arcText(c, 'P ZERO-ISH', cx, cy, w * 0.39, Math.PI / 2, `900 40px ${BLACK}`, '#e6c94a', 1.05, true);
      arcText(c, '205/55 R16 91V', cx, cy, w * 0.39, 0, `bold 26px ${SANS}`, '#9a9ca3', 1.0);
      arcText(c, 'TUBELESS', cx, cy, w * 0.39, Math.PI, `bold 26px ${SANS}`, '#9a9ca3', 1.0, true);
      grime(c, w, h, 131, 20, 'rgba(140,110,70,', 0.25);
    },
  },
  {
    key: 'perone', w: 512, h: 128, draw(c, w, h) {
      bg(c, w, h, '#1d3f8f');
      c.fillStyle = '#d7262e';
      c.fillRect(-8, h * 0.72, w + 16, h * 0.14);
      c.fillStyle = '#f2f2f2';
      c.fillRect(-8, h * 0.66, w + 16, 6);
      text(c, 'PERONE', w / 2, h * 0.38, `900 70px ${BLACK}`, '#ffffff', { maxW: w * 0.8 });
      text(c, 'BIRRA DAL 1946 · PIÙ O MENO', w / 2, h * 0.79, `bold 13px ${SANS}`, '#fff');
      scratches(c, w, h, 141, 18);
    },
  },
  {
    key: 'perone_bottle', w: 256, h: 96, draw(c, w, h) {
      bg(c, w, h, '#f4f1e6');
      c.fillStyle = '#1d3f8f';
      c.beginPath();
      c.ellipse(w * 0.25, h / 2, 54, 36, 0, 0, Math.PI * 2);
      c.ellipse(w * 0.75, h / 2, 54, 36, 0, 0, Math.PI * 2);
      c.fill();
      text(c, 'Perone', w * 0.25, h / 2, `italic 900 26px ${BLACK}`, '#fff');
      text(c, 'Perone', w * 0.75, h / 2, `italic 900 26px ${BLACK}`, '#fff');
      c.fillStyle = '#d7262e';
      c.fillRect(-8, h - 14, w + 16, 8);
    },
  },
  {
    key: 'lame', w: 256, h: 64, draw(c, w, h) {
      bg(c, w, h, '#1fbf5b');
      text(c, 'LAME', w * 0.42, h * 0.52, `italic 900 46px ${BLACK}`, '#ffffff');
      c.fillStyle = '#ffffff';
      c.beginPath(); // fulmine
      c.moveTo(w * 0.78, h * 0.12);
      c.lineTo(w * 0.7, h * 0.56);
      c.lineTo(w * 0.78, h * 0.56);
      c.lineTo(w * 0.73, h * 0.9);
      c.lineTo(w * 0.88, h * 0.4);
      c.lineTo(w * 0.8, h * 0.4);
      c.closePath();
      c.fill();
    },
  },
  {
    key: 'lame_qr', w: 96, h: 96, draw(c, w, h) {
      bg(c, w, h, '#ffffff');
      qr(c, 10, 10, w - 20, 9);
    },
  },
  {
    key: 'smog', w: 256, h: 96, draw(c, w, h) {
      // stemma cromato
      bg(c, w, h, vgrad(c, h, [[0, '#f4f6f8'], [0.45, '#a9b0b8'], [0.55, '#7e868f'], [1, '#e4e8ec']]));
      text(c, 'Smog', w / 2, h * 0.52, `italic bold 80px ${SCRIPT}`, '#1f2a36', { stroke: '#1f2a36', sw: 3 });
    },
  },
  {
    key: 'candi_panel', w: 512, h: 128, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#fafbfc'], [1, '#e1e5ea']]));
      text(c, 'Candi', w * 0.17, h * 0.5, `italic bold 64px ${SCRIPT}`, '#1f5fb4', { stroke: '#1f5fb4', sw: 2 });
      // tacche del programmatore (la manopola è geometria, al centro di x 0.72)
      const cx = w * 0.72, cy = h * 0.5;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        c.fillStyle = i % 4 ? '#8a94a0' : '#1f5fb4';
        c.beginPath();
        c.arc(cx + Math.cos(a) * 50, cy + Math.sin(a) * 50, i % 4 ? 3 : 5, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#111820';
      rr(c, w * 0.38, h * 0.3, 90, 50, 8);
      c.fill();
      text(c, '0:45', w * 0.38 + 45, h * 0.3 + 26, 'bold 30px Menlo, monospace', '#ff8a3d');
      for (let i = 0; i < 3; i++) {
        c.fillStyle = '#c6ccd3';
        rr(c, w * 0.86, h * 0.18 + i * 30, 50, 20, 8);
        c.fill();
      }
      grime(c, w, h, 151, 10, 'rgba(90,70,40,', 0.2);
    },
  },
  {
    key: 'drum', w: 256, h: 256, draw(c, w, h) {
      bg(c, w, h, '#20262c');
      const cx = w / 2, cy = h / 2;
      const g = c.createRadialGradient(cx, cy, 10, cx, cy, w / 2);
      g.addColorStop(0, '#6d7883');
      g.addColorStop(1, '#2c333a');
      c.fillStyle = g;
      c.beginPath();
      c.arc(cx, cy, w / 2 - 4, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#161a1e';
      for (let r = 20; r < w / 2 - 10; r += 16)
        for (let i = 0, n = Math.floor((r * 6.28) / 16); i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          c.beginPath();
          c.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3, 0, Math.PI * 2);
          c.fill();
        }
      // un calzino dimenticato
      c.fillStyle = '#e0584a';
      rr(c, cx - 20, cy + 30, 70, 26, 12);
      c.fill();
    },
  },
  {
    key: 'tv_screen', w: 512, h: 288, draw(c, w, h) {
      const g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#2a3542');
      g.addColorStop(0.45, '#0d1218');
      g.addColorStop(1, '#1a2430');
      bg(c, w, h, g);
      // riflesso diagonale
      c.fillStyle = 'rgba(200,230,255,0.13)';
      c.beginPath();
      c.moveTo(w * 0.12, 0);
      c.lineTo(w * 0.34, 0);
      c.lineTo(w * 0.16, h);
      c.lineTo(-8, h);
      c.fill();
      c.fillStyle = 'rgba(200,230,255,0.07)';
      c.beginPath();
      c.moveTo(w * 0.4, 0);
      c.lineTo(w * 0.46, 0);
      c.lineTo(w * 0.28, h);
      c.lineTo(w * 0.22, h);
      c.fill();
      // crepa a stella
      const r = rnd(13);
      const px = w * 0.66, py = h * 0.42;
      c.strokeStyle = 'rgba(230,240,255,0.75)';
      c.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        let a = r() * Math.PI * 2, x = px, y = py;
        c.lineWidth = 1 + r() * 2;
        c.beginPath();
        c.moveTo(x, y);
        for (let k = 0; k < 5; k++) {
          a += (r() - 0.5) * 0.7;
          const l = 15 + r() * 45;
          x += Math.cos(a) * l;
          y += Math.sin(a) * l;
          c.lineTo(x, y);
        }
        c.stroke();
      }
      c.lineWidth = 1;
      for (const rad of [16, 34]) {
        c.beginPath();
        for (let i = 0; i <= 10; i++) {
          const a = (i / 10) * Math.PI * 2, q = rad * (0.8 + r() * 0.4);
          c.lineTo(px + Math.cos(a) * q, py + Math.sin(a) * q);
        }
        c.stroke();
      }
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.beginPath();
      c.arc(px, py, 5, 0, Math.PI * 2);
      c.fill();
    },
  },
  {
    key: 'tv_logo', w: 256, h: 32, draw(c, w, h) {
      bg(c, w, h, '#17191c');
      text(c, 'SAMSANG', w / 2, h / 2 + 1, `900 20px ${BLACK}`, '#c7ccd3', { maxW: w * 0.6 });
    },
  },
  {
    key: 'ikae', w: 128, h: 192, draw(c, w, h) {
      bg(c, w, h, '#f7f5ee');
      c.fillStyle = '#0058a3';
      c.fillRect(10, 10, w - 20, 64);
      c.fillStyle = '#ffdb00';
      c.beginPath();
      c.ellipse(w / 2, 42, 50, 22, 0, 0, Math.PI * 2);
      c.fill();
      text(c, 'IKAE', w / 2, 43, `900 30px ${BLACK}`, '#0058a3');
      text(c, 'KLAPPÅN', w / 2, 92, `bold 18px ${SANS}`, '#222');
      for (let i = 0; i < 4; i++) {
        c.fillStyle = '#777';
        c.fillRect(14, 108 + i * 10, 50 + ((i * 31) % 50), 4);
      }
      barcode(c, 12, 150, w - 24, 32, 3);
    },
  },
  {
    key: 'fiot_badge', w: 128, h: 64, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#e6eaee'], [0.5, '#9aa3ad'], [1, '#d8dde2']]));
      c.fillStyle = '#1b3f8f';
      rr(c, 6, 6, w - 12, h - 12, 10);
      c.fill();
      for (let i = 0; i < 4; i++) {
        c.fillStyle = '#c9d2dc';
        c.save();
        c.translate(22 + i * 26, h / 2);
        c.transform(1, 0, -0.35, 1, 0, 0);
        c.fillRect(-8, -18, 16, 36);
        c.restore();
        text(c, 'FIOT'[i], 22 + i * 26, h / 2 + 1, `900 22px ${BLACK}`, '#1b3f8f');
      }
    },
  },
  {
    key: 'plate', w: 256, h: 56, draw(c, w, h) {
      bg(c, w, h, '#f7f7f2');
      c.fillStyle = '#1f4fbf';
      c.fillRect(-8, -8, 34, h + 16);
      c.fillRect(w - 26, -8, 34, h + 16);
      text(c, 'I', 13, h * 0.72, `bold 16px ${SANS}`, '#fff');
      c.fillStyle = '#ffd200';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        c.fillRect(13 + Math.cos(a) * 8 - 1, h * 0.3 + Math.sin(a) * 8 - 1, 2.5, 2.5);
      }
      text(c, 'TR 4SH ME', w / 2, h / 2 + 2, `bold 34px ${'"DIN Alternate", "Arial Narrow", Arial, sans-serif'}`, '#111', { maxW: w - 70 });
      c.strokeStyle = '#333';
      c.lineWidth = 2;
      c.strokeRect(1, 1, w - 2, h - 2);
      grime(c, w, h, 161, 6, 'rgba(80,60,30,', 0.3);
    },
  },
  {
    key: 'pando', w: 256, h: 48, draw(c, w, h) {
      bg(c, w, h, '#3c3f44');
      text(c, 'PANDO 4x4-ISH', w / 2, h / 2 + 1, `italic 900 28px ${BLACK}`, '#eef0f2', { maxW: w - 20 });
    },
  },
  {
    key: 'marsk_door', w: 384, h: 384, draw(c, w, h) {
      bg(c, w, h, '#4fa6cf');
      text(c, 'MRSU 451207 3', w * 0.5, h * 0.12, `bold 34px ${SANS}`, '#fff');
      text(c, '45G1', w * 0.5, h * 0.22, `bold 30px ${SANS}`, '#fff');
      for (let i = 0; i < 5; i++) {
        c.fillStyle = '#fff';
        c.fillRect(w * 0.1, h * 0.34 + i * 18, w * (0.3 + ((i * 17) % 30) / 100), 6);
      }
      c.fillStyle = '#f2c300';
      c.beginPath();
      c.moveTo(w * 0.75, h * 0.62);
      c.lineTo(w * 0.88, h * 0.84);
      c.lineTo(w * 0.62, h * 0.84);
      c.fill();
      text(c, '!', w * 0.75, h * 0.77, `900 34px ${BLACK}`, '#111');
      c.fillStyle = '#fff';
      rr(c, w * 0.12, h * 0.66, w * 0.34, h * 0.2, 6);
      c.fill();
      text(c, 'MARSK', w * 0.29, h * 0.76, `900 30px ${BLACK}`, '#4fa6cf');
      grime(c, w, h, 171, 16, 'rgba(120,70,30,', 0.25);
    },
  },
  {
    key: 'dhm_back', w: 384, h: 384, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#ffd21a'], [1, '#f2b900']]));
      c.fillStyle = '#d40511';
      c.fillRect(-8, h * 0.7, w + 16, h * 0.12);
      text(c, 'DHM', w / 2, h * 0.42, `italic 900 120px ${BLACK}`, '#d40511', { skew: -0.25 });
      c.fillStyle = '#222';
      c.fillRect(w / 2 - 2, -8, 4, h + 16);
      grime(c, w, h, 181, 16, 'rgba(90,60,20,', 0.25);
    },
  },
  {
    key: 'cassonetto', w: 512, h: 160, draw(c, w, h) {
      bg(c, w, h, '#2f7a3f');
      grime(c, w, h, 191, 20, 'rgba(30,30,20,', 0.3);
      // RIFIUTI a stencil (lettere con i ponti)
      c.save();
      c.font = `${h * 0.5}px ${IMPACT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#f1f1e8';
      c.fillText('RIFIUTI', w * 0.6, h * 0.42);
      c.fillStyle = '#2f7a3f';
      c.fillRect(w * 0.2, h * 0.39, w * 0.8, h * 0.05);
      c.restore();
      text(c, 'COMUNE DI TRASHVILLE · NON ABBANDONARE INGOMBRANTI', w * 0.6, h * 0.82, `bold 17px ${SANS}`, '#e6eadf', { maxW: w * 0.75 });
      // stemma
      c.fillStyle = '#f1f1e8';
      c.beginPath();
      c.moveTo(w * 0.07, h * 0.2);
      c.lineTo(w * 0.19, h * 0.2);
      c.lineTo(w * 0.19, h * 0.55);
      c.quadraticCurveTo(w * 0.13, h * 0.8, w * 0.07, h * 0.55);
      c.closePath();
      c.fill();
      c.fillStyle = '#c8322d';
      c.fillRect(w * 0.115, h * 0.24, w * 0.03, h * 0.42);
      c.fillRect(w * 0.085, h * 0.36, w * 0.09, h * 0.07);
      scratches(c, w, h, 192, 30);
    },
  },
  {
    key: 'santanza', w: 512, h: 128, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#d5ecfb'], [1, '#a9d3f2']]));
      for (const cx of [w * 0.25, w * 0.75]) {
        c.fillStyle = '#f6b7cd';
        c.beginPath(); // montagne rosa
        c.moveTo(cx - 120, h);
        c.lineTo(cx - 60, h * 0.45);
        c.lineTo(cx - 20, h * 0.75);
        c.lineTo(cx + 40, h * 0.3);
        c.lineTo(cx + 120, h);
        c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath();
        c.moveTo(cx + 40, h * 0.3);
        c.lineTo(cx + 22, h * 0.45);
        c.lineTo(cx + 58, h * 0.45);
        c.fill();
        text(c, "Sant'Anza", cx, h * 0.38, `italic 900 44px ${ROUND}`, '#e0457b', { stroke: '#fff', sw: 6, maxW: 220 });
        text(c, 'ACQUA MINERALE NATURALE', cx, h * 0.84, `bold 13px ${SANS}`, '#2a6fb0');
      }
    },
  },
  {
    key: 'moca_bottle', w: 512, h: 128, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#ee2229'], [1, '#c8131b']]));
      swoosh(c, w, h * 0.72, 14, 8);
      mocaLogo(c, w * 0.25, h * 0.42, 58, '#fff', w * 0.42);
      mocaLogo(c, w * 0.75, h * 0.42, 58, '#fff', w * 0.42);
    },
  },
  // ---------- varietà: ingombranti ----------
  {
    key: 'bianchetti', w: 256, h: 40, draw(c, w, h) {
      bg(c, w, h, '#7fcfbf');
      text(c, 'Bianchetti', w * 0.56, h * 0.54, `italic 900 30px ${BLACK}`, '#1d1f22', { maxW: w * 0.72, skew: -0.1 });
      // aquilotto stilizzato in uno scudetto
      c.fillStyle = '#1d1f22';
      c.beginPath();
      c.moveTo(10, 6);
      c.lineTo(38, 6);
      c.lineTo(38, 24);
      c.quadraticCurveTo(24, 38, 10, 24);
      c.closePath();
      c.fill();
      c.fillStyle = '#7fcfbf';
      c.beginPath();
      c.moveTo(14, 12);
      c.lineTo(24, 20);
      c.lineTo(34, 12);
      c.lineTo(24, 28);
      c.closePath();
      c.fill();
    },
  },
  {
    key: 'materasso', w: 256, h: 512, draw(c, w, h) {
      // trapuntato a rombi con le cuciture, il marchio ricamato, aloni
      bg(c, w, h, '#f1ede3');
      c.strokeStyle = 'rgba(140,150,170,0.55)';
      c.lineWidth = 2;
      c.setLineDash([5, 4]);
      for (let i = -12; i < 24; i++) {
        c.beginPath();
        c.moveTo(i * 40, 0);
        c.lineTo(i * 40 + h * 0.5, h);
        c.stroke();
        c.beginPath();
        c.moveTo(i * 40, 0);
        c.lineTo(i * 40 - h * 0.5, h);
        c.stroke();
      }
      c.setLineDash([]);
      for (let i = -6; i < 12; i++)
        for (let j = 0; j < 14; j++) {
          c.fillStyle = 'rgba(120,130,150,0.35)';
          c.beginPath();
          c.arc(i * 40 + (j % 2) * 20, j * 40, 3, 0, Math.PI * 2);
          c.fill();
        }
      c.strokeStyle = '#6f86a8';
      c.lineWidth = 6;
      c.strokeRect(10, 10, w - 20, h - 20);
      rr(c, w / 2 - 70, 30, 140, 34, 8);
      c.fillStyle = '#6f86a8';
      c.fill();
      text(c, 'Permaflop', w / 2, 48, `italic bold 26px ${SCRIPT}`, '#fff', { maxW: 128 });
      grime(c, w, h, 211, 12, 'rgba(160,130,60,', 0.4);
    },
  },
  {
    key: 'permaflop', w: 128, h: 128, draw(c, w, h) {
      bg(c, w, h, '#fbfaf5');
      text(c, 'Permaflop', w / 2, 20, `italic bold 26px ${SCRIPT}`, '#6f86a8', { maxW: w - 16 });
      text(c, 'NON RIMUOVERE', w / 2, 46, `900 13px ${BLACK}`, '#c0392b');
      text(c, 'QUESTA ETICHETTA', w / 2, 61, `900 11px ${BLACK}`, '#c0392b', { maxW: w - 14 });
      text(c, 'PENA DI LEGGE', w / 2, 76, `bold 11px ${SANS}`, '#333');
      for (let i = 0; i < 3; i++) {
        c.fillStyle = '#999';
        c.fillRect(14, 90 + i * 9, 60 + ((i * 23) % 40), 3);
      }
    },
  },
  {
    key: 'essebunga', w: 256, h: 32, draw(c, w, h) {
      bg(c, w, h, '#1f4fa8');
      text(c, 'essebunga', w * 0.46, h * 0.55, `italic 900 25px ${ROUND}`, '#ffd21a', { maxW: w * 0.72 });
      c.fillStyle = '#e2312d';
      c.beginPath();
      c.arc(w * 0.9, h / 2, 9, 0, Math.PI * 2);
      c.fill();
    },
  },
  {
    key: 'samsorite', w: 128, h: 32, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#e9ecef'], [0.5, '#a7aeb6'], [1, '#d9dde1']]));
      text(c, 'SAMSORITE', w / 2, h / 2 + 1, `900 18px ${BLACK}`, '#1e2a3a', { maxW: w - 12 });
    },
  },
  {
    key: 'stickers', w: 256, h: 256, draw(c, w, h) {
      // quattro adesivi da viaggio, uno per quarto
      bg(c, w, h, '#f5f0e1');
      const q = [[0, 0], [128, 0], [0, 128], [128, 128]];
      // 1: Rimini
      c.save(); c.translate(q[0][0], q[0][1]);
      c.fillStyle = '#2a8fd4'; c.beginPath(); c.arc(64, 64, 58, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffcf3a'; c.beginPath(); c.arc(64, 52, 22, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fff'; c.fillRect(10, 76, 108, 8);
      text(c, 'RIMINI', 64, 100, `900 24px ${BLACK}`, '#fff');
      c.restore();
      // 2: Lourdes (con la bottiglietta)
      c.save(); c.translate(q[1][0], q[1][1]);
      c.fillStyle = '#ffffff'; rr(c, 8, 18, 112, 92, 12); c.fill();
      c.strokeStyle = '#3a63b8'; c.lineWidth = 5; c.stroke();
      text(c, 'LOURDES', 64, 46, `900 22px ${BLACK}`, '#3a63b8');
      text(c, 'souvenir', 64, 78, `italic bold 22px ${SCRIPT}`, '#c0392b');
      c.restore();
      // 3: Bibione
      c.save(); c.translate(q[2][0], q[2][1]);
      c.fillStyle = '#ff7a3d'; rr(c, 6, 26, 116, 76, 38); c.fill();
      text(c, 'BIBIONE', 64, 58, `italic 900 24px ${BLACK}`, '#fff', { maxW: 104 });
      text(c, '★ 1994 ★', 64, 84, `bold 14px ${SANS}`, '#fff');
      c.restore();
      // 4: etichetta bagaglio
      c.save(); c.translate(q[3][0], q[3][1]);
      c.fillStyle = '#ffffff'; c.fillRect(10, 10, 108, 108);
      c.fillStyle = '#0d6b3a'; c.fillRect(10, 10, 108, 26);
      text(c, 'FCO → BGY', 64, 24, `bold 15px ${SANS}`, '#fff');
      text(c, 'PERSO', 64, 60, `900 30px ${BLACK}`, '#c0392b');
      barcode(c, 18, 82, 92, 28, 41);
      c.restore();
      grime(c, w, h, 212, 10, 'rgba(90,70,40,', 0.25);
    },
  },
  {
    key: 'bolfix', w: 512, h: 128, draw(c, w, h) {
      bg(c, w, h, '#f4f2ec');
      c.fillStyle = '#1d4fa0';
      c.fillRect(-8, h * 0.62, w + 16, h * 0.38 + 8);
      for (const cx of [w * 0.25, w * 0.75]) {
        c.fillStyle = '#ff6b1a';
        rr(c, cx - 100, 10, 200, 62, 14);
        c.fill();
        text(c, 'BOLFIX', cx, 43, `italic 900 46px ${BLACK}`, '#fff', { maxW: 180 });
        text(c, 'SMALTO MURALE · VERDE RAMARRO', cx, h * 0.8, `bold 13px ${SANS}`, '#fff', { maxW: 220 });
      }
      // campione di colore
      c.fillStyle = '#2e9c4f';
      c.fillRect(w * 0.47, 14, 28, 52);
      c.fillRect(w * 0.97, 14, 28, 52);
      grime(c, w, h, 213, 12, 'rgba(46,156,79,', 0.6);
    },
  },
  {
    key: 'imetto', w: 128, h: 128, draw(c, w, h) {
      bg(c, w, h, '#f1efe8');
      c.fillStyle = '#2a8fd4';
      c.beginPath();
      c.arc(w / 2, h / 2, 56, 0, Math.PI * 2);
      c.fill();
      text(c, 'imetto', w / 2, h / 2 + 2, `italic 900 30px ${ROUND}`, '#fff', { maxW: 100 });
    },
  },
  {
    key: 'energia', w: 128, h: 192, draw(c, w, h) {
      // etichetta energetica: frecce colorate dalla A alla G, la freccia nera indica… la G
      bg(c, w, h, '#ffffff');
      c.fillStyle = '#1f4fbf';
      c.fillRect(0, 0, w, 22);
      text(c, 'ENERGIA', w / 2, 12, `900 14px ${BLACK}`, '#fff');
      const cols = ['#00a651', '#50b848', '#bed630', '#fff200', '#fdb913', '#f37021', '#ed1c24'];
      for (let i = 0; i < 7; i++) {
        const y = 30 + i * 19, l = 40 + i * 9;
        c.fillStyle = cols[i];
        c.beginPath();
        c.moveTo(8, y);
        c.lineTo(8 + l, y);
        c.lineTo(16 + l, y + 8);
        c.lineTo(8 + l, y + 16);
        c.lineTo(8, y + 16);
        c.fill();
        text(c, 'ABCDEFG'[i], 16, y + 9, `900 13px ${BLACK}`, '#fff');
      }
      c.fillStyle = '#111';
      c.beginPath();
      c.moveTo(w - 6, 144);
      c.lineTo(w - 36, 144);
      c.lineTo(w - 46, 152);
      c.lineTo(w - 36, 160);
      c.lineTo(w - 6, 160);
      c.fill();
      text(c, 'G', w - 20, 153, `900 14px ${BLACK}`, '#fff');
      text(c, '9999 kWh/annum', w / 2, h - 14, `bold 11px ${SANS}`, '#111');
    },
  },
  {
    key: 'bosh', w: 512, h: 64, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#d9dde1'], [0.5, '#b9c0c7'], [1, '#cfd4d9']]));
      c.fillStyle = '#c8102e';
      c.beginPath();
      c.arc(40, h / 2, 22, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(40, h / 2, 13, 0, Math.PI * 2);
      c.moveTo(27, h / 2);
      c.lineTo(53, h / 2);
      c.stroke();
      text(c, 'BOSH', 115, h / 2 + 2, `900 36px ${BLACK}`, '#c8102e');
      // display e tasti
      c.fillStyle = '#111820';
      rr(c, 220, 14, 110, 36, 6);
      c.fill();
      text(c, '0:00', 275, 33, 'bold 24px Menlo, monospace', '#ff5a3d');
      for (let i = 0; i < 4; i++) {
        c.fillStyle = '#8a929b';
        c.beginPath();
        c.arc(360 + i * 38, h / 2, 10, 0, Math.PI * 2);
        c.fill();
      }
    },
  },
  {
    key: 'ikae_manual', w: 192, h: 256, draw(c, w, h) {
      // libretto di montaggio: omino perplesso, punto di domanda, brugola
      bg(c, w, h, '#ffffff');
      text(c, 'PÖX', w / 2, 26, `900 30px ${BLACK}`, '#111');
      c.strokeStyle = '#111';
      c.lineWidth = 3;
      c.lineCap = 'round';
      // omino
      c.beginPath();
      c.arc(70, 90, 16, 0, Math.PI * 2);
      c.moveTo(70, 106);
      c.lineTo(70, 160);
      c.moveTo(70, 120);
      c.lineTo(45, 140);
      c.moveTo(70, 120);
      c.lineTo(98, 112);
      c.moveTo(70, 160);
      c.lineTo(52, 200);
      c.moveTo(70, 160);
      c.lineTo(88, 200);
      c.stroke();
      text(c, '?', 135, 85, `900 60px ${BLACK}`, '#111');
      // pezzi e brugola
      c.strokeRect(110, 150, 60, 30);
      c.beginPath();
      c.moveTo(110, 210);
      c.lineTo(160, 210);
      c.lineTo(160, 228);
      c.stroke();
      text(c, '1x', 140, 240, `bold 16px ${SANS}`, '#111');
      grime(c, w, h, 214, 8, 'rgba(90,70,40,', 0.3);
    },
  },
  {
    key: 'vespina', w: 256, h: 64, draw(c, w, h) {
      bg(c, w, h, '#8fbfd9');
      text(c, 'Vespina', w / 2, h * 0.55, `italic bold 52px ${SCRIPT}`, '#e9edf1', { stroke: '#5a6470', sw: 3, maxW: w - 20 });
    },
  },
  {
    key: 'daikon', w: 256, h: 64, draw(c, w, h) {
      bg(c, w, h, '#eeeeea');
      // ravanello stilizzato
      c.fillStyle = '#ffffff';
      c.strokeStyle = '#2a7fd0';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(30, 38, 12, 20, 0.2, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#3aa655';
      c.beginPath();
      c.ellipse(26, 12, 6, 12, -0.5, 0, Math.PI * 2);
      c.ellipse(38, 12, 6, 12, 0.5, 0, Math.PI * 2);
      c.fill();
      text(c, 'DAIKON', 148, 34, `900 40px ${BLACK}`, '#2a7fd0', { maxW: 180 });
    },
  },
  {
    key: 'piano_keys', w: 512, h: 64, draw(c, w, h) {
      bg(c, w, h, '#f6f2e6');
      const n = 36, kw = w / n;
      c.fillStyle = '#7d776a';
      for (let i = 1; i < n; i++) c.fillRect(i * kw - 1, 0, 2, h);
      grime(c, w, h, 215, 14, 'rgba(120,100,60,', 0.4);
    },
  },
  {
    key: 'fazzoletti', w: 256, h: 48, draw(c, w, h) {
      bg(c, w, h, '#1c1a1c');
      text(c, 'Fazzoletti', w / 2, h / 2 + 2, `italic bold 40px ${SCRIPT}`, '#d8b45a', { maxW: w - 20 });
    },
  },
  {
    key: 'spartito', w: 256, h: 192, draw(c, w, h) {
      bg(c, w, h, '#f4efdf');
      text(c, 'Per Elisa (quasi)', w / 2, 18, `italic bold 16px ${SANS}`, '#222');
      c.strokeStyle = '#333';
      c.lineWidth = 1.2;
      const r = rnd(216);
      for (let s = 0; s < 4; s++) {
        const y0 = 40 + s * 38;
        for (let l = 0; l < 5; l++) {
          c.beginPath();
          c.moveTo(12, y0 + l * 5);
          c.lineTo(w - 12, y0 + l * 5);
          c.stroke();
        }
        for (let k = 0; k < 12; k++) {
          const x = 30 + k * 18, y = y0 + Math.floor(r() * 9) * 2.5;
          c.fillStyle = '#111';
          c.beginPath();
          c.ellipse(x, y, 3.5, 2.6, -0.4, 0, Math.PI * 2);
          c.fill();
          c.fillRect(x + 2.6, y - 14, 1.2, 14);
        }
      }
      grime(c, w, h, 217, 8, 'rgba(120,90,40,', 0.35);
    },
  },
  {
    key: 'piaggiola', w: 256, h: 64, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#eef1f4'], [0.5, '#aab2bb'], [1, '#dfe3e7']]));
      c.fillStyle = '#1b3f8f';
      rr(c, 6, 6, w - 12, h - 12, 26);
      c.fill();
      text(c, 'Piaggiola', w / 2, h / 2 + 2, `italic 900 34px ${BLACK}`, '#eef1f4', { maxW: w - 40 });
    },
  },
  {
    key: 'rivva_deck', w: 256, h: 512, draw(c, w, h) {
      // coperta di mogano a doghe lungo la barca, comenti chiari, una riga centrale
      bg(c, w, h, vgrad(c, h, [[0, '#8a4524'], [0.5, '#9c5430'], [1, '#86411f']]));
      const r = rnd(218);
      for (let i = 0; i < 14; i++) {
        const x = (i / 14) * w;
        c.fillStyle = `rgba(${110 + r() * 50},${50 + r() * 25},${25 + r() * 15},0.5)`;
        c.fillRect(x, 0, w / 14, h);
        c.fillStyle = '#efe6cf';
        c.fillRect(x - 1, 0, 2.2, h);
      }
      c.fillStyle = '#efe6cf';
      c.fillRect(w / 2 - 3, 0, 6, h);
      grime(c, w, h, 219, 18, 'rgba(40,25,10,', 0.35);
      scratches(c, w, h, 220, 20, 'rgba(255,230,200,0.25)');
    },
  },
  {
    key: 'rivva', w: 256, h: 64, draw(c, w, h) {
      bg(c, w, h, '#7a3b1e');
      text(c, 'Rivva', w / 2, h * 0.55, `italic bold 58px ${SCRIPT}`, '#e9edf1', { stroke: '#9aa3ad', sw: 2, maxW: w - 30 });
    },
  },
  {
    key: 'telefono', w: 512, h: 128, draw(c, w, h) {
      bg(c, w, h, '#1d3f8f');
      c.fillStyle = '#ffffff';
      rr(c, 18, 22, 84, 84, 18);
      c.fill();
      // cornetta
      c.fillStyle = '#1d3f8f';
      c.save();
      c.translate(60, 64);
      c.rotate(-0.6);
      rr(c, -30, -8, 60, 16, 8);
      c.fill();
      c.beginPath();
      c.ellipse(-26, 6, 11, 14, 0, 0, Math.PI * 2);
      c.ellipse(26, 6, 11, 14, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      text(c, 'TELEFONO', 300, 56, `900 64px ${BLACK}`, '#ffffff', { maxW: 360 });
      text(c, 'Telecomo · solo monete da 200 lire', 300, 104, `bold 20px ${SANS}`, '#ffd21a', { maxW: 360 });
      grime(c, w, h, 221, 14, 'rgba(20,20,20,', 0.4);
    },
  },
  {
    key: 'crepe', w: 256, h: 384, draw(c, w, h) {
      // vetro sfondato: colore del vetro con la ragnatela di crepe e un buco scuro
      bg(c, w, h, '#8fb3c4');
      const r = rnd(222);
      const px = w * 0.55, py = h * 0.4;
      c.fillStyle = '#3d525c';
      c.beginPath();
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2, q = 26 + r() * 30;
        c.lineTo(px + Math.cos(a) * q, py + Math.sin(a) * q);
      }
      c.fill();
      c.strokeStyle = 'rgba(245,250,255,0.9)';
      c.lineCap = 'round';
      for (let i = 0; i < 16; i++) {
        let a = r() * Math.PI * 2, x = px, y = py;
        c.lineWidth = 1.5 + r() * 2;
        c.beginPath();
        c.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          a += (r() - 0.5) * 0.6;
          const l = 20 + r() * 40;
          x += Math.cos(a) * l;
          y += Math.sin(a) * l;
          c.lineTo(x, y);
        }
        c.stroke();
      }
      for (const rad of [60, 110]) {
        c.beginPath();
        for (let i = 0; i <= 12; i++) {
          const a = (i / 12) * Math.PI * 2, q = rad * (0.8 + r() * 0.4);
          c.lineTo(px + Math.cos(a) * q, py + Math.sin(a) * q);
        }
        c.stroke();
      }
    },
  },
  {
    key: 'phone_face', w: 128, h: 192, draw(c, w, h) {
      bg(c, w, h, '#8a9299');
      c.fillStyle = '#1d3f8f';
      c.fillRect(0, 0, w, 26);
      text(c, 'Telecomo', w / 2, 14, `italic 900 16px ${BLACK}`, '#fff');
      c.fillStyle = '#20302a';
      rr(c, 18, 36, w - 36, 28, 4);
      c.fill();
      text(c, 'GUASTO', w / 2, 51, 'bold 15px Menlo, monospace', '#9ff07a');
      for (let i = 0; i < 12; i++) {
        const x = 30 + (i % 3) * 34, y = 82 + Math.floor(i / 3) * 24;
        c.fillStyle = '#d9dde1';
        rr(c, x - 12, y - 9, 24, 18, 4);
        c.fill();
        text(c, '123456789*0#'[i], x, y + 1, `bold 12px ${SANS}`, '#222');
      }
      c.fillStyle = '#222';
      c.fillRect(w / 2 - 14, h - 14, 28, 4);
    },
  },
  {
    key: 'lambroghino', w: 512, h: 96, draw(c, w, h) {
      bg(c, w, h, '#e8762a');
      // scudetto con la lumaca alla carica
      c.fillStyle = '#111';
      c.beginPath();
      c.moveTo(14, 10);
      c.lineTo(90, 10);
      c.lineTo(90, 56);
      c.quadraticCurveTo(52, 96, 14, 56);
      c.closePath();
      c.fill();
      c.strokeStyle = '#e8b02a';
      c.lineWidth = 4;
      c.stroke();
      c.strokeStyle = '#e8b02a';
      c.lineWidth = 5;
      c.beginPath();
      for (let a = 0; a < 12; a += 0.2) c.lineTo(56 + Math.cos(a) * a * 1.6, 42 + Math.sin(a) * a * 1.6);
      c.stroke();
      c.fillStyle = '#e8b02a';
      c.fillRect(28, 60, 50, 6);
      text(c, 'LAMBROGHINO', 300, 50, `900 58px ${BLACK}`, '#111', { maxW: 380 });
    },
  },
  {
    key: 'bus_dest', w: 384, h: 40, draw(c, w, h) {
      // display a led arancioni
      bg(c, w, h, '#14110e');
      text(c, '27  FUORI SERVIZIO · DA SEMPRE', w / 2, h / 2 + 1, 'bold 22px Menlo, monospace', '#ffa21a', { maxW: w - 16 });
      c.fillStyle = 'rgba(0,0,0,0.35)';
      for (let x = 0; x < w; x += 3) c.fillRect(x, 0, 1, h);
    },
  },
  {
    key: 'iveko', w: 128, h: 32, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#e6eaee'], [0.5, '#9aa3ad'], [1, '#d8dde2']]));
      text(c, 'IVEKO', w / 2, h / 2 + 1, `italic 900 24px ${BLACK}`, '#1b3f8f', { skew: -0.15 });
    },
  },
  {
    key: 'bus_ad', w: 512, h: 128, draw(c, w, h) {
      bg(c, w, h, vgrad(c, h, [[0, '#ee2229'], [1, '#c8131b']]));
      swoosh(c, w, h * 0.78, 16, 10);
      mocaLogo(c, w * 0.3, h * 0.42, 70, '#fff', w * 0.5);
      text(c, 'GUSTA LA RINASCITA', w * 0.76, h * 0.42, `900 26px ${BLACK}`, '#fff', { maxW: w * 0.42 });
      grime(c, w, h, 223, 14, 'rgba(60,40,20,', 0.35);
      scratches(c, w, h, 224, 30);
    },
  },
  {
    key: 'graffiti', w: 512, h: 160, draw(c, w, h) {
      // tag colorati sopra la vernice (lo sfondo è il colore del mezzo: bianco moltiplicato)
      bg(c, w, h, '#e9e6de');
      const r = rnd(225);
      c.save();
      c.lineJoin = 'round';
      const tag = (s: string, x: number, y: number, size: number, fill: string, stroke: string, rot: number) => {
        c.save();
        c.translate(x, y);
        c.rotate(rot);
        c.font = `italic 900 ${size}px ${IMPACT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.strokeStyle = '#111';
        c.lineWidth = size * 0.22;
        c.strokeText(s, 0, 0);
        c.strokeStyle = stroke;
        c.lineWidth = size * 0.1;
        c.strokeText(s, 0, 0);
        c.fillStyle = fill;
        c.fillText(s, 0, 0);
        c.restore();
      };
      tag('TRASH', w * 0.28, h * 0.5, 88, '#ff4fa3', '#ffe14d', -0.08);
      tag('ME', w * 0.62, h * 0.55, 96, '#3fd0ff', '#ffffff', 0.06);
      tag('BIDINO 4EVER', w * 0.82, h * 0.2, 26, '#7dff6a', '#111', -0.1);
      for (let i = 0; i < 6; i++) {
        c.strokeStyle = ['#ff4fa3', '#3fd0ff', '#ffe14d'][i % 3];
        c.lineWidth = 3;
        c.beginPath();
        const x = r() * w, y = r() * h;
        c.moveTo(x, y);
        c.bezierCurveTo(x + 30, y - 20, x + 60, y + 20, x + 90, y);
        c.stroke();
      }
      c.restore();
      // colature
      for (let i = 0; i < 12; i++) {
        c.fillStyle = 'rgba(255,79,163,0.7)';
        c.fillRect(w * 0.1 + r() * w * 0.4, h * 0.72, 2, 10 + r() * 30);
      }
      // bordi sfumati nel colore del mezzo
      const g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, 'rgba(233,230,222,1)');
      g.addColorStop(0.06, 'rgba(233,230,222,0)');
      g.addColorStop(0.94, 'rgba(233,230,222,0)');
      g.addColorStop(1, 'rgba(233,230,222,1)');
      c.fillStyle = g;
      c.fillRect(-8, -8, w + 16, h + 16);
    },
  },
  {
    key: 'trenitaglia', w: 512, h: 64, draw(c, w, h) {
      bg(c, w, h, '#f2f2ee');
      c.fillStyle = '#1a8f3c';
      c.beginPath();
      c.moveTo(10, h - 10);
      c.lineTo(40, 10);
      c.lineTo(70, 10);
      c.lineTo(40, h - 10);
      c.fill();
      c.fillStyle = '#d8202a';
      c.beginPath();
      c.moveTo(48, h - 10);
      c.lineTo(78, 10);
      c.lineTo(98, 10);
      c.lineTo(68, h - 10);
      c.fill();
      text(c, 'Trenitaglia', 300, h / 2 + 2, `italic 900 46px ${ROUND}`, '#1d3f6f', { maxW: 380 });
    },
  },
  {
    key: 'kaputtpillar', w: 512, h: 96, draw(c, w, h) {
      bg(c, w, h, '#f2b705');
      text(c, 'KAPUTTPILLAR', w / 2, h / 2 + 3, `900 70px ${BLACK}`, '#111', { maxW: w - 40 });
      grime(c, w, h, 226, 12, 'rgba(70,50,20,', 0.35);
    },
  },
  {
    key: 'vendesi', w: 128, h: 96, draw(c, w, h) {
      bg(c, w, h, '#c79a62');
      text(c, 'VENDESI', w / 2, 30, `900 26px ${BLACK}`, '#b01818', { maxW: w - 14 });
      text(c, 'trattabile', w / 2, 58, `italic bold 22px ${SCRIPT}`, '#222');
      text(c, 'chiedere a Bidino', w / 2, 80, `bold 11px ${SANS}`, '#222');
    },
  },
];

// ---------- layout: MaxRects; prova più ordini e criteri e tiene il primo che ci sta. Colonna di sinistra libera e bianca ----------
const rects = new Map<string, { x: number; y: number; w: number; h: number }>();
(() => {
  type R = { x: number; y: number; w: number; h: number };
  const sized = SLOTS.map((s) => ({ key: s.key, w: Math.round(s.w * kOf(s.key)), h: Math.round(s.h * kOf(s.key)) }));
  const inside = (a: R, b: R) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  type S = (typeof sized)[number];
  const orders: ((a: S, b: S) => number)[] = [
    (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h,
    (a, b) => b.w * b.h - a.w * a.h,
    (a, b) => b.h - a.h || b.w - a.w,
    (a, b) => b.w - a.w || b.h - a.h,
  ];
  // criteri: lato corto residuo, area residua, in basso a sinistra
  const scores: ((f: R, w: number, h: number) => [number, number])[] = [
    (f, w, h) => [Math.min(f.w - w, f.h - h), Math.max(f.w - w, f.h - h)],
    (f, w, h) => [f.w * f.h - w * h, Math.min(f.w - w, f.h - h)],
    (f) => [f.y, f.x],
  ];
  const pack = (order: (a: S, b: S) => number, score: (f: R, w: number, h: number) => [number, number]) => {
    // spazio libero: tutto tranne la colonna di sinistra (32 px, il bianco) e un bordo di 8 px
    let free: R[] = [{ x: 32, y: 8, w: S - 40, h: S - 16 }];
    const out = new Map<string, R>();
    for (const s of [...sized].sort(order)) {
      const w = s.w + PAD, h = s.h + PAD;
      let best: R | null = null, b0 = Infinity, b1 = Infinity;
      for (const f of free) {
        if (f.w < w || f.h < h) continue;
        const [s0, s1] = score(f, w, h);
        if (s0 < b0 || (s0 === b0 && s1 < b1)) (b0 = s0), (b1 = s1), (best = { x: f.x, y: f.y, w, h });
      }
      if (!best) return null;
      out.set(s.key, { x: best.x + PAD / 2, y: best.y + PAD / 2, w: s.w, h: s.h });
      const u = best;
      const next: R[] = [];
      for (const f of free) {
        if (u.x >= f.x + f.w || u.x + u.w <= f.x || u.y >= f.y + f.h || u.y + u.h <= f.y) {
          next.push(f);
          continue;
        }
        if (u.x > f.x) next.push({ x: f.x, y: f.y, w: u.x - f.x, h: f.h });
        if (u.x + u.w < f.x + f.w) next.push({ x: u.x + u.w, y: f.y, w: f.x + f.w - u.x - u.w, h: f.h });
        if (u.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: u.y - f.y });
        if (u.y + u.h < f.y + f.h) next.push({ x: f.x, y: u.y + u.h, w: f.w, h: f.y + f.h - u.y - u.h });
      }
      free = next.filter((a, i) => !next.some((b, j) => j !== i && inside(a, b) && (!inside(b, a) || j < i)));
    }
    return out;
  };
  for (const sc of scores)
    for (const o of orders) {
      const r = pack(o, sc);
      if (r) {
        for (const [k, v] of r) rects.set(k, v);
        return;
      }
    }
  throw new Error('brands: atlas overflow');
})();

/** Rettangolo uv dell'etichetta (mezzo texel di margine). v cresce verso l'alto: riga 0 del canvas = v 1. */
export function uvOf(key: string): UvRect {
  const r = rects.get(key);
  if (!r) throw new Error(`brands: unknown label "${key}"`);
  const e = 0.5;
  return [(r.x + e) / S, 1 - (r.y + r.h - e) / S, (r.x + r.w - e) / S, 1 - (r.y + e) / S];
}
/** Proporzioni (w/h) dell'etichetta, per dimensionare i piani. */
export function aspectOf(key: string): number {
  const r = rects.get(key)!;
  return r.w / r.h;
}
export const LABELS = SLOTS.map((s) => s.key);

let canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
function paint(): HTMLCanvasElement | OffscreenCanvas {
  if (canvas) return canvas;
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(S, S);
  cv.width = S;
  cv.height = S;
  const c = cv.getContext('2d') as CanvasRenderingContext2D;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, S, S);
  for (const s of SLOTS) {
    const r = rects.get(s.key)!;
    c.save();
    c.beginPath();
    c.rect(r.x - 8, r.y - 8, r.w + 16, r.h + 16);
    c.clip();
    c.translate(r.x, r.y);
    const k = kOf(s.key);
    c.scale(k, k);
    s.draw(c, s.w, s.h);
    c.restore();
  }
  // gli angoli dei pixel bianchi (WHITE_UV) restano bianchi qualunque cosa succeda sopra
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 12, 12);
  c.fillRect(0, S - 12, 12, 12);
  canvas = cv;
  return cv;
}

/**
 * L'atlante. Costruirlo è gratis: il canvas si disegna la prima volta che three ne legge l'immagine
 * (o che qualcuno legge atlas.image).
 */
export const atlas: THREE.CanvasTexture = (() => {
  const t = new THREE.CanvasTexture(undefined as unknown as HTMLCanvasElement);
  Object.defineProperty(t.source, 'data', { get: paint, set: () => {}, configurable: true });
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();
