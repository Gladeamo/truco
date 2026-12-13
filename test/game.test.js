import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, legalActions, viewFor } from '../src/engine/game.js';
import { C, mk, run, play, envido, TRUCO, QUIERO, NOQUIERO, MAZO } from './helpers.js';

const types = (s, pid) => legalActions(s, pid).map((a) => a.type);
const has = (s, pid, type) => types(s, pid).includes(type);

// ---------- rondas, pardas y desempates ----------
test('parda en 1ª: gana quien gane la 2ª', () => {
  const s = mk({ hands: [[C(3, 'oro'), C(1, 'espada'), C(4, 'copa')], [C(3, 'copa'), C(4, 'basto'), C(5, 'copa')]] });
  const r = run(s, [
    ['p0', play(C(3, 'oro'))], ['p1', play(C(3, 'copa'))], // parda → sigue el mano
    ['p0', play(C(1, 'espada'))], ['p1', play(C(4, 'basto'))],
  ]);
  assert.deepEqual(r.state.score, [1, 0]);
});

test('parda en 2ª con la 1ª ganada: gana quien ganó la 1ª', () => {
  const s = mk({ hands: [[C(1, 'espada'), C(3, 'oro'), C(4, 'copa')], [C(4, 'basto'), C(3, 'copa'), C(5, 'copa')]] });
  const r = run(s, [
    ['p0', play(C(1, 'espada'))], ['p1', play(C(4, 'basto'))],
    ['p0', play(C(3, 'oro'))], ['p1', play(C(3, 'copa'))],
  ]);
  assert.deepEqual(r.state.score, [1, 0]);
});

test('parda en 3ª (una ganada cada uno): gana quien ganó la 1ª', () => {
  const s = mk({ hands: [[C(1, 'espada'), C(4, 'copa'), C(6, 'oro')], [C(4, 'basto'), C(7, 'espada'), C(6, 'copa')]] });
  const r = run(s, [
    ['p0', play(C(1, 'espada'))], ['p1', play(C(4, 'basto'))], // gana p0
    ['p0', play(C(4, 'copa'))], ['p1', play(C(7, 'espada'))], // gana p1, abre la 3ª
    ['p1', play(C(6, 'copa'))], ['p0', play(C(6, 'oro'))], // parda
  ]);
  assert.deepEqual(r.state.score, [1, 0]);
});

test('pardas en 1ª y 2ª: decide la 3ª', () => {
  const s = mk({ hands: [[C(3, 'oro'), C(2, 'oro'), C(4, 'oro')], [C(3, 'copa'), C(2, 'copa'), C(5, 'copa')]] });
  const r = run(s, [
    ['p0', play(C(3, 'oro'))], ['p1', play(C(3, 'copa'))],
    ['p0', play(C(2, 'oro'))], ['p1', play(C(2, 'copa'))],
    ['p0', play(C(4, 'oro'))], ['p1', play(C(5, 'copa'))],
  ]);
  assert.deepEqual(r.state.score, [0, 1]);
});

test('tres pardas: gana el mano', () => {
  for (const mano of [0, 1]) {
    const s = mk({ mano, hands: [[C(3, 'oro'), C(2, 'oro'), C(4, 'oro')], [C(3, 'copa'), C(2, 'copa'), C(4, 'copa')]] });
    const order = mano === 0 ? ['p0', 'p1'] : ['p1', 'p0'];
    const hand = { p0: 'oro', p1: 'copa' };
    const steps = [];
    for (const n of [3, 2, 4]) for (const pid of order) steps.push([pid, play(C(n, hand[pid]))]);
    const r = run(s, steps);
    const expected = [0, 0];
    expected[mano] = 1;
    assert.deepEqual(r.state.score, expected);
  }
});

