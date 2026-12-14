// app.js — cliente del truco. Un único objeto de estado `S`; cada mensaje lo actualiza y llama a render().
// Los nombres siempre se muestran con textContent (nunca innerHTML).
import { cardSvg, backSvg, muniecoSvg, palitosSvg, nombreCarta } from './cards.js';
import { sonidos } from './sounds.js';

// ---------- constantes y helpers ----------
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin I ni O (ni 0 ni 1)
const PING_MS = 15000;
const REINTENTOS_MS = [1000, 2000, 4000, 8000, 15000]; // esperas entre intentos
let reintentoTimer = null; // temporizador del próximo intento
let intentos = 0;          // cuántos reintentos seguidos llevamos
const MAX_INTENTOS = 5;
const CANTO = { envido: 'Envido', real: 'Real envido', falta: 'Falta envido' };
const TRUCO = ['', 'Truco', 'Retruco', 'Vale cuatro']; // índice = nivel cantado (pending)

const S = {
  ws: null, code: null, name: '', genero: 'h', crear: null, intentos: 0,
  conectando: false, enMesa: false, reconectando: false, reintento: false, perdida: false,
  seat: null, target: null, presence: null, view: null,
  previo: null,        // asiento que tenía antes de caerse la conexión
  globo: null,         // { id, pid, texto, tipo, nuevo }: el globo de texto que se ve ahora
  cola: [],            // pasos pendientes (globos, tanto revelado, cartel) que se muestran de a uno
  retenido: [0, 0],    // puntos que el motor ya sumó pero la pantalla muestra recién al final de la mano
  cierre: null,        // mesa "congelada" al terminar la mano: { hand, rounds, plays }
  revelado: null,      // { pid, value, cards }: el tanto ganador que se muestra al final
  cartel: null,        // texto de fin de mano ("Ganaste la mano")
  mazoArmado: 0,       // "Al mazo" pide un segundo toque
  repartir: false,     // hay que animar (y sonar) el reparto en el próximo render de la mesa
  repInicio: 0,        // cuándo empezó el último reparto (ms), para no reiniciar la animación en cada render
};
let pingTimer = null, colaTimer = null, globoTimer = null, globoId = 0;
let vistas = new Set(), manoVista = null; // cartas de la mesa ya dibujadas (para animar solo las nuevas)

const normalizar = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const generarCodigo = () => Array.from({ length: 5 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('');
const miEquipo = () => S.view?.myTeam ?? ((S.seat ?? 0) % 2);
const equipo = (t) => (t === miEquipo() ? 'Nosotros' : 'Ellos');
const dos = () => (S.presence?.length ?? 2) === 2;
const nombre = (pid) => limpio(S.view?.players.find((p) => p.id === pid)?.name || S.presence?.[Number(pid)]?.name);
const claveCarta = (c) => `${c.palo}-${c.num}`;
// El género viaja como un carácter invisible al final del nombre: así no hace falta tocar el servidor.
const MARCA = { h: '\u2062', m: '\u2063' };
const infoNombre = (raw) => {
  const t = String(raw ?? '');
  const ult = t.slice(-1);
  const marcado = ult === MARCA.h || ult === MARCA.m;
  return { nombre: marcado ? t.slice(0, -1) : t, mujer: ult === MARCA.m };
};
const limpio = (raw) => infoNombre(raw).nombre || 'Jugador';
const nombreEnviado = () => S.name + MARCA[S.genero];
const hayPausa = () => !!S.presence && S.presence.some((s) => !s.occupied);

function toast(msg) {
  const t = el('div', 'toast', msg);
  $('toasts').append(t);
  setTimeout(() => t.remove(), 3500);
}

function cardEl(card, cls = '') {
  const d = el('div', `carta ${cls}`.trim());
  d.innerHTML = cardSvg(card); // cardSvg valida palo y número: solo arma markup propio
  return d;
}
function backEl() {
  const d = el('div', 'carta');
  d.innerHTML = backSvg();
  return d;
}

// ---------- ganchos para el módulo 4 ----------
/** Se llama justo cuando APARECE un globo de texto (canto, quiero, tanto…): acá suena el canto, con voz. */
function alGlobo(globo) {
  const t = globo.texto;
  if (globo.tipo === 'canto') return sonidos.cantar(t, 'canto');
  if (globo.tipo === 'resp') {
    const resp = /no quiero|mazo/i.test(t) ? 'noquiero' : /quiero/i.test(t) ? 'quiero' : null; // "Son buenas" y números: solo voz
    return sonidos.cantar(t, resp);
  }
  return sonidos.cantar(t, null); // 'tanto'
}

/** Recibe cada lote de eventos del servidor (llegan ANTES del state). */
function alEventos(events) {
  // El primer reparto de la partida llega solo en un 'deal'. Los demás vienen junto a 'handEnd' y se
  // animan recién cuando termina la cola (paso 'fin', ver alPaso).
  if (!events.some((e) => e.type === 'handEnd') && events.some((e) => e.type === 'deal')) S.repartir = true;
}

/** Se llama al ejecutar cada paso de la cola (la mesa ya está en ese paso). */
function alPaso(p) {
  if (p.t === 'cartel') {
    sonidos.tocar(p.eq === miEquipo() ? 'ganaMano' : 'pierdeMano');
  } else if (p.t === 'fin') {
    const w = S.view?.winner;
    if (w != null) sonidos.tocar(w === miEquipo() ? 'ganaPartida' : 'pierdePartida'); // se va a ver la pantalla final
    else S.repartir = true; // sigue la partida: mano nueva
  }
}

// ---------- conexión ----------
function enviar(obj) {
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj));
}

