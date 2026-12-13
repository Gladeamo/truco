import test from 'node:test';
import assert from 'node:assert/strict';
import { envidoValue, canAddCall } from '../src/engine/envido.js';
import { legalActions } from '../src/engine/game.js';
import { C, mk, run, envido, QUIERO, NOQUIERO } from './helpers.js';

const STRONG = [C(7, 'espada'), C(6, 'espada'), C(1, 'oro')]; // 33
const WEAK = [C(4, 'copa'), C(5, 'basto'), C(12, 'oro')]; // 5

test('valor del envido', () => {
  assert.equal(envidoValue([C(7, 'espada'), C(6, 'espada'), C(1, 'oro')]), 33);
  assert.equal(envidoValue([C(12, 'oro'), C(11, 'oro'), C(3, 'copa')]), 20); // figuras valen 0
  assert.equal(envidoValue([C(12, 'oro'), C(5, 'oro'), C(3, 'copa')]), 25);
  assert.equal(envidoValue([C(7, 'oro'), C(6, 'copa'), C(5, 'basto')]), 7); // sin dos del mismo palo
  assert.equal(envidoValue([C(12, 'oro'), C(11, 'copa'), C(10, 'basto')]), 0);
  assert.equal(envidoValue([C(7, 'espada'), C(6, 'espada'), C(5, 'espada')]), 33); // tres del mismo palo
  assert.equal(envidoValue([C(12, 'espada'), C(5, 'espada'), C(4, 'espada')]), 29);
  assert.equal(envidoValue([C(7, 'oro'), C(6, 'oro'), C(7, 'copa')]), 33); // la pareja gana a la carta alta
});

test('empate de envido lo gana el mano', () => {
  const a = [C(7, 'oro'), C(1, 'oro'), C(4, 'copa')]; // 28
  const b = [C(7, 'copa'), C(1, 'copa'), C(4, 'basto')]; // 28
  for (const mano of [0, 1]) {
    const s = mk({ hands: [a, b], mano });
    const first = 'p' + mano;
    const second = 'p' + (1 - mano);
    const r = run(s, [[first, envido()], [second, QUIERO]]);
    const res = r.events.find((e) => e.type === 'envidoResult');
    assert.equal(res.winner, first);
    assert.deepEqual(res.said, [{ pid: first, value: 28 }, { pid: second, value: null }]); // "son buenas"
  }
});

test('el segundo dice su número solo si supera al mano', () => {
  const s = mk({ hands: [WEAK, STRONG] });
  const r = run(s, [['p0', envido()], ['p1', QUIERO]]);
  const res = r.events.find((e) => e.type === 'envidoResult');
  assert.deepEqual(res.said, [{ pid: 'p0', value: 5 }, { pid: 'p1', value: 33 }]);
  assert.equal(res.winner, 'p1');
  assert.deepEqual(r.state.score, [0, 2]);
});

test('canAddCall: cadena válida e inválida', () => {
  assert.ok(canAddCall([], 'envido') && canAddCall([], 'real') && canAddCall([], 'falta'));
  assert.ok(canAddCall(['envido'], 'envido'));
  assert.ok(canAddCall(['envido', 'envido'], 'real'));
  assert.ok(canAddCall(['envido', 'envido', 'real'], 'falta'));
  assert.ok(!canAddCall(['envido', 'envido'], 'envido')); // máx. 2 envidos
  assert.ok(!canAddCall(['real'], 'envido')); // no se puede bajar
  assert.ok(!canAddCall(['real'], 'real')); // real solo una vez
  assert.ok(!canAddCall(['falta'], 'falta') && !canAddCall(['falta'], 'real')); // falta cierra
  assert.ok(!canAddCall(['envido', 'falta'], 'envido'));
});