test('quien gana una ronda juega primero la siguiente', () => {
  const s = mk({ hands: [[C(4, 'copa'), C(5, 'copa'), C(6, 'copa')], [C(1, 'espada'), C(4, 'oro'), C(5, 'oro')]] });
  const r = run(s, [['p0', play(C(4, 'copa'))], ['p1', play(C(1, 'espada'))]]);
  assert.equal(r.state.hand.turn, 'p1');
  assert.deepEqual(types(r.state, 'p0'), []);
  assert.ok(has(r.state, 'p1', 'play'));
});

test('ganar dos rondas seguidas termina la mano (con puntos del truco)', () => {
  const s = mk({ hands: [[C(1, 'espada'), C(1, 'basto'), C(4, 'copa')], [C(4, 'basto'), C(5, 'copa'), C(6, 'copa')]] });
  const r = run(s, [
    ['p0', TRUCO], ['p1', QUIERO],
    ['p0', play(C(1, 'espada'))], ['p1', play(C(4, 'basto'))],
    ['p0', play(C(1, 'basto'))], ['p1', play(C(5, 'copa'))],
  ]);
  assert.deepEqual(r.state.score, [2, 0]);
});

test('rotación del mano: 1v1 se alternan', () => {
  let s = mk();
  assert.equal(s.mano, 0);
  s = run(s, [['p0', MAZO]]).state;
  assert.equal(s.mano, 1);
  assert.equal(s.hand.turn, 'p1');
  s = run(s, [['p1', MAZO]]).state;
  assert.equal(s.mano, 0);
  assert.equal(s.hand.turn, 'p0');
});

test('rotación del mano en 4 jugadores: un lugar a la derecha', () => {
  let s = mk({ n: 4 });
  const seq = [];
  for (let i = 0; i < 5; i++) {
    s = run(s, [[s.hand.turn, MAZO]]).state;
    seq.push(s.mano);
    assert.equal(s.hand.turn, 'p' + s.mano);
  }
  assert.deepEqual(seq, [1, 2, 3, 0, 1]);
});

test('4 jugadores: orden de turnos y ganador de ronda por equipo', () => {
  const s = mk({
    n: 4,
    hands: [[C(4, 'copa'), C(5, 'copa'), C(6, 'copa')], [C(1, 'espada'), C(4, 'oro'), C(5, 'oro')],
      [C(12, 'copa'), C(4, 'basto'), C(5, 'basto')], [C(3, 'oro'), C(4, 'espada'), C(5, 'espada')]],
  });
  const r = run(s, [
    ['p0', play(C(4, 'copa'))], ['p1', play(C(1, 'espada'))],
    ['p2', play(C(12, 'copa'))], ['p3', play(C(3, 'oro'))],
  ]);
  assert.equal(r.state.hand.turn, 'p1'); // ganó p1 con el 1 de espada
  assert.equal(r.events.find((e) => e.type === 'roundEnd').winnerTeam, 1);
});

// ---------- truco: cantos y no quiero ----------
test('no quiero al truco / retruco / vale cuatro', () => {
  let r = run(mk(), [['p0', TRUCO], ['p1', NOQUIERO]]);
  assert.deepEqual(r.state.score, [1, 0]);
  r = run(mk(), [['p0', TRUCO], ['p1', TRUCO], ['p0', NOQUIERO]]);
  assert.deepEqual(r.state.score, [0, 2]);
  r = run(mk(), [['p0', TRUCO], ['p1', TRUCO], ['p0', TRUCO], ['p1', NOQUIERO]]);
  assert.deepEqual(r.state.score, [3, 0]);
});