function cerrarWs() {
  clearInterval(pingTimer);
  pingTimer = null;
  const ws = S.ws;
  S.ws = null; // los handlers del socket viejo ven que ya no es el actual y se ignoran
  if (ws) { try { ws.close(); } catch { /* ya cerrado */ } }
}

function limpiar() {
  clearTimeout(reintentoTimer);
  intentos = 0;
  cerrarWs();
  clearTimeout(colaTimer);
  clearTimeout(globoTimer);
  colaTimer = null;
  Object.assign(S, {
    code: null, crear: null, intentos: 0, conectando: false, enMesa: false, reconectando: false,
    reintento: false, perdida: false, seat: null, target: null, presence: null, view: null,
    previo: null, mazoArmado: 0, repartir: false, globo: null, cola: [], retenido: [0, 0], cierre: null, revelado: null, cartel: null,
  });
}

function volverInicio(msg) {
  limpiar();
  render();
  if (msg) toast(msg);
}

function conectar(code, params) {
  clearTimeout(reintentoTimer);
  cerrarWs();
  S.code = code;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const q = params ? `?objetivo=${params.target}&jugadores=${params.n}` : '';
  const ws = new WebSocket(`${proto}//${location.host}/ws/${code}${q}`);
  S.ws = ws;
  ws.addEventListener('open', () => {
    if (S.ws !== ws) return;
    pingTimer = setInterval(() => enviar({ t: 'ping' }), PING_MS);
  });
  ws.addEventListener('message', (ev) => {
    if (S.ws !== ws) return;
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    onMsg(m);
  });
  ws.addEventListener('close', () => { if (S.ws === ws) alCerrar(); });
}

/** Se cortó la conexión sin que nosotros la cerráramos. */
function alCerrar() {
  clearInterval(pingTimer);
  pingTimer = null;
  S.ws = null;
  if (!S.enMesa) return volverInicio('No se pudo conectar al servidor.');
  S.reintento = true;
  S.reconectando = true;
  S.perdida = false;
  if (S.seat != null) S.previo = S.seat; // para retomar el mismo asiento
  programarReintento();
}

function programarReintento() {
  clearTimeout(reintentoTimer);
  const espera = REINTENTOS_MS[intentos];
  if (espera === undefined) { // se acabaron los intentos
    S.reconectando = false;
    S.perdida = true;
    return render();
  }
  intentos++;
  render();
  reintentoTimer = setTimeout(() => { if (!S.ws) conectar(S.code); }, espera);
}

// Reintenta ya (al volver a la pestaña o cuando vuelve internet).
function reintentarYa() {
  if (!S.enMesa || S.ws) return; // sin mesa, o ya hay conexión
  clearTimeout(reintentoTimer);
  intentos = 0;
  S.perdida = false;
  S.reconectando = true;
  render();
  conectar(S.code);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') reintentarYa();
});
window.addEventListener('online', reintentarYa);

function onMsg(m) {
  switch (m.t) {
    case 'presence':
      S.presence = m.seats;
      S.conectando = false;
      S.crear = null;
      S.enMesa = true;
      if (S.reconectando) reentrar();
      break;
    case 'joined':
      intentos = 0;
      S.seat = m.seat;
      S.target = m.target;
      S.reintento = false;
      S.reconectando = false;
      S.perdida = false;
      break;
    case 'events':
      alEventos(m.events);
      mostrarEventos(m.events);
      break;
    case 'state':
      S.view = m.view;
      break;
    case 'error':
      return onError(m);
    default:
      return;
  }
  render();
}

