// cards.js — mazo, jerarquía del truco y mezcla con semilla (todo puro).

export const PALOS = ['espada', 'basto', 'oro', 'copa'];
export const NUMS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];

/** Mazo español de 40 cartas, en orden fijo. */
export function buildDeck() {
  const deck = [];
  for (const palo of PALOS) {
    for (const num of NUMS) deck.push({ palo, num });
  }
  return deck;
}

export function sameCard(a, b) {
  return !!a && !!b && a.palo === b.palo && a.num === b.num;
}

/** Fuerza de una carta en el truco: más alto = más fuerte (14 = 1 de espada, 1 = los 4). */
export function trucoRank({ palo, num }) {
  if (num === 1 && palo === 'espada') return 14;
  if (num === 1 && palo === 'basto') return 13;
  if (num === 7 && palo === 'espada') return 12;
  if (num === 7 && palo === 'oro') return 11;
  switch (num) {
    case 3: return 10;
    case 2: return 9;
    case 1: return 8; // 1 de copa y 1 de oro
    case 12: return 7;
    case 11: return 6;
    case 10: return 5;
    case 7: return 4; // 7 de copa y 7 de basto
    case 6: return 3;
    case 5: return 2;
    case 4: return 1;
    default: throw new Error(`Carta inválida: ${palo} ${num}`);
  }
}

/** >0 si a gana, <0 si gana b, 0 si empatan (parda). */
export function compareCards(a, b) {
  return trucoRank(a) - trucoRank(b);
}

/**
 * Generador pseudoaleatorio (mulberry32) sin estado oculto:
 * recibe una semilla (número) y devuelve el valor y la semilla siguiente.
 */
export function nextRandom(seed) {
  const a = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, seed: a };
}

/** Mezcla Fisher-Yates. No modifica el mazo original. Devuelve { deck, seed }. */
export function shuffle(deck, seed) {
  const out = deck.map((c) => ({ ...c }));
  let s = seed | 0;
  for (let i = out.length - 1; i > 0; i--) {
    const r = nextRandom(s);
    s = r.seed;
    const j = Math.floor(r.value * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return { deck: out, seed: s };
}
