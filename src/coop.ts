// Gioca insieme: partita cooperativa online, separata dal gioco da soli (?coop=CODICE).
// Una stanza (4 lettere, max 6) è una partita nuova da zero nel mondo 1: il salvataggio da soli non si legge né
// si scrive. Il server (videogiochi/coop/trash-me.ts) tiene il mondo condiviso (bitset dei raccolti), il
// salvadanaio comune, robot e bonus della stanza, attrezzi/potenziamenti/personaggi di ciascuno.
// Qui: connessione e riconnessione, raccolti mandati a pacchetti (~100 ms), crediti in attesa di conferma,
// acquisti col sì/no del server, gli altri giocatori (modello, attrezzo, nome, interpolati) e l'HUD della stanza.
import * as THREE from 'three';
import { BOTS, PERKS, STATION_R, TOOLS } from './data';
import type { Field, Item } from './field';
import { ITEMS } from './field';
import type { State } from './game';
import { styleOf } from './cosmetics';
import { fmtKg } from './format';
import { playerId } from './sync';
import { nick as savedNick, setNick } from './dailyBoard';
import { activeWorld } from './worlds';
import type { RealPlace } from './game';
import { luogoParam, placeParam } from './real/client';

const PROTO = 2;
const MAX_PLAYERS = 20;
const q = new URLSearchParams(location.search);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
// ?coopport=8794 (solo in locale, per i test): server coop su un'altra porta
const port = LOCAL ? Number(q.get('coopport')) : 0;
export const COOP_URL =
  LOCAL ? `ws://localhost:${port > 0 && port < 65536 ? port : 8793}/coop/trash-me` : 'wss://videogiochi.davideghiotto.it/coop/trash-me';
const CODE_RE = /^[A-HJ-NP-Z]{4}$/;

/** Mondo della partita insieme (?cw=N, lo mette il gioco dopo un viaggio della squadra): va scelto prima del campo. */
export function coopWorld(): number {
  const n = Math.floor(Number(q.get('cw')));
  return Number.isFinite(n) ? Math.max(0, Math.min(999, n)) : 0;
}
/** Codice della partita dall'indirizzo: 'new' = crearne una, null = gioco da soli. */
export function coopParam(): string | null {
  const c = q.get('coop');
  if (c === null) return null;
  const u = c.toUpperCase();
  return CODE_RE.test(u) ? u : 'new';
}
/** Indirizzo del gioco da soli (o di una partita): toglie i parametri della partita. */
function urlWith(code: string | null) {
  const u = new URL(location.href);
  for (const k of ['coop', 'reset', 'world', 'clean', 'at', 'give', 'tool', 'bots', 'away', 'daily']) u.searchParams.delete(k);
  if (code) u.searchParams.set('coop', code);
  return u.toString();
}
const shareUrl = (code: string) => {
  const u = new URL(location.origin + location.pathname);
  u.searchParams.set('coop', code);
  if (activeWorld()) u.searchParams.set('cw', String(activeWorld())); // chi entra non deve ricaricare nel mondo giusto
  if (herePl()) u.searchParams.set('luogo', herePl());
  return u.toString();
};
/** Ricarica nel mondo `w` della stanza (viaggio della squadra, o entrato col mondo sbagliato), nel posto vero `pl`. */
function urlInWorld(code: string, w: number, pl: string) {
  const u = new URL(urlWith(code || null));
  if (w > 0) u.searchParams.set('cw', String(w));
  else u.searchParams.delete('cw');
  if (pl) u.searchParams.set('luogo', pl);
  else u.searchParams.delete('luogo');
  return u.toString();
}
const herePl = () => {
  const p = luogoParam();
  return p ? placeParam(p) : '';
};
const parsePl = (v: string): RealPlace | null => {
  const [lat, lon, ...rest] = v.split(',');
  const p = { lat: Number(lat), lon: Number(lon), name: rest.join(',') };
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) ? p : null;
};

// ---------- ingresso dal titolo: "Gioca insieme" ----------
export function mountCoopEntry() {
  if ($('coopTitleBtn')) return;
  injectCss();
  const tb = document.createElement('button');
  tb.className = 'title-action';
  tb.id = 'coopTitleBtn';
  tb.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="7" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m1-15a3 3 0 0 1 0 6m2 3a4 4 0 0 1 2 4v2"/></svg><span><strong>Gioca insieme</strong><small>Online, fino a 20</small></span>`;
  ($('dlyTitleBtn') || $('play'))?.insertAdjacentElement('afterend', tb);
  const card = document.createElement('div');
  card.className = 'modal coop-modal';
  card.id = 'coopCard';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'coopHeading');
  card.hidden = true;
  card.innerHTML = `<div class="card">
    <h2 id="coopHeading">Gioca insieme</h2>
    <p>Create una squadra fino a 20. Pulite lo stesso mondo, condividete crediti e punteggio.</p>
    <label class="coop-lbl">Il tuo nome<input id="coopNick" maxlength="16" placeholder="nickname" autocomplete="nickname" /></label>
    <button class="big-btn" id="coopCreate">Crea partita</button>
    <div class="coop-or">oppure entra con il codice di un amico</div>
    <form class="coop-join" id="coopJoin"><input id="coopCode" maxlength="4" placeholder="ABCD" autocomplete="off" autocapitalize="characters" spellcheck="false" /><button class="big-btn" id="coopGo">Entra</button></form>
    <div class="coop-err" id="coopErr" role="status"></div>
    <button class="ghost" id="coopLobbyRank">Classifica squadre</button>
    <button class="ghost" id="coopCancel">Annulla</button>
  </div>`;
  document.body.appendChild(card);
  const nickIn = $<HTMLInputElement>('coopNick'), codeIn = $<HTMLInputElement>('coopCode');
  const keepNick = () => {
    const n = nickIn.value.trim();
    if (n && n !== savedNick()) setNick(n);
  };
  const closeLobby = () => {
    card.hidden = true;
    menu.inert = false;
    tb.focus();
  };
  const menu = document.querySelector<HTMLElement>('#title .inner')!;
  tb.onclick = () => {
    nickIn.value = savedNick() || '';
    $('coopErr').textContent = '';
    card.hidden = false;
    menu.inert = true;
    nickIn.focus();
  };
  $('coopLobbyRank').onclick = () => void openTeamBoard();
  $('coopCancel').onclick = closeLobby;
  card.addEventListener('click', (e) => { if (e.target === card) closeLobby(); });
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLobby(); });
  $('coopCreate').onclick = () => {
    keepNick();
    location.href = urlWith('new');
  };
  codeIn.addEventListener('input', () => (codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)));
  $('coopJoin').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = codeIn.value.toUpperCase();
    if (!CODE_RE.test(c)) {
      $('coopErr').textContent = 'Il codice è di 4 lettere (senza I e O).';
      return;
    }
    keepNick();
    location.href = urlWith(c);
  });
}