function onError(m) {
  if (m.code === 'ya_sentado') return;
  if (m.code === 'en_uso' && S.crear && !S.enMesa) { // código ocupado: probar otro
    if (++S.intentos >= MAX_INTENTOS) return volverInicio('No pude armar la mesa. Probá de nuevo.');
    return conectar(generarCodigo(), S.crear);
  }
  if (['no_existe', 'invalidos', 'en_uso'].includes(m.code)) return volverInicio(m.msg);
  toast(m.msg);
}

/** Después de reconectar: volver a tomar el asiento que teníamos (o elegir otro). */
function reentrar() {
  S.reconectando = false;
  const libres = S.presence.map((s, i) => (s.occupied ? -1 : i)).filter((i) => i >= 0);
  if (libres.includes(S.previo)) enviar({ t: 'join', name: nombreEnviado(), seat: S.previo });
  else if (libres.length === 1) enviar({ t: 'join', name: nombreEnviado() });
  else if (libres.length === 0) volverInicio('La mesa se llenó mientras estabas desconectado.');
  else { S.seat = null; S.view = null; } // varios libres: va a la pantalla de asientos a elegir
}

// ---------- eventos → avisos visibles ----------
/** Lo que dijo cada uno en el envido, en orden: [{ pid, texto }]. Nunca muestra el número de quien dice "son buenas". */
function dichosEnvido(e) {
  const out = [];
  if (Array.isArray(e.said)) {
    for (const d of e.said) {
      const pid = d?.pid ?? d?.id;
      if (pid == null) continue;
      const valor = [d.value, d.valor, d.tanto, d.points, d.n].find((x) => Number.isFinite(x));
      const buenas = d.buenas === true || d.sonBuenas === true || d.pass === true;
      out.push({ pid: String(pid), texto: buenas || valor === undefined ? 'Son buenas' : String(valor), valor: buenas ? undefined : valor });
    }
  }
  if (!out.length) {
    console.warn('envidoResult.said con formato desconocido:', e.said);
    out.push({ pid: e.winner, texto: '¡Mi tanto gana!' });
  }
  return out;
}

/** Las cartas que hacen el tanto del ganador (juegue o no esas cartas). */
function cartasTanto(e) {
  const sh = e.envidoShow;
  const jugadas = [...e.rounds.flatMap((r) => r.plays), ...e.plays].filter((p) => p.pid === sh.pid).map((p) => p.card);
  const cands = [...jugadas, ...sh.cards];
  const val = (c) => (c.num >= 10 ? 0 : c.num);
  if (sh.value >= 20) {
    for (let i = 0; i < cands.length; i++) {
      for (let j = i + 1; j < cands.length; j++) {
        if (cands[i].palo === cands[j].palo && 20 + val(cands[i]) + val(cands[j]) === sh.value) return [cands[i], cands[j]];
      }
    }
  }
  const una = cands.find((c) => val(c) === sh.value);
  return una ? [una] : sh.cards;
}

/** "Sumaste 3 puntos y Beto sumó 2 puntos": lo que se sumó en esta mano (envido + truco). */
function textoPuntos() {
  const yo = miEquipo();
  const a = S.retenido[yo];
  const b = S.retenido[1 - yo];
  const pt = (n) => `${n} punto${n === 1 ? '' : 's'}`;
  if (dos()) {
    const rival = nombre(S.view?.players.find((p) => p.id !== S.view.me)?.id);
    return `${a ? `Sumaste ${pt(a)}` : 'No sumaste puntos'} y ${b ? `${rival} sumó ${pt(b)}` : `${rival} no sumó`}.`;
  }
  return `${a ? `Sumamos ${pt(a)}` : 'No sumamos puntos'} y ${b ? `ellos sumaron ${pt(b)}` : 'ellos no sumaron'}.`;
}

