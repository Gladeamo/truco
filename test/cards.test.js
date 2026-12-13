import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDeck, trucoRank, compareCards, shuffle } from '../src/engine/cards.js';
import { createGame } from '../src/engine/game.js';
import { C } from './helpers.js';

test('el mazo tiene 40 cartas distintas, sin 8 ni 9', () => {
  const deck = buildDeck();
  assert.equal(deck.length, 40);
  assert.equal(new Set(deck.map((c) => c.palo + c.num)).size, 40);
  assert.ok(deck.every((c) => c.num !== 8 && c.num !== 9));
});

test('jerarquía completa, de mayor a menor', () => {
  const grupos = [
    [C(1, 'espada')], [C(1, 'basto')], [C(7, 'espada')], [C(7, 'oro')],
    [C(3, 'oro'), C(3, 'copa'), C(3, 'espada'), C(3, 'basto')],
    [C(2, 'oro'), C(2, 'copa'), C(2, 'espada'), C(2, 'basto')],
    [C(1, 'copa'), C(1, 'oro')],
    [C(12, 'oro'), C(12, 'copa'), C(12, 'espada'), C(12, 'basto')],
    [C(11, 'oro'), C(11, 'copa')],
    [C(10, 'oro'), C(10, 'basto')],
    [C(7, 'copa'), C(7, 'basto')],
    [C(6, 'oro'), C(6, 'espada')],
    [C(5, 'oro'), C(5, 'copa')],
    [C(4, 'oro'), C(4, 'basto')],
  ];
  for (let i = 0; i < grupos.length; i++) {
    // dentro del grupo empatan
    for (const c of grupos[i]) assert.equal(compareCards(c, grupos[i][0]), 0);
    // contra el grupo siguiente, gana
    if (i + 1 < grupos.length) {
      assert.ok(compareCards(grupos[i][0], grupos[i + 1][0]) > 0, `grupo ${i} > grupo ${i + 1}`);
    }
  }
  assert.equal(trucoRank(C(1, 'espada')), 14);
  assert.equal(trucoRank(C(4, 'copa')), 1);
});

test('shuffle es determinista con la misma semilla y no pierde cartas', () => {
  const a = shuffle(buildDeck(), 42);
  const b = shuffle(buildDeck(), 42);
  const c = shuffle(buildDeck(), 43);
  assert.deepEqual(a.deck, b.deck);
  assert.notDeepEqual(a.deck, c.deck);
  assert.equal(new Set(a.deck.map((x) => x.palo + x.num)).size, 40);
});

test('reparto: 3 cartas por jugador, todas distintas (2 y 6 jugadores)', () => {
  for (const n of [2, 6]) {
    const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'x', team: i % 2 }));
    const s = createGame({ players, target: 15, seed: 7 });
    const all = Object.values(s.hand.cards).flat();
    assert.equal(all.length, 3 * n);
    assert.equal(new Set(all.map((x) => x.palo + x.num)).size, 3 * n);
  }
});

test('createGame rechaza configuraciones inválidas', () => {
  const p = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'x', team: i % 2 }));
  assert.throws(() => createGame({ players: p(3), target: 15 }));
  assert.throws(() => createGame({ players: p(2), target: 20 }));
  assert.throws(() => createGame({ players: [{ id: 'a', name: 'x', team: 0 }, { id: 'b', name: 'y', team: 0 }], target: 15 }));
});