// ---------- partita ----------
type Look = { c: string; t: string; h: string; p: string };
type PlayerRow = { pid: string; nick: string; online: boolean; kg: number; look: Look };
type CharModel = { group: THREE.Group; hand: THREE.Object3D; body: THREE.Object3D; head?: THREE.Object3D; anim(t: number, dt: number, st: { speed: number; sucking: boolean; riding: boolean }): void };
type ToolModel = { group: THREE.Group; nozzle: THREE.Object3D; mount: 'hand' | 'ride'; seat?: THREE.Object3D; anim(t: number, dt: number, s: { speed: number; sucking: boolean; power: number }): void };
type Sample = { t: number; x: number; z: number; h: number; f: number };
type Remote = {
  pid: string; nick: string; look: Look; key: string;
  root: THREE.Object3D | null; char: CharModel | null; tool: ToolModel | null; label: THREE.Sprite;
  buf: Sample[]; x: number; z: number; h: number; f: number; speed: number; seen: boolean; dustT: number; baleT: number; y: number;
};

async function openTeamBoard(mine?: { rank: number; kg: number }) {
  let dialog = document.querySelector<HTMLDialogElement>('#coopBoard');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'coopBoard';
    dialog.className = 'coop-board';
    dialog.innerHTML = `<h2>Classifica squadre</h2><p></p><ol></ol><form method="dialog"><button class="big-btn">Chiudi</button></form>`;
    document.body.appendChild(dialog);
  }
  const status = dialog.querySelector('p')!, list = dialog.querySelector('ol')!;
  status.textContent = 'Caricamento…';
  list.replaceChildren();
  if (!dialog.open) dialog.showModal();
  try {
    const url = new URL(COOP_URL.replace(/^ws/, 'http'));
    url.pathname = '/coop/leaderboard';
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    const { rows } = await response.json() as { rows: { rank: number; code: string; members: string[]; kg: number }[] };
    status.textContent = mine?.rank ? `La tua squadra è #${mine.rank} · ${fmtKg(mine.kg)}`
      : rows.length ? 'Kg scaricati dalla squadra' : 'Ancora nessuna squadra in classifica.';
    for (const row of rows) {
      const li = document.createElement('li');
      const team = document.createElement('span');
      const score = document.createElement('b');
      team.textContent = `${row.members.join(', ')} · ${row.code}`;
      score.textContent = fmtKg(row.kg);
      li.append(team, score);
      list.appendChild(li);
    }
  } catch {
    status.textContent = 'Classifica al momento irraggiungibile.';
  }
}

export type CoopCtx = {
  scene: THREE.Scene;
  field: Field;
  s: () => State;
  P: { x: number; z: number; h: number };
  groundY: (x: number, z: number) => number;
  /** Rifiuto tolto da un altro (lontano): sparisce e basta. */
  hide: (it: Item) => void;
  /** Rifiuto tolto da un altro qui vicino: vola nel suo bocchettone (animazione del gioco, niente crediti). */
  fly: (it: Item, to: () => THREE.Vector3) => boolean;
  /** Robot in scena (per far volare verso di loro i raccolti dei robot dell'host). */
  robots: () => { x: number; z: number; nozzle: THREE.Object3D }[];
  /** Un altro giocatore guida una gru: c = isola, y/r/h = posa, k = tipo del carico (-1 niente). */
  crane: (pid: string, nick: string, m: { c: number; y: number; r: number; h: number; k: number }) => void;
  makeChar: (id: string, hat: string, paint: string) => CharModel;
  makeTool: (id: string) => ToolModel;
  dust: (p: THREE.Vector3, size: number, n: number) => void;
  /** Una balla dal punto verso l'isola ecologica più vicina (se c'è un'isola lì). */
  bale: (x: number, z: number) => void;
  confetti: (p: THREE.Vector3, n: number) => void;
  toast: (t: string) => void;
  /** Tocco su un giocatore nella lista della stanza: gli altri si cercano sulla mappa, il proprio nome si cambia. */
  pickPlayer?: (pid: string, me: boolean) => void;
  sideNote: (label: string, name: string, desc: string, icon?: string) => void;
  /** La squadra parte per il mondo `w` (by: chi l'ha deciso; vuoto se si rientra solo nel mondo giusto): ricaricare lì. */
  moved: (w: number, by: string, url: string) => void;
  /** Il server ha cambiato lo stato: attrezzi/personaggio (me), robot e bonus (state). */
  applied: (what: { me?: boolean; bots?: boolean; perks?: boolean; charChanged?: boolean }) => void;
  /** Questo client è diventato (o non è più) l'host che fa girare i robot. */
  hostChanged: (host: boolean) => void;
  /** Bidino sta aspirando / scaricando adesso. */
  flags: () => number;
};