function mostrarEventos(events) {
  const pasos = [];
  const globo = (pid, texto, tipo, dur = 900) => pasos.push({ t: 'globo', pid, texto, tipo, dur });
  let envidoUlt = null; // { pid, value } del envido aceptado en este lote
  // final de mano: mesa congelada, tanto revelado, cartel con los puntos y recién ahí sigue el juego (o la pantalla final)
  const cerrarMano = (show, cartas, ganador) => {
    pasos.push({ t: 'pausa', dur: 1400 });
    if (show) pasos.push({ t: 'revelar', dato: { pid: show.pid, value: show.value, cards: cartas }, dur: 4200 });
    pasos.push({ t: 'cartel', texto: textoPuntos(), dur: 3200, eq: ganador });
    pasos.push({ t: 'fin', dur: 0 });
  };
  for (const e of events) {
    if (e.type === 'envido') globo(e.pid, `¡${CANTO[e.call] ?? e.call}!`, 'canto');
    else if (e.type === 'truco') {
      const n = TRUCO[e.level] ?? 'Truco';
      globo(e.pid, e.raise ? `¡Quiero ${n.toLowerCase()}!` : `¡${n}!`, 'canto');
    } else if (e.type === 'answer') {
      globo(e.pid, e.accepted ? '¡Quiero!' : 'No quiero', 'resp', e.topic === 'envido' && e.accepted ? 1400 : 900);
    } else if (e.type === 'mazo') globo(e.pid, 'Me voy al mazo', 'resp');
    else if (e.type === 'envidoResult') {
      S.retenido[e.team] += e.points; // el motor ya los sumó; se muestran al final de la mano
      if (e.accepted) {
        const dichos = dichosEnvido(e);
        dichos.forEach((d, i) => globo(d.pid, d.texto, i === dichos.length - 1 ? 'resp' : 'tanto', 1800));
        const g = dichos.find((d) => d.pid === e.winner && d.valor !== undefined);
        envidoUlt = g ? { pid: e.winner, value: g.valor } : null;
      }
    } else if (e.type === 'handEnd') {
      S.retenido[e.winnerTeam] += e.points;
      S.cierre = { hand: S.view?.handNumber ?? 0, rounds: e.rounds, plays: e.plays }; // congela la mesa al instante
      cerrarMano(e.envidoShow, e.envidoShow ? cartasTanto(e) : [], e.winnerTeam);
    } else if (e.type === 'gameEnd' && !S.cierre) {
      // La partida terminó por el envido (sin truco): primero se ven los tantos y recién después la pantalla final.
      const ph = S.view?.hand;
      S.cierre = { hand: S.view?.handNumber ?? 0, rounds: ph?.rounds ?? [], plays: ph?.plays ?? [] };
      const sh = e.envidoShow; // solo viene si el motor lo manda; si no, se muestra el número que dijo
      cerrarMano(sh ?? envidoUlt, sh ? cartasTanto({ envidoShow: sh, rounds: S.cierre.rounds, plays: S.cierre.plays }) : [], e.winnerTeam);
    }
  }
  if (pasos.length) encolar(pasos);
}

// ---------- cola de pasos: se muestran de a uno, con su tiempo ----------
function encolar(pasos) {
  S.cola.push(...pasos);
  if (!colaTimer) siguiente();
}

function siguiente() {
  colaTimer = null;
  const p = S.cola.shift();
  if (!p) return;
  ejecutar(p);
  render();
  colaTimer = setTimeout(siguiente, p.dur ?? 0);
}

function ejecutar(p) {
  alPaso(p);
  switch (p.t) {
    case 'globo': {
      const g = { id: ++globoId, pid: p.pid, texto: p.texto, tipo: p.tipo, nuevo: true };
      S.globo = g;
      clearTimeout(globoTimer);
      if (p.tipo === 'resp') { // "quiero", "no quiero", "son buenas"…: se van solos a los 5 s
        globoTimer = setTimeout(() => { if (S.globo?.id === g.id) { S.globo = null; render(); } }, 5000);
      }
      alGlobo(g);
      break;
    }
    case 'revelar': S.globo = null; S.revelado = p.dato; break;
    case 'cartel': S.globo = null; S.revelado = null; S.cartel = p.texto; S.retenido = [0, 0]; break; // acá se suman los puntos
    case 'fin': S.cartel = null; S.cierre = null; break;
    default: break; // 'pausa'
  }
}

// ---------- acciones del usuario ----------
function iniciar() {
  const n = $('nombre').value.trim().slice(0, 19);
  S.name = n;
  S.genero = document.querySelector('input[name=genero]:checked').value;
  try {
    localStorage.setItem('truco.nombre', n);
    localStorage.setItem('truco.genero', S.genero);
  } catch { /* sin storage */ }
  S.conectando = true;
  render();
}

function crearMesa() {
  const target = Number(document.querySelector('input[name=objetivo]:checked').value);
  const n = Number(document.querySelector('input[name=jugadores]:checked').value);
  iniciar();
  S.crear = { target, n };
  S.intentos = 0;
  conectar(generarCodigo(), S.crear);
}

function unirse() {
  const code = normalizar($('codigo').value);
  if (code.length < 4) return toast('Escribí el código de la mesa.');
  iniciar();
  conectar(code);
}

const sentarse = (i) => enviar({ t: 'join', name: nombreEnviado(), seat: i });

function levantarme() {
  $('menu').open = false;
  enviar({ t: 'stand' });
  S.seat = null;
  S.view = null;
  render();
}

