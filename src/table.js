// table.js — Durable Object: una mesa de truco. Todo el estado vive en memoria.
// Es la única autoridad: valida con el motor y a cada cliente le manda solo su vista.
import { createGame, applyAction, viewFor } from './engine/game.js';

const TIMEOUT_MS = 45_000; // un cliente que no manda nada en 45 s se da por caído
const SWEEP_MS = 5_000;    // cada cuánto se revisa quién se quedó mudo
const MAX_MSG = 4096;      // largo máximo de un mensaje entrante
const MAX_NAME = 20;       // largo máximo del nombre

// Errores: `code` es para que el cliente decida qué hacer, `msg` es para mostrar.
const ERR = {
  noExiste: { code: 'no_existe', msg: 'La mesa no existe.' },
  enUso: { code: 'en_uso', msg: 'Ese código ya está en uso.' },
  invalidos: { code: 'invalidos', msg: 'Objetivo (15 o 30) o cantidad de jugadores (2, 4 o 6) inválidos.' },
  llena: { code: 'llena', msg: 'La mesa está llena.' },
  elegir: { code: 'elegir_asiento', msg: 'Hay varios asientos libres: elegí uno.' },
  ocupado: { code: 'asiento_ocupado', msg: 'Ese asiento no está libre.' },
  yaSentado: { code: 'ya_sentado', msg: 'Ya estás sentado en la mesa.' },
  noSentado: { code: 'no_sentado', msg: 'Primero tenés que sentarte (join).' },
  sinPartida: { code: 'sin_partida', msg: 'La partida todavía no empezó: faltan jugadores.' },
  pausa: { code: 'pausa', msg: 'Partida en pausa: falta un jugador.' },
  sinRevancha: { code: 'sin_revancha', msg: 'La partida no terminó.' },
  mensaje: { code: 'mensaje_invalido', msg: 'Mensaje inválido.' },
  interno: { code: 'interno', msg: 'Error interno del servidor.' },
};

function cleanName(raw) {
  const s = String(raw ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, MAX_NAME);
  return s || 'Jugador';
}

/** Mismo evento que emite el motor al repartir; el motor no lo emite en la primera mano. */
const dealEvent = (g) => ({ type: 'deal', mano: g.players[g.mano].id, handNumber: g.handNumber });

export class Table {
  constructor(ctx, env) {
    this.reset();
  }