export function createCoop(ctx: CoopCtx, param: string) {
  injectCss();
  const field = ctx.field;
  let ws: WebSocket | null = null;
  let code = param === 'new' ? '' : param;
  let you = '';
  let host = '';
  let pot = 0;
  let startAt = Date.now(), clockOff = 0, worldAt = Date.now();
  let donePlaces: string[] = []; // posti d'Italia già puliti dalla stanza
  let players: PlayerRow[] = [];
  let joinedOnce = false, left = false, fatal = '';
  let retry = 0, online = false;
  let robotsKg = 0, noteAt = 0;
  let team = { rank: 0, kg: 0 };
  const remotes = new Map<string, Remote>();
  let readyRes: (() => void) | null = null, readyRej: ((e: Error) => void) | null = null;
  const ready = new Promise<void>((res, rej) => ((readyRes = res), (readyRej = rej)));
  let firstField = '';
  /** Cosa sa fare il server (un server più vecchio non manda caps: niente lift né pose della gru). */
  let caps: string[] = [];

  // ---------- crediti: salvadanaio del server + quelli fatti qui e non ancora confermati ----------
  let seq = 0;
  const inflight = new Map<number, number>();
  let unsent = 0;
  const acc = { uKg: 0, uC: 0, b: 0, rKg: 0, rC: 0 };
  let bonusAt = 0, robotAt = 0;
  const kgView = () => {
    let s = pot + unsent;
    for (const c of inflight.values()) s += c;
    return s;
  };
  function sendEarn(t: 'unload' | 'bonus' | 'robots' | 'lift' | 'find', body: Record<string, number>, c: number) {
    if (!online) return false;
    const n = ++seq;
    inflight.set(n, c);
    unsent = Math.max(0, unsent - c);
    send({ t, n, ...body });
    return true;
  }

  // ---------- raccolti: intercetta Field.remove (tag: p = io, r = robot dell'host, '' = arrivato da fuori) ----------
  const outP: number[] = [], outR: number[] = [];
  const origRemove = field.remove.bind(field);
  let tag: 'p' | 'r' | '' = 'r';
  field.remove = (id: number, it?: Item) => {
    const ok = origRemove(id, it);
    if (ok && tag) (tag === 'p' ? outP : outR).push(id);
    return ok;
  };
  function removeAs(t: 'p' | 'r' | '', it: Item) {
    const was = tag;
    tag = t;
    try {
      return field.remove(it.id, it);
    } finally {
      tag = was;
    }
  }
  const it0 = {} as Item;
  function applyRemote(pid: string, ids: unknown, robot: boolean) {
    if (!Array.isArray(ids)) return;
    const rp = remotes.get(pid);
    const bots = robot ? ctx.robots() : [];
    for (const id of ids) {
      if (typeof id !== 'number' || id < 0 || id >= ITEMS || !field.exists(id) || field.isRemoved(id)) continue;
      const it = field.item(id, {} as Item);
      const near = Math.hypot(it.x - ctx.P.x, it.z - ctx.P.z) < 70;
      let flew = false;
      if (near && rp?.char && rp.seen && Math.hypot(it.x - rp.x, it.z - rp.z) < 40) {
        const nz = (rp.tool || rp.char).group;
        const noz = rp.tool?.nozzle || nz;
        flew = ctx.fly(it, () => noz.getWorldPosition(new THREE.Vector3()));
      } else if (near && robot) {
        let best: (typeof bots)[number] | null = null, bd = 30;
        for (const b of bots) {
          const d = Math.hypot(b.x - it.x, b.z - it.z);
          if (d < bd) (bd = d), (best = b);
        }
        if (best) {
          const noz = best.nozzle;
          flew = ctx.fly(it, () => noz.getWorldPosition(new THREE.Vector3()));
        }
      }
      if (!flew && removeAs('', it)) ctx.hide(it);
    }
  }
  /** Rientro: il mondo del server contro quello in memoria, toglie quello che manca (gli altri hanno pulito). */
  function mergeField(b64: string) {
    const srv = decodeRle(b64, field.removed.length), loc = field.removed;
    for (let i = 0; i < loc.length; i++) {
      const extra = srv[i] & ~loc[i];
      if (!extra) continue;
      for (let b = 0; b < 8; b++) {
        if (!(extra & (1 << b))) continue;
        const id = i * 8 + b;
        if (id >= ITEMS || !field.exists(id)) continue;
        const it = field.item(id, it0);
        if (removeAs('', it)) ctx.hide(it);
      }
    }
  }

  // ---------- rete ----------
  function send(m: unknown) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(m));
  }
  function connect() {
    if (left || fatal) return;
    setConn('connecting');
    const sock = new WebSocket(COOP_URL);
    ws = sock;
    sock.onopen = () => {
      const st = styleOf(ctx.s());
      send({ t: 'hello', v: PROTO, player: playerId(), nick: savedNick() || '', items: ITEMS, w: activeWorld(), pl: herePl(), ...(code ? { room: code } : { create: true }), look: { h: st.hat, p: st.paint } });
    };
    sock.onmessage = (e) => {
      let m: any;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      onMsg(m);
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      online = false;
      inflight.clear(); // il server rimanda il salvadanaio vero al rientro
      if (left || fatal) return;
      setConn('lost');
      if (!joinedOnce && retry >= 2) {
        fail('Server della partita non raggiungibile. Riprova tra poco.');
        return;
      }
      const wait = Math.min(8000, 600 * 2 ** retry++);
      setTimeout(connect, wait);
    };
  }
  function fail(msg: string) {
    fatal = msg;
    setConn('off');
    readyRej?.(new Error(msg));
    if (joinedOnce) ctx.toast(msg);
    showFatal(msg);
  }

  function onMsg(m: any) {
    switch (m.t) {
      case 'error':
        if (m.fatal) fail(String(m.msg || 'errore'));
        else ctx.toast(String(m.msg || 'errore'));
        break;
      case 'joined': {
        code = m.code;
        you = m.you;
        caps = Array.isArray(m.caps) ? m.caps : [];
        startAt = m.startAt;
        worldAt = typeof m.worldAt === 'number' ? m.worldAt : m.startAt;
        donePlaces = Array.isArray(m.done) ? m.done.filter((x: unknown) => typeof x === 'string') : [];
        clockOff = m.now - Date.now();
        online = true;
        retry = 0;
        setConn('on');
        if (q.get('coop') !== code) history.replaceState(null, '', urlWith(code));
        if (!joinedOnce) firstField = m.field;
        else mergeField(m.field);
        // quello che si è raccolto mentre ero via riparte
        break;
      }
      case 'moved': {
        // la squadra è partita (o la stanza è in un altro mondo): si ricarica lì, niente più messaggi da qui
        const w = Math.max(0, Math.floor(Number(m.w) || 0));
        const pl = typeof m.pl === 'string' ? m.pl : '';
        if (w === activeWorld() && pl === herePl() && !m.by) break;
        left = true;
        online = false;
        ws?.close();
        ctx.moved(w, typeof m.by === 'string' ? m.by : '', urlInWorld(code || (q.get('coop') ?? ''), w, pl));
        break;
      }
      case 'me': {
        const s = ctx.s();
        const charWas = s.char;
        s.tools = m.tools.slice();
        s.tool = m.tool;
        s.tracks = { ...s.tracks, ...m.tracks };
        if (m.ab && typeof m.ab === 'object') s.ab = { ...m.ab };
        s.chars = m.chars.slice();
        s.char = m.char;
        const st = styleOf(s);
        for (const id of m.styles) {
          if (!st.owned.includes(id)) st.owned.push(id);
          if (!st.seen.includes(id)) st.seen.push(id);
        }
        if (joinedOnce) ctx.applied({ me: true, charChanged: charWas !== s.char });
        break;
      }
      case 'state': {
        const s = ctx.s();
        const botsWas = JSON.stringify(s.bots), perksWas = s.perks.join();
        s.perks = m.perks.slice();
        s.bots = JSON.parse(JSON.stringify(m.bots));
        pot = m.pot;
        robotsKg = m.robots || 0;
        const hostWas = host === you && !!you;
        host = m.host;
        if (joinedOnce) {
          // chi entra e chi esce
          for (const p of m.players as PlayerRow[]) {
            if (p.pid === you) continue;
            const old = players.find((x) => x.pid === p.pid);
            if (p.online && !old?.online) ctx.toast(`${p.nick} è entrato nella partita`);
            if (!p.online && old?.online) ctx.toast(`${p.nick} è uscito`);
          }
          for (const old of players) if (old.online && old.pid !== you && !(m.players as PlayerRow[]).some((p) => p.pid === old.pid)) ctx.toast(`${old.nick} è uscito`);
        }
        players = m.players;
        syncRemotes();
        renderHud();
        const isHost = host === you;
        if (!joinedOnce) {
          joinedOnce = true;
          readyRes?.();
        } else {
          ctx.applied({ bots: botsWas !== JSON.stringify(s.bots), perks: perksWas !== s.perks.join() });
        }
        if (isHost !== hostWas) ctx.hostChanged(isHost);
        break;
      }
      case 'team-score':
        team = { rank: m.rank, kg: m.kg };
        renderHud();
        break;
      case 'pot':
        pot = m.pot;
        if (typeof m.ack === 'number') inflight.delete(m.ack);
        break;
      case 'ps': {
        const t = performance.now();
        for (const [pid, x, z, h, f] of m.l as [string, number, number, number, number][]) {
          const r = remotes.get(pid);
          if (!r) continue;
          r.buf.push({ t, x, z, h, f });
          if (r.buf.length > 12) r.buf.shift();
        }
        break;
      }
      case 'crane': {
        const p = players.find((x) => x.pid === m.i);
        if (typeof m.c === 'number' && m.c >= 0) ctx.crane(m.i, p?.nick || 'un altro', { c: m.c, y: +m.y || 0, r: +m.r || 0, h: +m.h || 0, k: m.k | 0 });
        else ctx.crane(m.i, p?.nick || 'un altro', { c: -1, y: 0, r: 0, h: 0, k: -1 });
        break;
      }
      case 'rm':
        applyRemote(m.i, m.p, false);
        applyRemote(m.i, m.r, true);
        break;
      case 'unload': {
        const p = players.find((x) => x.pid === m.i);
        if (!p) break;
        const r = remotes.get(m.i);
        // in tanti (oltre 5 collegati) i cartellini coprirebbero lo schermo: solo chi è qui vicino, uno ogni 5 s
        const crowd = players.filter((x) => x.online).length > 5;
        const now = performance.now();
        if (!crowd || (r?.seen && Math.hypot(r.x - ctx.P.x, r.z - ctx.P.z) < 40 && now - noteAt > 5000)) {
          noteAt = now;
          ctx.sideNote(p.nick, `ha scaricato ${fmtKg(m.kg)}`, `+${fmtKg(m.c)} nel salvadanaio comune`, '♻');
        }
        if (r?.seen && Math.hypot(r.x - ctx.P.x, r.z - ctx.P.z) < 90) ctx.confetti(new THREE.Vector3(r.x, r.y + 1.2, r.z), 50);
        break;
      }
      case 'bought': {
        const p = players.find((x) => x.pid === m.i);
        const name = m.k === 'bot' ? BOTS.find((b) => b.id === m.id)?.name : PERKS.find((b) => b.id === m.id)?.name;
        if (p && name) ctx.toast(`${p.nick} ha comprato ${name}`);
        break;
      }
      case 'buy': {
        const w = buys.get(m.n);
        buys.delete(m.n);
        if (!m.ok && m.msg) ctx.toast(`Niente da fare: ${m.msg}`);
        w?.(!!m.ok);
        break;
      }
    }
  }

  // ---------- acquisti: il server dice sì o no ----------
  const buys = new Map<number, (ok: boolean) => void>();
  function buy(k: 'tool' | 'track' | 'abil' | 'bot' | 'perk' | 'char' | 'style', id: string, zone = 0): Promise<boolean> {
    if (!online) {
      ctx.toast('Non sei collegato: riprova tra un attimo');
      return Promise.resolve(false);
    }
    const n = ++seq;
    return new Promise((res) => {
      buys.set(n, res);
      send({ t: 'buy', k, id, zone, n });
      setTimeout(() => buys.has(n) && (buys.delete(n), res(false)), 6000);
    });
  }

  // ---------- gli altri giocatori ----------
  function labelSprite(text: string) {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 64;
    const c = cv.getContext('2d')!;
    c.font = '700 30px "JetBrains Mono", Menlo, monospace';
    const w = Math.min(244, c.measureText(text).width + 28);
    c.fillStyle = '#1f2430';
    c.beginPath();
    c.roundRect((256 - w) / 2, 8, w, 46, 14);
    c.fill();
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 128, 32, 230);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
    sp.scale.set(0.16, 0.04, 1);
    sp.renderOrder = 10;
    return sp;
  }
  function syncRemotes() {
    for (const p of players) {
      if (p.pid === you) continue;
      let r = remotes.get(p.pid);
      if (!p.online) {
        if (r) drop(r);
        continue;
      }
      if (!r) {
        r = { pid: p.pid, nick: p.nick, look: p.look, key: '', root: null, char: null, tool: null, label: labelSprite(p.nick), buf: [], x: 0, z: 0, h: 0, f: 0, speed: 0, seen: false, dustT: 0, baleT: 0, y: 0 };
        r.label.visible = false;
        ctx.scene.add(r.label);
        remotes.set(p.pid, r);
      }
      if (r.nick !== p.nick) {
        r.nick = p.nick;
        ctx.scene.remove(r.label);
        r.label = labelSprite(p.nick);
        ctx.scene.add(r.label);
      }
      r.look = p.look;
      const key = `${p.look.c}|${p.look.t}|${p.look.h}|${p.look.p}`;
      if (key !== r.key) build(r, key);
    }
    for (const r of [...remotes.values()]) if (!players.some((p) => p.pid === r.pid && p.online)) drop(r);
  }
  function build(r: Remote, key: string) {
    if (r.root) ctx.scene.remove(r.root);
    r.key = key;
    const ch = ctx.makeChar(r.look.c, r.look.h, r.look.p);
    const tl = ctx.makeTool(TOOLS.some((t) => t.id === r.look.t) ? r.look.t : 'bocchetta');
    if (tl.mount === 'ride') {
      (tl.seat || tl.group).add(ch.group);
      r.root = tl.group;
    } else {
      ch.hand.add(tl.group);
      r.root = ch.group;
    }
    r.char = ch;
    r.tool = tl;
    r.root.visible = r.seen;
    ctx.scene.add(r.root);
  }
  function drop(r: Remote) {
    if (r.root) ctx.scene.remove(r.root);
    ctx.scene.remove(r.label);
    remotes.delete(r.pid);
  }
  const _v = new THREE.Vector3();
  function updateRemotes(dt: number, now: number) {
    const rt = performance.now() - 140; // un filo indietro: si interpola fra due posizioni vere
    for (const r of remotes.values()) {
      const b = r.buf;
      if (!b.length) continue;
      let a = b[0], c = b[b.length - 1];
      for (let i = 0; i < b.length - 1; i++)
        if (b[i].t <= rt && b[i + 1].t >= rt) {
          a = b[i];
          c = b[i + 1];
          break;
        }
      const k = c.t > a.t ? Math.min(1, Math.max(0, (rt - a.t) / (c.t - a.t))) : 1;
      const x = a.x + (c.x - a.x) * k, z = a.z + (c.z - a.z) * k;
      let dh = c.h - a.h;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      const sp = dt > 0 ? Math.hypot(x - r.x, z - r.z) / dt : 0;
      r.speed += (Math.min(30, sp) - r.speed) * Math.min(1, dt * 8);
      r.x = x;
      r.z = z;
      r.h = a.h + dh * k;
      r.f = (k < 0.5 ? a : c).f;
      r.seen = true;
      if (!r.root || !r.char || !r.tool) continue;
      const riding = r.tool.mount === 'ride';
      r.y = ctx.groundY(x, z);
      r.root.visible = true;
      r.root.position.set(x, r.y, z);
      r.root.rotation.y = r.h;
      const suck = (r.f & 1) !== 0;
      r.char.anim(now, dt, { speed: r.speed, sucking: suck, riding });
      r.tool.anim(now, dt, { speed: r.speed, sucking: suck, power: suck ? 0.6 : 0 });
      r.label.visible = true;
      r.label.position.set(x, r.y + (riding ? 3.6 : 1.8), z);
      // risucchio degli altri: sbuffi davanti al bocchettone (il volo dei pezzi arriva coi raccolti)
      if (suck && Math.hypot(x - ctx.P.x, z - ctx.P.z) < 60) {
        r.dustT -= dt;
        if (r.dustT <= 0) {
          r.dustT = 0.14;
          const rad = TOOLS.find((t) => t.id === r.look.t)?.radius || 1;
          const d = rad * (0.3 + Math.random() * 0.5), a = r.h + (Math.random() - 0.5) * 1.2;
          _v.set(x + Math.sin(a) * d, ctx.groundY(x + Math.sin(a) * d, z + Math.cos(a) * d) + 0.1, z + Math.cos(a) * d);
          ctx.dust(_v, 0.25 + rad * 0.06, 1);
        }
      }
      // allo scarico: balle verso l'isola
      if (r.f & 2) {
        r.baleT -= dt;
        if (r.baleT <= 0) {
          r.baleT = 0.15;
          ctx.bale(x, z);
        }
      }
    }
  }

  // ---------- HUD della stanza ----------
  let hud: HTMLElement | null = null;
  let conn: 'connecting' | 'on' | 'lost' | 'off' = 'connecting';
  function setConn(c: typeof conn) {
    conn = c;
    renderHud();
  }
  function mountHud() {
    hud = document.createElement('div');
    hud.className = 'coop-hud';
    hud.id = 'coopHud';
    hud.innerHTML = `<div class="ch-top"><button class="ch-code" id="coopToggle" aria-expanded="false"><span class="dot"></span><b id="coopCodeTxt">…</b><small id="coopCount"></small></button><button class="icon-btn" id="coopInvite">Invita</button><button class="icon-btn" id="coopLeave">Esci</button></div><div class="ch-list"><button class="icon-btn ch-board" id="coopRank"></button><div id="coopList"></div></div>`;
    document.body.appendChild(hud);
    const narrow = matchMedia('(max-width: 640px)').matches;
    hud.classList.toggle('open', !narrow);
    $('coopToggle').onclick = () => {
      hud!.classList.toggle('open');
      $('coopToggle').setAttribute('aria-expanded', String(hud!.classList.contains('open')));
    };
    $('coopRank').onclick = () => void openTeamBoard(team);
    $('coopInvite').onclick = () => void invite();
    $('coopLeave').onclick = () => {
      const b = $('coopLeave');
      if (b.dataset.sure) return leave();
      b.dataset.sure = '1';
      b.textContent = 'Sicuro?';
      setTimeout(() => {
        delete b.dataset.sure;
        b.textContent = 'Esci';
      }, 3000);
    };
    for (const ev of ['pointerdown', 'mousedown', 'touchstart'] as const) hud.addEventListener(ev, (e) => e.stopPropagation());
    renderHud();
  }
  async function invite() {
    if (!code) return;
    const url = shareUrl(code);
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: 'Trash-Me insieme', text: `Puliamo il mondo insieme su Trash-Me! Codice ${code}`, url });
        return;
      }
    } catch {}
    try {
      await navigator.clipboard.writeText(url);
      ctx.toast(`Link copiato: mandalo agli amici (codice ${code})`);
    } catch {
      ctx.toast(`Codice della partita: ${code}`);
    }
  }
  let hudSig = '';
  function renderHud() {
    if (!hud) return;
    const sig = JSON.stringify([conn, code, host, team.rank, team.kg, players.map((p) => [p.pid, p.nick, p.online, Math.round(p.kg * 10)]), Math.round(robotsKg * 100)]);
    if (sig === hudSig) return;
    hudSig = sig;
    hud.dataset.conn = conn;
    $('coopCodeTxt').textContent = code || '…';
    const on = players.filter((p) => p.online).length;
    $('coopCount').textContent = conn === 'on' ? `${on}/${MAX_PLAYERS}` : conn === 'lost' ? 'riconnessione…' : conn === 'off' ? 'scollegato' : 'collego…';
    $('coopRank').textContent = team.rank ? `#${team.rank} · ${fmtKg(team.kg)}` : `Squadra · ${fmtKg(team.kg)}`;
    $('coopRank').title = 'Apri la classifica squadre';
    const list = $('coopList');
    list.innerHTML = '';
    const rows = [...players].sort((a, b) => Number(b.online) - Number(a.online) || b.kg - a.kg);
    for (const p of rows) {
      const d = document.createElement('div');
      d.className = 'ch-row' + (p.online ? '' : ' off') + (p.pid === you ? ' me' : '');
      d.innerHTML = '<i></i><span></span><b></b>';
      (d.querySelector('span') as HTMLElement).textContent = p.nick + (p.pid === you ? ' (tu)' : '') + (p.pid === host && Object.keys(ctx.s().bots).length ? ' ⚙' : '');
      (d.querySelector('b') as HTMLElement).textContent = fmtKg(p.kg);
      d.title = p.pid === you ? 'Tocca per cambiare nome' : p.online ? `Tocca per trovare ${p.nick} sulla mappa` : p.pid === host ? 'i robot girano sul suo dispositivo' : '';
      if (ctx.pickPlayer && (p.pid === you || p.online)) {
        d.setAttribute('role', 'button');
        d.tabIndex = 0;
        d.style.cursor = 'pointer';
        const pick = (e: Event) => {
          e.stopPropagation();
          ctx.pickPlayer!(p.pid, p.pid === you);
        };
        d.addEventListener('click', pick);
        d.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && pick(e));
      }
      list.appendChild(d);
    }
    if (robotsKg > 0) {
      const d = document.createElement('div');
      d.className = 'ch-row bots';
      d.innerHTML = '<i></i><span>Robot</span><b></b>';
      (d.querySelector('b') as HTMLElement).textContent = fmtKg(robotsKg);
      list.appendChild(d);
    }
  }
  function showFatal(msg: string) {
    const card = document.createElement('div');
    card.className = 'modal coop-modal';
    card.innerHTML = `<div class="card"><div class="eyebrow">Gioca insieme</div><h2>Niente partita</h2><p></p><button class="big-btn" id="coopNew">Crea una partita nuova</button><button class="ghost" id="coopSolo">Torna al gioco da solo</button></div>`;
    (card.querySelector('p') as HTMLElement).textContent = msg;
    document.body.appendChild(card);
    $('coopNew').onclick = () => (location.href = urlWith('new'));
    $('coopSolo').onclick = () => (location.href = urlWith(null));
  }
  function leave() {
    left = true;
    send({ t: 'leave' });
    setTimeout(() => (location.href = urlWith(null)), 120);
  }

  // ---------- ogni frame ----------
  let posAt = 0, rmAt = 0, lastPos = '', lookSig = '';
  function update(dt: number, now: number) {
    updateRemotes(dt, now);
    const s = ctx.s();
    s.kg = kgView(); // i crediti sono quelli del salvadanaio comune
    if (!online) return;
    const t = performance.now();
    if (t - posAt > 100) {
      posAt = t;
      const p = [Math.round(ctx.P.x * 100) / 100, Math.round(ctx.P.z * 100) / 100, Math.round(ctx.P.h * 1000) / 1000, ctx.flags()];
      const sig = p.join();
      if (sig !== lastPos) {
        lastPos = sig;
        send({ t: 'pos', p });
      }
      const st = styleOf(s), ls = st.hat + '|' + st.paint;
      if (ls !== lookSig) {
        if (lookSig) send({ t: 'look', look: { h: st.hat, p: st.paint } });
        lookSig = ls;
      }
    }
    if (t - rmAt > 100 && (outP.length || outR.length)) {
      rmAt = t;
      // a pacchetti, al massimo 4 messaggi per volta: il resto parte al giro dopo
      for (let k = 0; k < 4 && (outP.length || outR.length); k++) send({ t: 'rm', p: outP.splice(0, 1000), r: outR.splice(0, 1000) });
    }
    if (acc.b > 0 && t - bonusAt > 500) {
      bonusAt = t;
      if (sendEarn('bonus', { c: acc.b }, acc.b)) acc.b = 0;
    }
    if (acc.rKg > 0 && t - robotAt > 1000) {
      robotAt = t;
      if (sendEarn('robots', { kg: acc.rKg }, acc.rC)) acc.rKg = acc.rC = 0;
    }
  }

  mountHud();
  connect();
  // chiudendo o cambiando pagina si esce subito (gli altri vedono "è uscito"); tornando indietro si rientra
  addEventListener('pagehide', () => ws?.close());
  addEventListener('pageshow', (e) => e.persisted && location.reload());
  // test in locale col server in COOP_DEV: ?give=5000 versa crediti nel salvadanaio
  if (LOCAL && q.get('give')) void ready.then(() => send({ t: 'dev', give: Number(q.get('give')) || 0 }));

  return {
    ready,
    /** Mondo del server al primo ingresso (Field.decode nel boot). */
    takeField: () => {
      const f = firstField;
      firstField = '';
      return f;
    },
    get code() {
      return code;
    },
    /** Questo client fa girare i robot della stanza. */
    get host() {
      return !!you && host === you;
    },
    get online() {
      return online;
    },
    /** Secondi dall'inizio della partita (orologio del server): giorno e notte uguali per tutti. */
    playTime: () => (Date.now() + clockOff - startAt) / 1000,
    update,
    removeAs,
    buy,
    /** Crediti dello scarico in corso (il gioco li ha già messi in s.kg). */
    unloadPart(kg: number, c: number) {
      acc.uKg += kg;
      acc.uC += c;
      unsent += c;
    },
    /** Scarico finito: un messaggio al server, che lo racconta agli altri. */
    unloadDone() {
      if (acc.uKg <= 0) return;
      if (sendEarn('unload', { kg: acc.uKg, c: acc.uC }, acc.uC)) acc.uKg = acc.uC = 0;
      else setTimeout(() => this.unloadDone(), 1500);
    },
    /** Gru: il carico è finito nella pressa (kg e crediti già messi in s.kg). */
    lift(kg: number, c: number) {
      if (!(kg > 0)) return;
      if (online && !caps.includes('lift')) {
        // server vecchio: passa come uno scarico (il server lo limita al ritmo del cestino)
        this.unloadPart(kg, c);
        return this.unloadDone();
      }
      unsent += c; // sendEarn lo sposta fra quelli in volo
      if (!sendEarn('lift', { kg, c }, c)) {
        unsent -= c;
        setTimeout(() => this.lift(kg, c), 1500);
      }
    },
    /** Il server sa portare la squadra in un mondo nuovo. */
    get canTravel() {
      return online && caps.includes('world');
    },
    /** Nuovo mondo per tutta la stanza (in Italia: il posto scelto): il server risponde a tutti con 'moved'. */
    travel(pl?: RealPlace | null) {
      send({ t: 'travel', w: activeWorld() + 1, pl: pl ? placeParam(pl) : '' });
    },
    /** Posti d'Italia che la stanza ha già pulito (più quello di adesso, se è pulito: lo aggiunge il chiamante). */
    get done(): RealPlace[] {
      return donePlaces.map(parsePl).filter((p): p is RealPlace => !!p);
    },
    /** Pagella del finale: chi ha versato quanto in questo mondo, i robot, da quando ci siete. */
    standings: () => ({
      players: players.map((p) => ({ nick: p.nick, kg: p.kg, online: p.online, you: p.pid === you })),
      robots: robotsKg,
      since: worldAt - clockOff,
    }),
    /** Gru guidata adesso (posa, ~8 al secondo) o lasciata (null). */
    crane(st: { c: number; y: number; r: number; h: number; k: number } | null) {
      if (!caps.includes('crane')) return;
      send(st ? { t: 'crane', c: st.c, y: +st.y.toFixed(3), r: +st.r.toFixed(2), h: +st.h.toFixed(2), k: st.k } : { t: 'crane', c: -1 });
    },
    /** Esplorazione: luogo scoperto (p) o cassa aperta (c), pagati dal server una volta sola. */
    find(k: 'p' | 'c', i: number, zone: number, c: number) {
      if (!(c > 0)) return;
      if (!caps.includes('find')) return this.bonus(c); // server vecchio
      unsent += c; // sendEarn lo sposta fra quelli in volo
      if (!sendEarn('find', { k: k === 'p' ? 1 : 2, i, z: zone, c }, c)) {
        unsent -= c;
        setTimeout(() => this.find(k, i, zone, c), 1500);
      }
    },
    /** Premi locali (livello, missione, rifiuto d'oro). */
    bonus(c: number) {
      if (!(c > 0)) return;
      acc.b += c;
      unsent += c;
    },
    /** Kg dei robot (solo l'host): il server li paga col suo moltiplicatore. */
    robots(kg: number, c: number) {
      if (!(kg > 0)) return;
      acc.rKg += kg;
      acc.rC += c;
      unsent += c;
    },
    players: () => players,
    you: () => you,
    /** Per i test headless: dove sono gli altri. */
    /** Cambia il proprio nome a partita in corso: il server lo manda a tutti (etichette, lista, classifica). */
    rename(n: string) {
      send({ t: 'nick', nick: n });
    },
    myNick: () => players.find((p) => p.pid === you)?.nick ?? '',
    remotes: () => [...remotes.values()].map((r) => ({ pid: r.pid, nick: r.nick, x: r.x, z: r.z, f: r.f, seen: r.seen, model: !!r.root?.visible })),
    leave,
  };
}
export type Coop = ReturnType<typeof createCoop>;