function salir() {
  $('menu').open = false;
  if (S.view && S.view.winner === null && !confirm('¿Salir de la mesa? Tu asiento queda libre.')) return;
  limpiar();
  history.replaceState(null, '', '/');
  modoLink(null);
  render();
}

async function copiarLink() {
  $('menu').open = false;
  const url = `${location.origin}/?mesa=${S.code}`;
  try { await navigator.clipboard.writeText(url); toast('Link copiado.'); } catch { toast(`Link: ${url}`); }
}

function accion(a) {
  if (a.type === 'mazo') { // dos toques para no irse al mazo sin querer
    if (Date.now() - S.mazoArmado > 3000) {
      S.mazoArmado = Date.now();
      render();
      setTimeout(render, 3100);
      return;
    }
    S.mazoArmado = 0;
  }
  enviar({ t: 'action', action: a });
}

function modoLink(code) {
  $('inicio').classList.toggle('con-link', !!code);
  $('btn-nueva').hidden = !code;
  $('tit-unirse').textContent = code ? `Entrar a la mesa ${code}` : 'Unirse con código';
  if (code) $('codigo').value = code;
}

// ---------- render ----------
function pantallaActual() {
  if (!S.enMesa) return 'inicio';
  if (S.seat === null) return 'asientos';
  if (S.view) return S.view.winner !== null && !S.cierre ? 'fin' : 'mesa'; // con cierre en curso, primero se ve el final de la mano
  return 'asientos'; // sentado, esperando a que se llene la mesa
}

function render() {
  const pant = pantallaActual();
  for (const id of ['inicio', 'asientos', 'mesa', 'fin']) $(id).hidden = id !== pant;
  $('btn-crear').disabled = $('btn-unirse').disabled = S.conectando;
  if (pant === 'asientos') renderAsientos();
  else if (pant === 'mesa') renderMesa();
  else if (pant === 'fin') renderFin();
  renderAviso();
}

function renderAsientos() {
  $('as-codigo').textContent = S.code;
  const seats = S.presence ?? [];
  const N = seats.length;
  const ocupados = seats.filter((s) => s.occupied).length;
  const enCurso = seats.some((s) => !s.occupied && s.name); // un libre con nombre = partida empezada
  $('as-info').textContent = S.seat === null
    ? (enCurso ? 'Hay una partida en curso. Sentate en un asiento libre para retomarla.' : 'Elegí dónde sentarte.')
    : `Esperando jugadores (${ocupados}/${N})…`;
  $('as-levantar').hidden = S.seat === null;

  // Mesa vista desde arriba: yo abajo y el resto hacia la derecha (sentido antihorario).
  const base = S.seat ?? 0;
  const box = $('as-sillas');
  box.replaceChildren(el('div', 'ovalo'));
  seats.forEach((s, i) => {
    const r = (i - base + N) % N;
    const ang = (-90 + (r * 360) / N) * (Math.PI / 180);
    const puedeSentarse = !s.occupied && S.seat === null;
    const silla = el(puedeSentarse ? 'button' : 'div', `silla${s.occupied ? ' ocupada' : ''}${i === S.seat ? ' mia' : ''}`);
    silla.style.left = `${50 + 38 * Math.cos(ang)}%`;
    silla.style.top = `${50 - 38 * Math.sin(ang)}%`;
    const avatar = el('div', 'avatar');
    if (s.occupied) avatar.innerHTML = muniecoSvg(i, infoNombre(s.name).mujer); // markup propio
    else avatar.append(el('span', 'mas', '+'));
    const etiqueta = s.occupied
      ? `${limpio(s.name)}${i === S.seat ? ' (vos)' : ''}`
      : puedeSentarse ? 'Sentarme' : (s.name ? `${limpio(s.name)} (se fue)` : 'Libre');
    silla.append(avatar, el('span', 'silla-nom', etiqueta));
    if (N > 2) silla.append(el('span', 'as-eq', `Equipo ${i % 2 === 0 ? 'A' : 'B'}`));
    if (puedeSentarse) silla.onclick = () => sentarse(i);
    box.append(silla);
  });
}

function globoEl(lado) {
  const g = S.globo;
  const d = el('div', `globo ${lado}${g.nuevo ? ' nuevo' : ''}`, g.texto);
  g.nuevo = false; // la animación de entrada se hace una sola vez
  return d;
}