test('quién puede subir el truco', () => {
  const s = mk({ hands: [[C(1, 'espada'), C(3, 'oro'), C(4, 'copa')], [C(4, 'basto'), C(5, 'copa'), C(6, 'copa')]] });
  let r = run(s, [['p0', TRUCO]]);
  assert.deepEqual(types(r.state, 'p0'), []); // el que cantó espera
  assert.ok(!has(r.state, 'p1', 'play')); // y el otro tiene que responder
  r = run(r.state, [['p1', QUIERO], ['p0', play(C(1, 'espada'))]]);
  assert.ok(has(r.state, 'p1', 'truco')); // p1 dijo quiero: puede subir
  r = run(r.state, [['p1', TRUCO], ['p0', QUIERO]]); // retruco aceptado: ahora sube p0
  assert.ok(!has(r.state, 'p1', 'truco'));
  r = run(r.state, [['p1', play(C(4, 'basto'))]]); // gana p0 con el 1 de espada
  assert.ok(has(r.state, 'p0', 'truco'));
  r = run(r.state, [['p0', TRUCO], ['p1', NOQUIERO]]);
  assert.deepEqual(r.state.score, [3, 0]); // vale cuatro rechazado: 3 (retruco aceptado)
});

test('sin truco cantado, cualquiera puede cantarlo en su turno; en vale cuatro ya no se sube', () => {
  let s = mk();
  assert.ok(has(s, 'p0', 'truco'));
  s = run(s, [['p0', TRUCO], ['p1', TRUCO], ['p0', TRUCO], ['p1', QUIERO]]).state;
  assert.ok(!has(s, 'p0', 'truco') && !has(s, 'p1', 'truco'));
});

// ---------- mazo ----------
test('irse al mazo: 1 punto, o el valor del truco aceptado', () => {
  let r = run(mk(), [['p0', MAZO]]);
  assert.deepEqual(r.state.score, [0, 1]);
  r = run(mk(), [['p0', TRUCO], ['p1', TRUCO], ['p0', QUIERO], ['p0', MAZO]]);
  assert.deepEqual(r.state.score, [0, 3]); // retruco aceptado
});

test('mazo con truco pendiente cuenta como no quiero; con envido pendiente es ilegal', () => {
  let r = run(mk(), [['p0', TRUCO], ['p1', MAZO]]);
  assert.deepEqual(r.state.score, [1, 0]);
  r = run(mk(), [['p0', envido()]]);
  assert.ok(!has(r.state, 'p1', 'mazo'));
});

// ---------- envido y truco combinados (§4.4) ----------
test('el mano tira carta, el otro canta truco: el mano puede cantar envido primero', () => {
  const STRONG = [C(7, 'espada'), C(6, 'espada'), C(1, 'oro')];
  const WEAK = [C(4, 'copa'), C(5, 'basto'), C(12, 'oro')];
  let s = mk({ hands: [STRONG, WEAK] });
  s = run(s, [['p0', play(C(1, 'oro'))], ['p1', TRUCO]]).state;
  assert.ok(has(s, 'p0', 'envido')); // opción de envido
  assert.deepEqual(legalActions(s, 'p0').filter((a) => a.type === 'envido').map((a) => a.call), ['envido', 'real', 'falta']);
  assert.ok(has(s, 'p0', 'quiero') && has(s, 'p0', 'noquiero') && has(s, 'p0', 'truco'));

  s = run(s, [['p0', envido()]]).state;
  assert.deepEqual(types(s, 'p0'), []); // espera la respuesta
  assert.ok(has(s, 'p1', 'quiero') && !has(s, 'p1', 'truco')); // p1 responde el envido, no el truco
  s = run(s, [['p1', QUIERO]]).state;
  assert.deepEqual(s.score, [2, 0]); // gana p0 (33)

  // vuelve la pregunta del truco, y el envido ya no está
  assert.deepEqual(types(s, 'p0').sort(), ['mazo', 'noquiero', 'quiero', 'truco']);
  s = run(s, [['p0', QUIERO]]).state;
  assert.ok(has(s, 'p1', 'play'));
});

