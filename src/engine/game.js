// game.js — motor de reglas del truco. Puro: sin red, sin I/O.
// Interfaz: createGame, applyAction, legalActions, viewFor.
import { buildDeck, shuffle, sameCard } from './cards.js';
import {
  CALLS, canAddCall, acceptedPoints, rejectedPoints, resolveEnvido, envidoInfo,
} from './envido.js';
import {
  TRUCO_POINTS, TRUCO_NAMES, noQuieroPoints, roundResult, handWinner,
} from './truco.js';

const HAND_SIZE = 3;

// ---------- helpers ----------
const seatOf = (s, pid) => s.players.findIndex((p) => p.id === pid);
const teamOf = (s, pid) => s.players[seatOf(s, pid)].team;
/** Siguiente asiento (a la derecha). Con equipos alternados es del equipo contrario. */
const nextId = (s, pid) => s.players[(seatOf(s, pid) + 1) % s.players.length].id;
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- creación ----------
/**
 * createGame({ players: [{id, name, team}], target, seed? }) → estado.
 * Los jugadores van en orden de asiento y los equipos (0/1) se alternan.
 * `seed` es opcional (agregado al SPEC para tests deterministas).
 */
export function createGame({ players, target, seed }) {
  if (![2, 4, 6].includes(players?.length)) throw new Error('Se juega de a 2, 4 o 6 jugadores');
  if (![15, 30].includes(target)) throw new Error('El objetivo debe ser 15 o 30');
  players.forEach((p, i) => {
    if (p.team !== i % 2) throw new Error('Los equipos (0/1) deben alternarse por asiento');
  });
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error('Ids repetidos');
  const state = {
    target,
    players: players.map((p) => ({ id: p.id, name: p.name, team: p.team })),
    score: [0, 0],
    mano: 0, // índice de asiento del mano
    seed: (seed ?? Math.floor(Math.random() * 4294967296)) | 0,
    winner: null, // equipo ganador de la partida
    handNumber: 0,
    hand: null,
  };
  dealHand(state);
  return state;
}

function dealHand(s) {
  const { deck, seed } = shuffle(buildDeck(), s.seed);
  s.seed = seed;
  s.handNumber += 1;
  const cards = {};
  const dealt = {};
  s.players.forEach((p, i) => {
    const mine = deck.slice(i * HAND_SIZE, (i + 1) * HAND_SIZE);
    cards[p.id] = mine.map((c) => ({ ...c })); // cartas que le quedan en mano
    dealt[p.id] = mine.map((c) => ({ ...c })); // las 3 originales (para el envido)
  });
  s.hand = {
    cards,
    dealt,
    rounds: [], // rondas terminadas: { plays:[{pid,card}], winner: equipo|null }
    plays: [], // ronda en curso
    turn: s.players[s.mano].id,
    envido: { status: 'none', chain: [], from: null, to: null, accepted: false, winner: null, points: 0 },
    truco: { level: 0, owner: null, pending: null, from: null, to: null },
  };
}

// ---------- acciones legales ----------
const envidoAvailable = (h) =>
  h.rounds.length === 0 && h.envido.status === 'none' && h.truco.level === 0;

function sameAction(a, b) {
  if (a.type !== b.type) return false;
  if (a.type === 'play') return sameCard(a.card, b.card);
  if (a.type === 'envido') return a.call === b.call;
  return true;
}

export function legalActions(state, playerId) {
  if (state.winner !== null || !state.hand) return [];
  if (seatOf(state, playerId) === -1) return [];
  const h = state.hand;
  const team = teamOf(state, playerId);
  const acts = [];
  const envidoCalls = () => CALLS.filter((c) => canAddCall(h.envido.chain, c))
    .map((call) => ({ type: 'envido', call }));

  // 1) Envido sin responder: solo responde el destinatario.
  if (h.envido.status === 'open') {
    if (h.envido.to !== playerId) return [];
    return [{ type: 'quiero' }, { type: 'noquiero' }, ...envidoCalls()];
  }

  // 2) Truco sin responder.
  if (h.truco.pending !== null) {
    if (h.truco.to !== playerId) return [];
    acts.push({ type: 'quiero' }, { type: 'noquiero' });
    if (h.truco.pending < 3) acts.push({ type: 'truco' }); // "quiero retruco", etc.
    if (envidoAvailable(h)) acts.push(...envidoCalls()); // "el envido está primero"
    acts.push({ type: 'mazo' }); // equivale a "no quiero"
    return acts;
  }

  // 3) Turno normal.
  if (h.turn !== playerId) return [];
  for (const card of h.cards[playerId]) acts.push({ type: 'play', card: { ...card } });
  if (envidoAvailable(h)) acts.push(...envidoCalls());
  const t = h.truco;
  if (t.level < 3 && (t.level === 0 || t.owner === team)) acts.push({ type: 'truco' });
  acts.push({ type: 'mazo' });
  return acts;
}