function tarjetaJugador(p, v, h, lado, ocultarCartas) {
  const idx = Number(p.id);
  const ausente = S.presence && S.presence[idx] && !S.presence[idx].occupied;
  const d = el('div', `jugador${h.awaiting === p.id && !ocultarCartas ? ' turno' : ''}${ausente ? ' ausente' : ''}`);
  const nom = el('div', 'j-nom');
  nom.append(el('span', null, limpio(p.name)));
  if (v.mano === p.id) nom.append(el('span', 'badge', 'mano'));
  if (p.team === v.myTeam) nom.append(el('span', 'badge suave', 'compañero'));
  const fig = el('div', 'figura');
  fig.innerHTML = muniecoSvg(idx, infoNombre(p.name).mujer); // markup propio
  const dorsos = el('div', 'dorsos');
  if (!ocultarCartas) for (let i = 0; i < (h.counts[p.id] ?? 0); i++) dorsos.append(backEl());
  fig.append(dorsos);
  if (S.globo?.pid === p.id) fig.append(globoEl(lado));
  d.append(nom, fig);
  return d;
}

function textoEstado(v, h) {
  const yo = v.me;
  let t;
  if (v.phase === 'envido') {
    const cadena = h.envido.chain.map((c) => CANTO[c]).join(' + ');
    t = h.awaiting === yo
      ? `${nombre(h.envido.from)} cantó: ${cadena}. ¿Qué respondés?`
      : `Esperando a ${nombre(h.awaiting)} (${cadena})…`;
  } else if (v.phase === 'truco') {
    const canto = (TRUCO[h.truco.pending] ?? 'truco').toLowerCase();
    t = h.awaiting === yo
      ? `${nombre(h.truco.from)} cantó ${canto}. ¿Qué respondés?`
      : `Esperando a ${nombre(h.awaiting)} (${canto})…`;
  } else {
    t = h.turn === yo ? 'Te toca jugar.' : `Juega ${nombre(h.turn)}.`;
  }
  if (h.truco.level > 0) t += ` La mano vale ${h.truco.level + 1}.`;
  return t;
}

function etiqueta(a, h) {
  switch (a.type) {
    case 'envido': {
      const nom = CANTO[a.call];
      return h.envido.status === 'open' ? `Subir: ${nom.toLowerCase()}` : nom;
    }
    case 'truco': {
      const t = h.truco;
      if (t.pending !== null) return `Quiero ${TRUCO[t.pending + 1].toLowerCase()}`;
      return TRUCO[t.level + 1];
    }
    case 'quiero': return 'Quiero';
    case 'noquiero': return 'No quiero';
    case 'mazo': return Date.now() - S.mazoArmado < 3000 ? '¿Seguro?' : 'Al mazo';
    default: return a.type;
  }
}

const HAND_VACIA = {
  myCards: [], counts: {}, rounds: [], plays: [], turn: null, awaiting: null,
  envido: { status: 'none', chain: [], from: null }, truco: { level: 0, pending: null, from: null }, legal: [],
};

function pintarPuntaje(clave, rotulo, pts, target) {
  $(`lbl-${clave}`).textContent = `${rotulo} · ${pts}`;
  $(`pts-${clave}`).innerHTML = palitosSvg(pts, target); // markup propio
}

