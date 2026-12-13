// envido.js — valor del envido, cadena de cantos, puntos y resolución.
import { PALOS } from './cards.js';

export const CALLS = ['envido', 'real', 'falta'];
const ORDER = { envido: 0, real: 1, falta: 2 };
const VALUE = { envido: 2, real: 3 }; // falta se calcula aparte
const MAX_TIMES = { envido: 2, real: 1, falta: 1 };

/** Valor de una carta para el envido: 10, 11 y 12 valen 0. */
export function cardEnvidoValue(card) {
  return card.num >= 10 ? 0 : card.num;
}

/**
 * Mejor envido de un conjunto de cartas.
 * Devuelve { value, cards } con las cartas que forman ese valor.
 */
export function envidoInfo(cards) {
  const byValueDesc = (a, b) => cardEnvidoValue(b) - cardEnvidoValue(a);
  let best = null;
  for (const palo of PALOS) {
    const same = cards.filter((c) => c.palo === palo);
    if (same.length >= 2) {
      const top = same.slice().sort(byValueDesc).slice(0, 2);
      const value = 20 + cardEnvidoValue(top[0]) + cardEnvidoValue(top[1]);
      if (!best || value > best.value) best = { value, cards: top };
    }
  }
  if (best) return best;
  const top = cards.slice().sort(byValueDesc)[0];
  return { value: cardEnvidoValue(top), cards: [top] };
}

export function envidoValue(cards) {
  return envidoInfo(cards).value;
}

/** ¿Se puede agregar `call` a la cadena? (no bajar, máximos, falta cierra) */
export function canAddCall(chain, call) {
  if (!(call in ORDER)) return false;
  if (chain.length === 0) return true;
  const last = chain[chain.length - 1];
  if (last === 'falta') return false;
  if (ORDER[call] < ORDER[last]) return false;
  return chain.filter((c) => c === call).length < MAX_TIMES[call];
}

/** Puntos si la cadena se acepta. Falta envido vale solo la falta. */
export function acceptedPoints(chain, target, score) {
  if (chain.includes('falta')) return target - Math.max(score[0], score[1]);
  return chain.reduce((sum, c) => sum + VALUE[c], 0);
}

/** Puntos para quien cantó si el otro dice "no quiero" al último canto. */
export function rejectedPoints(chain) {
  if (chain.length <= 1) return 1;
  return chain.slice(0, -1).reduce((sum, c) => sum + VALUE[c], 0);
}

/**
 * Resuelve quién gana el envido.
 * `order`: ids de jugadores empezando por el mano, en orden de juego.
 * `hands`: { id: [cartas originales] }.
 * Cada uno "habla" en orden: dice su número solo si supera al mejor hasta ahora
 * (value = número) o "son buenas" (value = null). Como solo se supera con
 * estrictamente más, el empate lo gana el más cercano al mano.
 */
export function resolveEnvido(order, hands) {
  const said = [];
  let best = -1;
  let winner = null;
  for (const id of order) {
    const v = envidoValue(hands[id]);
    if (v > best) {
      best = v;
      winner = id;
      said.push({ pid: id, value: v });
    } else {
      said.push({ pid: id, value: null });
    }
  }
  return { said, winner, value: best };
}