test('el motor ofrece solo cantos válidos en cada paso de la cadena', () => {
  const calls = (s, pid) => legalActions(s, pid).filter((a) => a.type === 'envido').map((a) => a.call);
  let s = mk();
  assert.deepEqual(calls(s, 'p0'), ['envido', 'real', 'falta']);
  s = run(s, [['p0', envido('envido')]]).state;
  assert.deepEqual(calls(s, 'p1'), ['envido', 'real', 'falta']);
  assert.deepEqual(legalActions(s, 'p0'), []); // el que cantó espera
  s = run(s, [['p1', envido('envido')]]).state;
  assert.deepEqual(calls(s, 'p0'), ['real', 'falta']);
  s = run(s, [['p0', envido('real')]]).state;
  assert.deepEqual(calls(s, 'p1'), ['falta']);
  s = run(s, [['p1', envido('falta')]]).state;
  assert.deepEqual(calls(s, 'p0'), []);
  assert.deepEqual(legalActions(s, 'p0').map((a) => a.type), ['quiero', 'noquiero']);
});

test('falta envido: contra 15, contra 30 y en malas', () => {
  const casos = [
    { target: 15, score: [10, 3], esperado: [10, 8] }, // falta = 5
    { target: 30, score: [20, 5], esperado: [20, 15] }, // falta = 10
    { target: 30, score: [12, 3], esperado: [12, 21] }, // en malas: falta = 18 (contra 30)
  ];
  for (const { target, score, esperado } of casos) {
    const s = mk({ hands: [WEAK, STRONG], target, score });
    const r = run(s, [['p0', envido('falta')], ['p1', QUIERO]]);
    assert.deepEqual(r.state.score, esperado);
  }
});

test('falta envido aceptado vale solo la falta (no suma lo anterior)', () => {
  const s = mk({ hands: [WEAK, STRONG], target: 15, score: [10, 3] });
  const r = run(s, [['p0', envido('envido')], ['p1', envido('falta')], ['p0', QUIERO]]);
  assert.deepEqual(r.state.score, [10, 8]);
});

test('el que va ganando gana el falta envido y termina la partida', () => {
  const s = mk({ hands: [STRONG, WEAK], target: 30, score: [12, 3] });
  const r = run(s, [['p0', envido('falta')], ['p1', QUIERO]]);
  assert.equal(r.state.winner, 0);
  assert.equal(r.state.hand, null);
  assert.deepEqual(r.state.score, [30, 3]);
  assert.ok(r.events.some((e) => e.type === 'gameEnd'));
  assert.ok(!r.events.some((e) => e.type === 'deal')); // no se reparte otra mano
});

test('no quiero en envido: puntos según la cadena', () => {
  const casos = [
    { pasos: [['p0', envido('envido')], ['p1', NOQUIERO]], esperado: [1, 0] },
    { pasos: [['p0', envido('envido')], ['p1', envido('envido')], ['p0', NOQUIERO]], esperado: [0, 2] },
    { pasos: [['p0', envido('envido')], ['p1', envido('real')], ['p0', NOQUIERO]], esperado: [0, 2] },
    { pasos: [['p0', envido('real')], ['p1', envido('falta')], ['p0', NOQUIERO]], esperado: [0, 3] },
    { pasos: [['p0', envido('envido')], ['p1', envido('envido')], ['p0', envido('real')], ['p1', NOQUIERO]], esperado: [4, 0] },
    { pasos: [['p0', envido('envido')], ['p1', envido('falta')], ['p0', NOQUIERO]], esperado: [0, 2] },
    { pasos: [['p0', envido('falta')], ['p1', NOQUIERO]], esperado: [1, 0] },
  ];
  for (const { pasos, esperado } of casos) {
    const r = run(mk({ hands: [WEAK, STRONG] }), pasos);
    assert.deepEqual(r.state.score, esperado, JSON.stringify(pasos));
  }
});

test('envido aceptado suma la cadena (envido+envido+real = 7)', () => {
  const s = mk({ hands: [STRONG, WEAK] });
  const r = run(s, [['p0', envido('envido')], ['p1', envido('envido')], ['p0', envido('real')], ['p1', QUIERO]]);
  assert.deepEqual(r.state.score, [7, 0]);
});

test('el envido que se rechaza no se puede volver a cantar', () => {
  const s = mk();
  const r = run(s, [['p0', envido()], ['p1', NOQUIERO]]);
  assert.ok(!legalActions(r.state, 'p0').some((a) => a.type === 'envido'));
});