function renderMesa() {
  const v = S.view;
  const h = v.hand ?? HAND_VACIA;
  const cierre = S.cierre;
  const pausa = hayPausa();
  const bloqueado = pausa || S.reconectando || S.perdida || !!cierre;

  // reparto: la clase dura ~1,4 s; --el le dice al CSS cuánto va, así un render a mitad no reinicia la animación
  if (S.repartir) { S.repartir = false; S.repInicio = Date.now(); sonidos.tocar('reparto'); }
  const pasado = Date.now() - S.repInicio;
  $('mesa').classList.toggle('repartiendo', pasado < 1400);
  $('mesa').style.setProperty('--el', `${pasado}ms`);

  // puntaje con palitos, sin los puntos que el motor ya sumó pero se muestran al final de la mano
  const ret = v.winner !== null && !cierre ? [0, 0] : S.retenido;
  const pts = (t) => Math.max(0, v.score[t] - ret[t]);
  pintarPuntaje('yo', 'Nosotros', pts(v.myTeam), v.target);
  pintarPuntaje('ellos', 'Ellos', pts(1 - v.myTeam), v.target);
  $('meta').textContent = `a ${v.target}`;

  // pausa
  const pz = $('pausa');
  pz.hidden = !pausa;
  if (pausa) {
    const b = el('button', 'btn', 'Copiar link');
    b.onclick = copiarLink;
    pz.replaceChildren(el('span', null, `En pausa: falta un jugador. Código ${S.code}.`), b);
  }

  // rivales (el que está a mi derecha, el próximo en jugar, se dibuja a la derecha)
  const N = v.players.length;
  const miIdx = v.players.findIndex((p) => p.id === v.me);
  const rivales = [];
  for (let k = 1; k < N; k++) rivales.push(v.players[(miIdx + k) % N]);
  const deIzqADer = [...rivales].reverse();
  $('rivales').classList.toggle('multi', rivales.length > 1);
  $('rivales').replaceChildren(...deIzqADer.map((p, i) =>
    tarjetaJugador(p, v, h, deIzqADer.length > 1 && i >= deIzqADer.length / 2 ? 'izq' : 'der', !!cierre)));

  // centro: un carril por jugador, una columna por ronda (con cierre, se ve la mano que terminó)
  const rondas = (cierre ? cierre.rounds : h.rounds).map((r) => ({ plays: r.plays, winner: r.winner }));
  const enCurso = cierre ? cierre.plays : h.plays;
  if (enCurso.length) rondas.push({ plays: enCurso, winner: undefined });
  const hn = cierre ? cierre.hand : v.handNumber;
  if (manoVista !== hn) { manoVista = hn; vistas = new Set(); }
  let sonoCarta = false; // máximo un golpe por render (si entra uno tarde, no suenan todas juntas)
  const carriles = [...rivales, v.players[miIdx]].map((p) => {
    const mio = p.id === v.me;
    const lane = el('div', `carril${mio ? ' mio' : ''}`);
    for (let r = 0; r < 3; r++) {
      const hueco = el('div', 'hueco');
      const jugada = rondas[r]?.plays.find((x) => x.pid === p.id);
      if (jugada) {
        const k = `${p.id}-${r}-${claveCarta(jugada.card)}`;
        const nueva = !vistas.has(k);
        vistas.add(k);
        if (nueva && !sonoCarta) { sonoCarta = true; sonidos.tocar('carta'); }
        const c = cardEl(jugada.card, `${rondas[r].winner === p.team ? 'gana' : ''}${nueva ? ' tira' : ''}`.trim());
        c.style.setProperty('--rot', `${((jugada.card.num * 7 + r * 5 + Number(p.id) * 3) % 9) - 4}deg`);
        c.style.setProperty('--dy', mio ? '150px' : '-130px'); // de dónde viene al tirarla
        hueco.append(c);
      }
      lane.append(hueco);
    }
    return lane;
  });
  $('centro').replaceChildren(...carriles);

  // estado y botones
  $('estado').textContent = cierre ? '' : S.reconectando ? 'Reconectando…' : textoEstado(v, h);
  const box = $('acciones');
  box.replaceChildren();
  if (!bloqueado) {
    const orden = { quiero: 0, noquiero: 1, envido: 2, truco: 2, mazo: 3 };
    const legales = h.legal.filter((a) => a.type !== 'play').sort((a, b) => orden[a.type] - orden[b.type]);
    for (const a of legales) {
      const clase = a.type === 'quiero' ? 'si' : a.type === 'noquiero' || a.type === 'mazo' ? 'no' : '';
      const b = el('button', `btn ${clase}`.trim(), etiqueta(a, h));
      b.onclick = () => accion(a);
      box.append(b);
    }
  }

  // mi mano (con mi globo al lado del nombre)
  const cab = el('div', `yo-cab${h.awaiting === v.me && !cierre ? ' turno' : ''}`);
  cab.append(el('span', null, limpio(v.players[miIdx].name)));
  if (v.mano === v.me) cab.append(el('span', 'badge', 'mano'));
  if (S.globo?.pid === v.me) cab.append(globoEl('der'));
  const jugables = new Set(h.legal.filter((a) => a.type === 'play').map((a) => claveCarta(a.card)));
  const mano = el('div', 'mano');
  for (const c of cierre ? [] : h.myCards) {
    const puede = !bloqueado && jugables.has(claveCarta(c));
    const b = el('button', `carta-btn${puede ? ' jugable' : ''}`);
    b.setAttribute('aria-label', nombreCarta(c));
    b.disabled = !puede;
    b.onclick = () => enviar({ t: 'action', action: { type: 'play', card: { palo: c.palo, num: c.num } } });
    b.append(cardEl(c));
    mano.append(b);
  }
  $('yo').replaceChildren(cab, mano);

  // tanto revelado al final de la mano y cartel de resumen
  const rev = $('revelado');
  const kRev = S.revelado ? `${S.revelado.pid}-${S.revelado.value}` : '';
  rev.hidden = !S.revelado;
  if (rev.dataset.k !== kRev) { // se arma una sola vez para no reiniciar la animación
    rev.dataset.k = kRev;
    rev.replaceChildren();
    if (S.revelado) {
      const r = S.revelado;
      const fila = el('div', 'rev-cartas');
      r.cards.forEach((c) => fila.append(cardEl(c)));
      const caja = el('div', 'rev');
      caja.append(el('p', 'rev-nom', `Tanto de ${nombre(r.pid)}`), fila, el('p', 'rev-val', String(r.value)));
      rev.append(caja);
    }
  }
  const cart = $('cartel');
  cart.hidden = !S.cartel;
  if (cart.textContent !== (S.cartel ?? '')) cart.textContent = S.cartel ?? '';
}

