// sim.js — simula dos jugadores por WebSocket, sin interfaz.
// Uso:  node scripts/sim.js            (contra `npm run dev`, en ws://localhost:8787)
//       node scripts/sim.js --lento    (suma la prueba de heartbeat, tarda ~1 minuto)
const BASE = process.env.BASE ?? 'ws://localhost:8787';
const LENTO = process.argv.includes('--lento');
let fallos = 0;

const check = (cond, texto) => {
  console.log(`${cond ? '✔' : '✘'} ${texto}`);
  if (!cond) fallos++;
};
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const elegir = (arr) => arr[Math.floor(Math.random() * arr.length)];

/** Abre un WebSocket y guarda todo lo que llega en `log`. Resuelve cuando se abre. */
function conectar(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(BASE + path);
    const c = { ws, log: [], esperando: [], bot: false, view: null };
    c.send = (obj) => ws.send(JSON.stringify(obj));
    c.limpiar = () => { c.log.length = 0; };
    // Espera un mensaje que cumpla `pred` (mira lo ya recibido y lo que venga).
    c.esperar = (pred, que, ms = 5000) => new Promise((res, rej) => {
      const ya = c.log.find(pred);
      if (ya) return res(ya);
      const w = { pred, res };
      w.timer = setTimeout(() => {
        c.esperando = c.esperando.filter((x) => x !== w);
        rej(new Error(`No llegó: ${que}`));
      }, ms);
      c.esperando.push(w);
    });
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      c.log.push(msg);
      if (msg.t === 'state') c.view = msg.view;
      for (const w of [...c.esperando]) {
        if (w.pred(msg)) {
          clearTimeout(w.timer);
          c.esperando = c.esperando.filter((x) => x !== w);
          w.res(msg);
        }
      }
      if (c.bot) jugarSolo(c, msg);
    });
    ws.addEventListener('open', () => resolve(c));
    ws.addEventListener('error', () => reject(new Error(`No se pudo conectar a ${BASE + path}. ¿Está corriendo npm run dev?`)));
  });
}

/** Espera un mensaje; si llega, imprime ✔ y si no, tira error (corta la prueba). */
async function paso(c, pred, texto, ms) {
  await c.esperar(pred, texto, ms);
  check(true, texto);
}

/** Bot tonto: cuando le toca, juega una acción legal al azar (casi siempre una carta). */
function jugarSolo(c, msg) {
  if (msg.t !== 'state') return;
  const v = msg.view;
  if (!v.hand || v.hand.awaiting !== v.me) return;
  const legal = v.hand.legal;
  const quiero = legal.find((a) => a.type === 'quiero');
  const jugadas = legal.filter((a) => a.type === 'play');
  let accion;
  if (quiero) accion = Math.random() < 0.7 ? quiero : legal.find((a) => a.type === 'noquiero');
  else if (jugadas.length && Math.random() < 0.85) accion = elegir(jugadas);
  else accion = elegir(legal.filter((a) => a.type !== 'mazo'));
  c.send({ t: 'action', action: accion });
}

function activarBot(c) {
  c.bot = true;
  jugarSolo(c, { t: 'state', view: c.view }); // reacciona al estado que ya tiene
}

