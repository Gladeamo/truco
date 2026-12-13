// Utilidades para los tests (no son tests).
import assert from 'node:assert/strict';
import { createGame, applyAction } from '../src/engine/game.js';

export const C = (num, palo) => ({ palo, num });
export const play = (card) => ({ type: 'play', card });
export const envido = (call = 'envido') => ({ type: 'envido', call });
export const TRUCO = { type: 'truco' };
export const QUIERO = { type: 'quiero' };
export const NOQUIERO = { type: 'noquiero' };
export const MAZO = { type: 'mazo' };

/** Crea una partida con manos fijas. hands = [[c,c,c], [c,c,c], ...] por asiento. */
export function mk({ target = 15, n = 2, hands, mano = 0, score = [0, 0], seed = 1 } = {}) {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'J' + i, team: i % 2 }));
  const s = createGame({ players, target, seed });
  s.mano = mano;
  s.score = [...score];
  s.hand.turn = players[mano].id;
  if (hands) {
    hands.forEach((cs, i) => {
      s.hand.cards['p' + i] = cs.map((c) => ({ ...c }));
      s.hand.dealt['p' + i] = cs.map((c) => ({ ...c }));
    });
  }
  return s;
}

/** Aplica una lista de pasos [pid, accion]; falla si alguno es ilegal. */
export function run(state, steps) {
  let s = state;
  const events = [];
  for (const [pid, action] of steps) {
    const r = applyAction(s, pid, action);
    assert.ok(!r.error, `${pid} ${JSON.stringify(action)} → ${r.error}`);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}