/** Stesso formato di Field.decode, in un array a parte (per confrontarlo col mondo in memoria). */
function decodeRle(str: string, len: number) {
  const raw = atob(str), b = new Uint8Array(len);
  let i = 0, p = 0;
  const at = (k: number) => raw.charCodeAt(k);
  while (p < raw.length && i < b.length) {
    const op = at(p);
    if (op <= 2) {
      const n = at(p + 1) | (at(p + 2) << 8);
      const v = op === 0 ? 0 : op === 1 ? 255 : at(p + 3);
      b.fill(v, i, Math.min(b.length, i + n));
      i += n;
      p += op === 2 ? 4 : 3;
    } else {
      const m = at(p + 1);
      for (let k = 0; k < m && i + k < b.length; k++) b[i + k] = at(p + 2 + k);
      i += m;
      p += 2 + m;
    }
  }
  return b;
}

let cssDone = false;
function injectCss() {
  if (cssDone) return;
  cssDone = true;
  const css = document.createElement('style');
  css.textContent = CSS;
  document.head.appendChild(css);
}
const CSS = `
.coop-board { width: min(460px, calc(100vw - 32px)); max-height: 80vh; overflow: auto; padding: 18px; border: 3px solid var(--line); border-radius: 14px; background: var(--paper); color: var(--line); font-family: var(--body); }
.coop-board::backdrop { background: #182031b8; }
.coop-board h2 { margin: 0; font-family: var(--head); }
.coop-board ol { padding-left: 26px; }
.coop-board li { padding: 5px 0; }
.coop-board li span { overflow-wrap: anywhere; }
.coop-board li b { margin-left: 10px; white-space: nowrap; }
.coop-hud .ch-board { margin-bottom: 4px; color: var(--ink); }
.coop-modal { z-index: 16; }
.coop-modal .card { max-width: 420px; gap: 9px; }
.coop-modal p { font-size: 14px; }
.coop-lbl { display: grid; gap: 4px; font-weight: 900; font-size: 12.5px; justify-items: center; }
.coop-lbl input, .coop-join input { font: 800 16px var(--body); border: 3px solid var(--line); border-radius: 10px; padding: 6px 10px; width: 190px; text-align: center; -webkit-user-select: text; user-select: text; }
.coop-join { display: flex; gap: 8px; justify-content: center; align-items: center; }
.coop-join input { width: 110px; font-family: var(--head); font-size: 22px; letter-spacing: .18em; text-transform: uppercase; padding: 4px 8px; }
.coop-join .big-btn { font-size: 18px; padding: 7px 16px; }
.coop-or { font-size: 12.5px; font-weight: 900; color: var(--ink-2); }
.coop-err { color: var(--red); font-weight: 900; font-size: 13px; min-height: 1em; }
.coop-modal .ghost { justify-self: center; }
.coop-hud { position: fixed; z-index: 6; left: var(--side); bottom: calc(46px + env(safe-area-inset-bottom, 0px)); display: grid; gap: 6px; justify-items: start; max-width: min(300px, 70vw); }
.coop-hud .ch-top { display: flex; gap: 6px; align-items: center; }
.coop-hud .ch-code { display: flex; gap: 7px; align-items: center; background: var(--paper); border: 3px solid var(--line); border-radius: 12px; box-shadow: 0 3px 0 var(--line); padding: 2px 10px; font: inherit; color: var(--ink); }
.coop-hud .ch-code b { font-family: var(--head); font-size: 18px; letter-spacing: .12em; font-weight: 400; }
.coop-hud .ch-code small { font-size: 11px; font-weight: 900; color: var(--ink-2); }
.coop-hud .dot { width: 10px; height: 10px; border-radius: 50%; background: #48c25a; border: 2px solid var(--line); }
.coop-hud[data-conn="lost"] .dot, .coop-hud[data-conn="connecting"] .dot { background: var(--yellow); animation: chp .6s ease-in-out infinite alternate; }
.coop-hud[data-conn="off"] .dot { background: var(--red); }
@keyframes chp { to { opacity: .3; } }
.coop-hud .ch-list { display: none; gap: 3px; background: #2b3140e6; color: #fff; border: 3px solid var(--line); border-radius: 12px; padding: 6px 10px; min-width: 190px; max-height: min(30vh, 260px); overflow-y: auto; overscroll-behavior: contain; }
.coop-hud.open .ch-list { display: grid; }
.coop-hud .ch-row { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; gap: 7px; align-items: center; font-size: 13px; font-weight: 800; }
.coop-hud .ch-row i { width: 8px; height: 8px; border-radius: 50%; background: #48c25a; }
.coop-hud .ch-row.off { opacity: .5; }
.coop-hud .ch-row.off i { background: #888; }
.coop-hud .ch-row.me span { color: var(--yellow); }
.coop-hud .ch-row.bots i { background: #ffcc33; border-radius: 2px; }
.coop-hud .ch-row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.coop-hud .ch-row b { font-variant-numeric: tabular-nums; }
@media (max-width: 640px), (pointer: coarse) {
  .coop-hud { bottom: calc(var(--pad, 0px) + 10px + env(safe-area-inset-bottom, 0px)); }
  .coop-hud .ch-code b { font-size: 16px; }
  .coop-hud .icon-btn { padding: 2px 8px; font-size: 12px; }
}
`;