// ---------- aplicar acciones ----------
export function applyAction(state, playerId, action) {
  if (!action || typeof action.type !== 'string') return { error: 'Acción inválida' };
  if (state.winner !== null) return { error: 'La partida ya terminó' };
  if (seatOf(state, playerId) === -1) return { error: 'Jugador desconocido' };
  const legal = legalActions(state, playerId);
  if (legal.length === 0) return { error: 'No te toca actuar' };
  if (!legal.some((a) => sameAction(a, action))) return { error: 'Acción ilegal en este momento' };

  const s = clone(state);
  const events = [];
  const h = s.hand;
  switch (action.type) {
    case 'play': doPlay(s, playerId, action.card, events); break;
    case 'envido': doEnvidoCall(s, playerId, action.call, events); break;
    case 'truco': doTruco(s, playerId, events); break;
    case 'quiero': h.envido.status === 'open'
      ? doEnvidoAnswer(s, playerId, true, events)
      : doTrucoAnswer(s, playerId, true, events); break;
    case 'noquiero': h.envido.status === 'open'
      ? doEnvidoAnswer(s, playerId, false, events)
      : doTrucoAnswer(s, playerId, false, events); break;
    case 'mazo': doMazo(s, playerId, events); break;
  }
  return { state: s, events };
}

function doPlay(s, pid, card, events) {
  const h = s.hand;
  const mine = h.cards[pid];
  mine.splice(mine.findIndex((c) => sameCard(c, card)), 1);
  const played = { palo: card.palo, num: card.num };
  h.plays.push({ pid, card: played });
  events.push({ type: 'play', pid, card: played });
  if (h.plays.length < s.players.length) {
    h.turn = nextId(s, pid);
    return;
  }
  // Ronda completa.
  const res = roundResult(h.plays, (id) => teamOf(s, id));
  h.rounds.push({ plays: h.plays, winner: res.winnerTeam });
  h.plays = [];
  events.push({ type: 'roundEnd', round: h.rounds.length, winnerTeam: res.winnerTeam, winnerPid: res.winnerPid });
  const manoTeam = s.players[s.mano].team;
  const w = handWinner(h.rounds.map((r) => r.winner), manoTeam);
  if (w !== null) {
    finishHand(s, w, TRUCO_POINTS[h.truco.level], 'rounds', events);
  } else {
    h.turn = res.winnerPid ?? s.players[s.mano].id; // parda → juega el mano
  }
}

function doEnvidoCall(s, pid, call, events) {
  const e = s.hand.envido;
  const raise = e.status === 'open';
  e.chain.push(call);
  e.status = 'open';
  e.from = pid;
  e.to = nextId(s, pid);
  events.push({ type: 'envido', pid, call, raise });
}

function doEnvidoAnswer(s, pid, accepted, events) {
  const h = s.hand;
  const e = h.envido;
  events.push({ type: 'answer', topic: 'envido', pid, accepted });
  let team;
  if (!accepted) {
    team = teamOf(s, e.from);
    const points = rejectedPoints(e.chain);
    e.accepted = false;
    e.points = points;
    s.score[team] += points;
    events.push({ type: 'envidoResult', accepted: false, team, points, score: [...s.score] });
  } else {
    const order = s.players.map((_, i) => s.players[(s.mano + i) % s.players.length].id);
    const { said, winner } = resolveEnvido(order, h.dealt);
    const points = acceptedPoints(e.chain, s.target, s.score); // antes de sumar
    team = teamOf(s, winner);
    e.accepted = true;
    e.winner = winner;
    e.points = points;
    s.score[team] += points;
    events.push({ type: 'envidoResult', accepted: true, said, winner, team, points, score: [...s.score] });
  }
  e.status = 'done';
  if (s.score[team] >= s.target) endGame(s, team, events, envidoShow(s)); // la partida termina acá
}