async function main() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 5 }, () => elegir([...letras])).join('');
  console.log(`Mesa de prueba: ${code}  (servidor: ${BASE})\n`);

  // --- crear y sentarse ---
  const fantasma = await conectar('/ws/ZZZZZ');
  await paso(fantasma, (m) => m.code === 'no_existe', 'Entrar a una mesa que no existe → error no_existe');

  const a = await conectar(`/ws/${code}?objetivo=15&jugadores=2`);
  await paso(a, (m) => m.t === 'presence' && m.seats.length === 2, 'Crear la mesa con el primer WebSocket (2 asientos)');
  a.send({ t: 'join', name: 'Ana' });
  await paso(a, (m) => m.t === 'joined' && m.seat === 0, 'Ana se sienta en el asiento 0');

  const repetida = await conectar(`/ws/${code}?objetivo=15&jugadores=2`);
  await paso(repetida, (m) => m.code === 'en_uso', 'Crear con un código ya usado → error en_uso');

  const b = await conectar(`/ws/${code}`);
  b.send({ t: 'join', name: 'Beto' });
  await paso(b, (m) => m.t === 'joined' && m.seat === 1, 'Beto se sienta en el asiento 1');
  await paso(a, (m) => m.t === 'state', 'Al llenarse la mesa arranca la partida (Ana recibe su vista)');
  await paso(b, (m) => m.t === 'state', '… y Beto la suya');

  const vistaA = JSON.stringify(a.view);
  check(a.view.hand.myCards.length === 3 && !('seed' in a.view), 'Ana ve sus 3 cartas y la vista no expone la semilla');
  check(!b.view.hand.myCards.some((c) => vistaA.includes(JSON.stringify(c))), 'Ana no ve las cartas de Beto');

  // --- partida completa con bots ---
  console.log('\nJugando una partida completa con dos bots al azar…');
  activarBot(a);
  activarBot(b);
  const fin = await a.esperar((m) => m.t === 'events' && m.events.some((e) => e.type === 'gameEnd'), 'fin de la partida', 60000);
  a.bot = b.bot = false;
  const score = fin.events.find((e) => e.type === 'gameEnd').score;
  check(Math.max(...score) >= 15, `La partida terminó ${score.join(' a ')} (alguien llegó a 15)\n`);

  // --- revancha ---
  a.limpiar();
  b.limpiar();
  a.send({ t: 'rematch' });
  await paso(b, (m) => m.t === 'presence' && m.seats[0].rematch, 'Ana pide revancha y Beto lo ve');
  b.send({ t: 'rematch' });
  await paso(a, (m) => m.t === 'state' && m.view.winner === null && m.view.handNumber === 1
    && m.view.score[0] === 0 && m.view.score[1] === 0, 'Con las dos revanchas arranca otra partida (0 a 0)');

  // --- levantarse y volver a sentarse ---
  console.log('');
  a.limpiar();
  b.send({ t: 'stand' });
  await paso(a, (m) => m.t === 'presence' && m.seats[1].occupied === false, 'Beto se levanta → asiento libre (sigue conectado)');
  b.limpiar();
  b.send({ t: 'join', name: 'Beto', seat: 1 });
  await paso(b, (m) => m.t === 'joined' && m.seat === 1, 'Beto vuelve a sentarse eligiendo el asiento 1');

  // --- desconexión y reconexión ---
  a.limpiar();
  b.ws.close();
  await paso(a, (m) => m.t === 'presence' && m.seats[1].occupied === false, 'Beto se desconecta → su asiento queda libre');
  a.limpiar();
  a.send({ t: 'action', action: { type: 'truco' } });
  await paso(a, (m) => m.code === 'pausa', 'Ana actúa con la mesa incompleta → error pausa');

  const b2 = await conectar(`/ws/${code}`);
  b2.send({ t: 'join', name: 'Beto2' });
  await paso(b2, (m) => m.t === 'joined' && m.seat === 1, 'Alguien nuevo entra y toma el asiento libre (1)');
  await paso(b2, (m) => m.t === 'state' && m.view.players[1].name === 'Beto2', 'Retoma la partida con su nombre nuevo');
  await paso(a, (m) => m.t === 'state' && m.view.players[1].name === 'Beto2', 'Ana recibe el estado actualizado');

  b2.limpiar();
  a.send({ t: 'action', action: a.view.hand.legal.find((x) => x.type === 'play') });
  await paso(b2, (m) => m.t === 'events' && m.events.some((e) => e.type === 'play'), 'Ana juega una carta y Beto2 la ve: la partida sigue');

  // --- se van todos ---
  a.ws.close();
  b2.ws.close();
  await dormir(500);
  const tarde = await conectar(`/ws/${code}`);
  await paso(tarde, (m) => m.code === 'no_existe', 'Cuando se van todos, la mesa se destruye (no_existe)');

  // --- heartbeat (solo con --lento) ---
  if (LENTO) {
    console.log('\nPrueba de heartbeat: Dani se queda mudo 45 s…');
    const c1 = await conectar(`/ws/${code}?objetivo=15&jugadores=2`);
    c1.send({ t: 'join', name: 'Cami' });
    await paso(c1, (m) => m.t === 'joined' && m.seat === 0, 'Cami se sienta');
    const c2 = await conectar(`/ws/${code}`);
    c2.send({ t: 'join', name: 'Dani' });
    await paso(c2, (m) => m.t === 'joined' && m.seat === 1, 'Dani se sienta');
    const pinger = setInterval(() => c1.send({ t: 'ping' }), 15000); // Cami sí manda ping
    await paso(c1, (m) => m.t === 'presence' && m.seats[1].occupied === false, 'Dani calla → su asiento se libera solo', 70000);
    clearInterval(pinger);
  }
}

main()
  .then(() => {
    console.log(fallos ? `\n${fallos} chequeos fallaron` : '\nTodo bien');
    process.exit(fallos ? 1 : 0);
  })
  .catch((e) => {
    console.log(`✘ ${e.message}`);
    process.exit(1);
  });