  /** Deja la mesa como si nunca hubiera existido (el código vuelve a estar libre). */
  reset() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.config = null;     // { target, n }
    this.seats = [];        // [{ name, conn, rematch }] — conn null = asiento libre
    this.game = null;       // estado del motor (null hasta que se llenan los asientos)
    this.conns = new Set(); // conexiones abiertas: { ws, seat: número|null, lastSeen }
  }

  // ---------- entrada de una conexión ----------
  async fetch(request) {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();

    const problem = this.checkOpen(new URL(request.url));
    if (problem) {
      this.send(server, { t: 'error', code: problem.code, msg: problem.msg });
      server.close(1000, problem.code);
      return new Response(null, { status: 101, webSocket: client });
    }

    const conn = { ws: server, seat: null, lastSeen: Date.now() };
    this.conns.add(conn);
    if (!this.timer) this.timer = setInterval(() => this.sweep(), SWEEP_MS);

    server.addEventListener('message', (ev) => this.onMessage(conn, ev.data));
    server.addEventListener('close', () => this.drop(conn));
    server.addEventListener('error', () => this.drop(conn));

    this.send(server, this.presenceMsg()); // para que el cliente vea los asientos antes de sentarse
    return new Response(null, { status: 101, webSocket: client });
  }

  /** ¿Puede entrar esta conexión? Si hay que crear la mesa, la crea. Devuelve null o un error. */
  checkOpen(url) {
    const objetivo = url.searchParams.get('objetivo');
    const jugadores = url.searchParams.get('jugadores');
    const quiereCrear = objetivo !== null || jugadores !== null;

    if (this.config) return quiereCrear ? ERR.enUso : null;
    if (!quiereCrear) return ERR.noExiste;

    const target = Number(objetivo);
    const n = Number(jugadores);
    if (![15, 30].includes(target) || ![2, 4, 6].includes(n)) return ERR.invalidos;

    this.config = { target, n };
    this.seats = Array.from({ length: n }, () => ({ name: '', conn: null, rematch: false }));
    return null;
  }

  // ---------- mensajes del cliente ----------
  onMessage(conn, data) {
    if (!this.conns.has(conn)) return; // conexión ya dada de baja
    conn.lastSeen = Date.now();        // cualquier mensaje cuenta como señal de vida
    if (typeof data !== 'string' || data.length > MAX_MSG) return this.fail(conn, ERR.mensaje);

    let msg;
    try { msg = JSON.parse(data); } catch { return this.fail(conn, ERR.mensaje); }
    if (!msg || typeof msg.t !== 'string') return this.fail(conn, ERR.mensaje);

    try {
      switch (msg.t) {
        case 'ping': break; // solo sirve para actualizar lastSeen
        case 'join': this.onJoin(conn, msg); break;
        case 'action': this.onAction(conn, msg.action); break;
        case 'rematch': this.onRematch(conn); break;
        case 'stand': this.onStand(conn); break;
        default: this.fail(conn, ERR.mensaje);
      }
    } catch (e) {
      console.error('Error procesando mensaje', e);
      this.fail(conn, ERR.interno);
    }
  }

  onJoin(conn, msg) {
    if (conn.seat !== null) return this.fail(conn, ERR.yaSentado);

    const free = [];
    this.seats.forEach((s, i) => { if (!s.conn) free.push(i); });
    if (free.length === 0) return this.fail(conn, ERR.llena);

    let seat;
    if (Number.isInteger(msg.seat)) {
      if (!free.includes(msg.seat)) return this.fail(conn, ERR.ocupado);
      seat = msg.seat;
    } else if (free.length === 1 || !this.game) {
      seat = free[0]; // un solo libre, o la partida no empezó (los asientos son intercambiables)
    } else {
      return this.fail(conn, ERR.elegir); // partida en curso con varios libres: que elija
    }

    const name = cleanName(msg.name);
    const s = this.seats[seat];
    s.conn = conn;
    s.name = name;
    s.rematch = false;
    conn.seat = seat;
    if (this.game) this.game.players[seat].name = name; // retoma la partida con su nombre

    this.send(conn.ws, { t: 'joined', seat, target: this.config.target });
    this.broadcastPresence();
    if (!this.game && this.seats.every((x) => x.conn)) this.startGame();
    else if (this.game) this.broadcastState();
  }

  onAction(conn, action) {
    if (conn.seat === null) return this.fail(conn, ERR.noSentado);
    if (!this.game) return this.fail(conn, ERR.sinPartida);
    if (this.seats.some((s) => !s.conn)) return this.fail(conn, ERR.pausa);

    const res = applyAction(this.game, String(conn.seat), action);
    if (res.error) return this.fail(conn, { code: 'accion', msg: res.error });

    this.game = res.state;
    this.broadcastSeated({ t: 'events', events: res.events });
    this.broadcastState();
  }

  onRematch(conn) {
    if (conn.seat === null) return this.fail(conn, ERR.noSentado);
    if (!this.game || this.game.winner === null) return this.fail(conn, ERR.sinRevancha);

    this.seats[conn.seat].rematch = true;
    if (this.seats.every((s) => s.conn && s.rematch)) this.startGame(); // todos presentes y de acuerdo
    this.broadcastPresence();
  }

  /** Levantarse: libera el asiento pero la conexión sigue abierta (puede volver a sentarse). */
  onStand(conn) {
    if (conn.seat === null) return this.fail(conn, ERR.noSentado);
    this.freeSeat(conn);
    this.broadcastPresence();
  }

  // ---------- partida ----------
  startGame() {
    const players = this.seats.map((s, i) => ({ id: String(i), name: s.name, team: i % 2 }));
    this.game = createGame({ players, target: this.config.target });
    this.seats.forEach((s) => { s.rematch = false; });
    this.broadcastSeated({ t: 'events', events: [dealEvent(this.game)] });
    this.broadcastState();
  }

  // ---------- desconexiones ----------
  /** Da de baja una conexión: libera su asiento (con sus cartas intactas) y avisa. */
  drop(conn) {
    if (!this.conns.delete(conn)) return; // ya estaba dada de baja
    try { conn.ws.close(1000, 'bye'); } catch { /* ya cerrada */ }

    if (conn.seat !== null) this.freeSeat(conn);
    if (this.conns.size === 0) return this.reset(); // se fueron todos: la mesa se destruye
    this.broadcastPresence();
  }

  /** Libera el asiento de una conexión (sus cartas quedan intactas en la partida). */
  freeSeat(conn) {
    const s = this.seats[conn.seat];
    s.conn = null;
    s.rematch = false;
    if (!this.game) s.name = ''; // en partida se conserva el nombre para que se reconozca el asiento
    conn.seat = null;
  }

  /** Heartbeat: libera a quien lleva más de TIMEOUT_MS sin mandar nada. */
  sweep() {
    const now = Date.now();
    for (const conn of [...this.conns]) {
      if (now - conn.lastSeen > TIMEOUT_MS) this.drop(conn);
    }
  }

  // ---------- envío ----------
  send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch { /* socket cerrado */ }
  }

  fail(conn, err) {
    this.send(conn.ws, { t: 'error', code: err.code, msg: err.msg });
  }

  seatedConns() {
    return this.seats.filter((s) => s.conn).map((s) => s.conn);
  }

  presenceMsg() {
    return {
      t: 'presence',
      seats: this.seats.map((s) => ({ name: s.name, occupied: !!s.conn, rematch: s.rematch })),
    };
  }

  broadcastPresence() {
    const msg = this.presenceMsg();
    for (const c of this.conns) this.send(c.ws, msg); // incluye a quien todavía no se sentó
  }

  broadcastSeated(obj) {
    for (const c of this.seatedConns()) this.send(c.ws, obj);
  }

  broadcastState() {
    for (const c of this.seatedConns()) {
      this.send(c.ws, { t: 'state', view: viewFor(this.game, String(c.seat)) });
    }
  }
}