function doTruco(s, pid, events) {
  const t = s.hand.truco;
  const raise = t.pending !== null;
  if (raise) {
    // "Quiero retruco": acepta el canto pendiente y sube.
    t.level = t.pending;
    t.owner = teamOf(s, pid);
    t.pending = t.level + 1;
  } else {
    t.pending = t.level + 1;
  }
  t.from = pid;
  t.to = nextId(s, pid);
  events.push({ type: 'truco', pid, level: t.pending, name: TRUCO_NAMES[t.pending], raise });
}

function doTrucoAnswer(s, pid, accepted, events) {
  const t = s.hand.truco;
  events.push({ type: 'answer', topic: 'truco', pid, accepted });
  if (accepted) {
    t.level = t.pending;
    t.owner = teamOf(s, pid);
    t.pending = null;
    t.from = null;
    t.to = null;
  } else {
    finishHand(s, teamOf(s, t.from), noQuieroPoints(t.pending), 'noquiero', events);
  }
}

function doMazo(s, pid, events) {
  const t = s.hand.truco;
  events.push({ type: 'mazo', pid });
  if (t.pending !== null) {
    finishHand(s, 1 - teamOf(s, pid), noQuieroPoints(t.pending), 'mazo', events);
  } else {
    finishHand(s, 1 - teamOf(s, pid), TRUCO_POINTS[t.level], 'mazo', events);
  }
}

// ---------- fin de mano / partida ----------
/** Cartas del envido ganador que no se jugaron (para la animación de la UI). */
function envidoShow(s) {
  const h = s.hand;
  if (!h.envido.accepted) return null;
  const pid = h.envido.winner;
  const info = envidoInfo(h.dealt[pid]);
  const played = [...h.rounds.flatMap((r) => r.plays), ...h.plays]
    .filter((p) => p.pid === pid).map((p) => p.card);
  return { pid, value: info.value, cards: info.cards.filter((c) => !played.some((p) => sameCard(p, c))) };
}

function finishHand(s, team, points, reason, events) {
  const h = s.hand;
  const show = envidoShow(s);
  s.score[team] += points;
  events.push({
    type: 'handEnd', winnerTeam: team, points, reason,
    rounds: clone(h.rounds), plays: clone(h.plays), envidoShow: show, score: [...s.score],
  });
  if (s.score[team] >= s.target) {
    endGame(s, team, events);
    return;
  }
  s.mano = (s.mano + 1) % s.players.length; // rota un lugar a la derecha
  dealHand(s);
  events.push({ type: 'deal', mano: s.players[s.mano].id, handNumber: s.handNumber });
}

function endGame(s, team, events, show = null) {
  s.winner = team;
  s.hand = null;
  events.push({ type: 'gameEnd', winnerTeam: team, score: [...s.score], envidoShow: show });
}

// ---------- vista por jugador ----------
/** Vista sin información oculta: solo tus cartas y lo visible en la mesa. */
export function viewFor(state, playerId) {
  const seat = seatOf(state, playerId);
  const view = {
    target: state.target,
    players: clone(state.players),
    score: [...state.score],
    mano: state.players[state.mano].id,
    winner: state.winner,
    handNumber: state.handNumber,
    me: playerId,
    myTeam: seat === -1 ? null : state.players[seat].team,
    phase: 'over',
    hand: null,
  };
  const h = state.hand;
  if (!h) return view;
  const counts = {};
  for (const p of state.players) counts[p.id] = h.cards[p.id].length;
  const phase = h.envido.status === 'open' ? 'envido' : h.truco.pending !== null ? 'truco' : 'play';
  const awaiting = phase === 'envido' ? h.envido.to : phase === 'truco' ? h.truco.to : h.turn;
  view.phase = phase;
  view.hand = {
    myCards: clone(h.cards[playerId] ?? []),
    counts,
    rounds: clone(h.rounds),
    plays: clone(h.plays),
    turn: h.turn,
    awaiting,
    envido: clone(h.envido),
    truco: clone(h.truco),
    legal: legalActions(state, playerId),
  };
  return view;
}
