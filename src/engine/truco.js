// truco.js — niveles del truco, resultado de una ronda y ganador de la mano.
import { trucoRank } from './cards.js';

// Puntos según nivel aceptado: 0 = sin canto, 1 = truco, 2 = retruco, 3 = vale cuatro.
export const TRUCO_POINTS = [1, 2, 3, 4];
export const TRUCO_NAMES = ['', 'truco', 'retruco', 'valecuatro'];

/** Puntos para quien cantó si le dicen "no quiero" al canto de nivel `pending`. */
export function noQuieroPoints(pending) {
  return TRUCO_POINTS[pending - 1];
}

/**
 * Resultado de una ronda completa.
 * `plays`: [{pid, card}] en orden de juego. `teamOf(pid)` → equipo.
 * Si empatan las cartas más altas de equipos distintos → parda (null).
 * Si empatan dos compañeros, gana el equipo y el que jugó primero.
 */
export function roundResult(plays, teamOf) {
  const max = Math.max(...plays.map((p) => trucoRank(p.card)));
  const tops = plays.filter((p) => trucoRank(p.card) === max);
  const teams = new Set(tops.map((p) => teamOf(p.pid)));
  if (teams.size > 1) return { winnerTeam: null, winnerPid: null };
  return { winnerTeam: teamOf(tops[0].pid), winnerPid: tops[0].pid };
}

/**
 * Ganador de la mano según los resultados de las rondas jugadas
 * (equipo 0/1, o null si fue parda). Devuelve el equipo ganador o null si
 * todavía no se decidió.
 */
export function handWinner(results, manoTeam) {
  if (results.length < 2) return null;
  const [r1, r2, r3] = results;
  if (r1 !== null && r1 === r2) return r1; // ganó las dos primeras
  if (r1 === null && r2 !== null) return r2; // parda en 1ª: decide la 2ª
  if (r1 !== null && r2 === null) return r1; // parda en 2ª: gana quien ganó la 1ª
  // Acá: 1ª y 2ª pardas, o cada uno ganó una.
  if (results.length < 3) return null;
  if (r3 !== null) return r3;
  return r1 !== null ? r1 : manoTeam; // parda en 3ª → 1ª; tres pardas → el mano
}