function renderFin() {
  const v = S.view;
  const gane = v.winner === v.myTeam;
  $('fin-titulo').textContent = dos() ? (gane ? '¡Ganaste!' : 'Perdiste') : (gane ? '¡Ganamos!' : 'Perdimos');
  $('fin-pts-yo').textContent = v.score[v.myTeam];
  $('fin-pts-ellos').textContent = v.score[1 - v.myTeam];
  const seats = S.presence ?? [];
  const ul = $('fin-lista');
  ul.replaceChildren();
  seats.forEach((s, i) => {
    const li = el('li', `asiento${s.occupied ? ' ocupado' : ''}`);
    li.append(el('span', 'as-nom', limpio(s.name || v.players[i]?.name)));
    li.append(el('span', i === S.seat ? 'vos' : 'as-eq',
      !s.occupied ? 'Se fue' : s.rematch ? 'Quiere revancha' : 'Pensando…'));
    ul.append(li);
  });
  const pedi = !!seats[S.seat]?.rematch;
  const todos = seats.length > 0 && seats.every((s) => s.occupied);
  $('btn-revancha').disabled = pedi;
  $('btn-revancha').textContent = pedi ? 'Esperando a los demás…' : 'Revancha';
  $('fin-info').textContent = todos ? '' : 'Para la revancha tienen que estar todos sentados.';
}


function renderAviso() {
  const a = $('aviso');
  if (S.reconectando) {
    a.hidden = false;
    a.replaceChildren(el('span', null, 'Reconectando…'));
  } else if (S.perdida) {
    a.hidden = false;
    const b = el('button', 'btn', 'Volver al inicio');
    b.onclick = () => { history.replaceState(null, '', '/'); modoLink(null); volverInicio(); };
    a.replaceChildren(el('span', null, 'Se perdió la conexión.'), b);
  } else {
    a.hidden = true;
  }
}

// ---------- arranque ----------
function init() {
  try { S.name = localStorage.getItem('truco.nombre') ?? ''; } catch { /* sin storage */ }
  $('nombre').value = S.name;
  try { S.genero = localStorage.getItem('truco.genero') === 'm' ? 'm' : 'h'; } catch { /* sin storage */ }
  document.querySelector(`input[name=genero][value=${S.genero}]`).checked = true;

  // abanico decorativo de la pantalla de inicio
  for (const c of [{ palo: 'espada', num: 1 }, { palo: 'basto', num: 1 }, { palo: 'espada', num: 7 }, { palo: 'oro', num: 7 }]) {
    $('abanico').append(cardEl(c));
  }

  $('btn-crear').onclick = crearMesa;
  $('btn-unirse').onclick = unirse;
  $('codigo').addEventListener('keydown', (e) => { if (e.key === 'Enter') unirse(); });
  $('btn-nueva').onclick = () => { history.replaceState(null, '', '/'); modoLink(null); };
  $('as-copiar').onclick = copiarLink;
  $('as-levantar').onclick = levantarme;
  $('as-salir').onclick = salir;
  $('m-copiar').onclick = copiarLink;
  const pintarSonido = () => { $('m-sonido').textContent = sonidos.silenciado ? 'Activar sonido' : 'Silenciar sonido'; };
  $('m-sonido').onclick = () => {
    sonidos.silenciado = !sonidos.silenciado;
    pintarSonido();
    $('menu').open = false;
    sonidos.tocar('carta'); // confirmación (no suena si quedó silenciado)
  };
  pintarSonido();
  $('m-levantar').onclick = levantarme;
  $('m-salir').onclick = salir;
  $('fin-salir').onclick = salir;
  $('btn-revancha').onclick = () => enviar({ t: 'rematch' });

  // al cerrar la pestaña se cierra el WebSocket (el servidor libera el asiento enseguida)
  window.addEventListener('pagehide', () => cerrarWs());
  window.addEventListener('pageshow', (e) => { if (e.persisted) volverInicio(); });

  const p = normalizar(new URLSearchParams(location.search).get('mesa'));
  if (p) modoLink(p);
  render();
}

init();