test('el envido no se puede cantar con truco aceptado, ni en la 2ª ronda, ni dos veces', () => {
  let s = mk();
  s = run(s, [['p0', TRUCO], ['p1', QUIERO]]).state;
  assert.ok(!has(s, 'p0', 'envido'));

  const t = mk({ hands: [[C(1, 'espada'), C(3, 'oro'), C(4, 'copa')], [C(4, 'basto'), C(5, 'copa'), C(6, 'copa')]] });
  const r = run(t, [['p0', play(C(1, 'espada'))], ['p1', play(C(4, 'basto'))]]);
  assert.ok(!has(r.state, 'p0', 'envido')); // ya es la 2ª ronda
  assert.ok(has(r.state, 'p0', 'truco')); // el truco sí

  const u = run(mk(), [['p0', envido()], ['p1', NOQUIERO]]);
  assert.ok(!has(u.state, 'p0', 'envido'));
});

test('"quiero retruco" acepta el truco y cierra la puerta al envido', () => {
  let s = run(mk(), [['p0', TRUCO]]).state;
  assert.ok(has(s, 'p1', 'envido')); // antes de responder, sí
  s = run(s, [['p1', TRUCO]]).state; // quiero retruco
  assert.ok(!has(s, 'p0', 'envido'));
});

test('el segundo jugador de la 1ª ronda puede cantar envido en su turno', () => {
  const base = mk({ hands: [[C(4, 'copa'), C(5, 'copa'), C(6, 'copa')], [C(1, 'espada'), C(1, 'basto'), C(4, 'oro')]] });
  const s = run(base, [['p0', play(C(4, 'copa'))]]).state;
  assert.ok(has(s, 'p1', 'envido'));
});

test('truco pendiente: el envido cantado por quien responde lo resuelve antes del truco y puede cerrar la partida', () => {
  const STRONG = [C(7, 'espada'), C(6, 'espada'), C(1, 'oro')];
  const WEAK = [C(4, 'copa'), C(5, 'basto'), C(12, 'oro')];
  const s = mk({ hands: [WEAK, STRONG], score: [0, 13] });
  const r = run(s, [['p0', TRUCO], ['p1', envido()], ['p0', QUIERO]]);
  assert.equal(r.state.winner, 1); // 13 + 2 = 15: nunca se juega el truco
  assert.equal(r.state.hand, null);
});

// ---------- fin de partida ----------
test('fin de partida por envido (no quiero)', () => {
  const r = run(mk({ score: [14, 0] }), [['p0', envido()], ['p1', NOQUIERO]]);
  assert.equal(r.state.winner, 0);
  assert.deepEqual(r.state.score, [15, 0]);
  assert.ok(r.events.some((e) => e.type === 'gameEnd'));
});

test('fin de partida por truco (no quiero y por rondas)', () => {
  let r = run(mk({ score: [14, 0] }), [['p0', TRUCO], ['p1', NOQUIERO]]);
  assert.equal(r.state.winner, 0);

  const s = mk({ score: [0, 13], hands: [[C(4, 'copa'), C(5, 'copa'), C(6, 'copa')], [C(1, 'espada'), C(1, 'basto'), C(4, 'oro')]] });
  r = run(s, [
    ['p0', TRUCO], ['p1', QUIERO],
    ['p0', play(C(4, 'copa'))], ['p1', play(C(1, 'espada'))],
    ['p1', play(C(1, 'basto'))], ['p0', play(C(5, 'copa'))],
  ]);
  assert.equal(r.state.winner, 1);
  assert.deepEqual(r.state.score, [0, 15]);
});

test('terminada la partida no se aceptan acciones', () => {
  const r = run(mk({ score: [14, 0] }), [['p0', MAZO]]); // p1 +1 → no termina
  assert.equal(r.state.winner, null);
  const f = run(mk({ score: [14, 0] }), [['p0', TRUCO], ['p1', NOQUIERO]]);
  assert.deepEqual(legalActions(f.state, 'p0'), []);
  assert.ok(applyAction(f.state, 'p0', MAZO).error);
});

// ---------- validaciones, pureza y vista ----------
test('acciones ilegales devuelven error y no modifican el estado', () => {
  const s = mk({ hands: [[C(4, 'copa'), C(5, 'copa'), C(6, 'copa')], [C(1, 'espada'), C(1, 'basto'), C(4, 'oro')]] });
  const antes = JSON.stringify(s);
  assert.ok(applyAction(s, 'p1', play(C(1, 'espada'))).error); // no es su turno
  assert.ok(applyAction(s, 'p0', play(C(1, 'espada'))).error); // carta que no tiene
  assert.ok(applyAction(s, 'p0', QUIERO).error); // nada que responder
  assert.ok(applyAction(s, 'zzz', MAZO).error); // jugador inexistente
  assert.ok(applyAction(s, 'p0', { type: 'volar' }).error);
  assert.ok(applyAction(s, 'p0', null).error);
  assert.equal(JSON.stringify(s), antes);
});

test('applyAction no muta el estado de entrada', () => {
  const s = mk();
  const antes = JSON.stringify(s);
  const r = applyAction(s, 'p0', TRUCO);
  assert.ok(!r.error);
  assert.equal(JSON.stringify(s), antes);
  assert.notEqual(JSON.stringify(r.state), antes);
});

test('la misma semilla y las mismas acciones dan el mismo resultado', () => {
  const a = run(mk({ seed: 5 }), [['p0', MAZO], ['p1', MAZO]]).state;
  const b = run(mk({ seed: 5 }), [['p0', MAZO], ['p1', MAZO]]).state;
  assert.deepEqual(a, b);
});

test('handEnd informa las cartas de envido no jugadas del ganador', () => {
  const s = mk({ hands: [[C(7, 'espada'), C(6, 'espada'), C(1, 'oro')], [C(4, 'copa'), C(5, 'basto'), C(12, 'oro')]] });
  const r = run(s, [
    ['p0', envido()], ['p1', QUIERO],
    ['p0', play(C(1, 'oro'))], ['p1', play(C(4, 'copa'))],
    ['p0', play(C(7, 'espada'))], ['p1', play(C(5, 'basto'))],
  ]);
  const end = r.events.find((e) => e.type === 'handEnd');
  assert.equal(end.winnerTeam, 0);
  assert.deepEqual(end.envidoShow, { pid: 'p0', value: 33, cards: [C(6, 'espada')] }); // el 7 ya se jugó
  assert.deepEqual(r.state.score, [3, 0]); // 2 de envido + 1 de truco
});

test('viewFor no filtra cartas ocultas ni la semilla', () => {
  const s = mk({ hands: [[C(4, 'copa'), C(5, 'copa'), C(6, 'copa')], [C(1, 'espada'), C(1, 'basto'), C(4, 'oro')]] });
  const v0 = viewFor(s, 'p0');
  const json = JSON.stringify(v0);
  assert.deepEqual(v0.hand.myCards, [C(4, 'copa'), C(5, 'copa'), C(6, 'copa')]);
  assert.deepEqual(v0.hand.counts, { p0: 3, p1: 3 });
  for (const c of s.hand.cards.p1) assert.ok(!json.includes(JSON.stringify(c)), 'se coló una carta de p1');
  assert.ok(!('seed' in v0));
  assert.ok(!json.includes('dealt'));
  assert.equal(v0.phase, 'play');
  assert.equal(v0.hand.awaiting, 'p0');
  assert.ok(v0.hand.legal.some((a) => a.type === 'play'));
  const v1 = viewFor(s, 'p1');
  assert.deepEqual(v1.hand.legal, []); // no es su turno
});

test('viewFor indica la fase: envido y truco pendientes', () => {
  let s = run(mk(), [['p0', TRUCO]]).state;
  let v = viewFor(s, 'p1');
  assert.equal(v.phase, 'truco');
  assert.equal(v.hand.awaiting, 'p1');
  s = run(s, [['p1', envido()]]).state;
  v = viewFor(s, 'p0');
  assert.equal(v.phase, 'envido');
  assert.equal(v.hand.awaiting, 'p0');
});
