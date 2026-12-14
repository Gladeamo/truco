// sounds.js — sonidos sintetizados con Web Audio (sin archivos) + voz del navegador para los cantos.
// Interfaz: sonidos.tocar(nombre) · sonidos.cantar(texto, respaldo) · sonidos.silenciado (get/set)
const KEY = 'truco.silencio';
const SS = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

let ctx = null;
let master = null;
let ruidoBuf = null;
let mudo = false;
try { mudo = localStorage.getItem(KEY) === '1'; } catch { /* sin storage */ }

// ---------- Web Audio ----------
/** Crea el AudioContext la primera vez y lo despierta si el navegador lo dejó dormido. */
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
    ruidoBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
    const d = ruidoBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Sube rápido y baja suave: evita "clics" al empezar y terminar. */
function envolver(g, t0, dur, vol) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}

function tono(freq, t0, dur, { type = 'sine', vol = 0.3, hasta = null } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (hasta) o.frequency.exponentialRampToValueAtTime(hasta, t0 + dur);
  envolver(g, t0, dur, vol);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function golpe(t0, dur, { vol = 0.3, tipo = 'lowpass', freq = 2000 } = {}) {
  const s = ctx.createBufferSource();
  s.buffer = ruidoBuf;
  const f = ctx.createBiquadFilter();
  f.type = tipo;
  f.frequency.value = freq;
  const g = ctx.createGain();
  envolver(g, t0, dur, vol);
  s.connect(f).connect(g).connect(master);
  s.start(t0);
  s.stop(t0 + dur + 0.02);
}

function arpegio(t0, notas, paso, type = 'triangle', vol = 0.28) {
  notas.forEach((n, i) => tono(n, t0 + i * paso, i === notas.length - 1 ? paso * 3 : paso * 1.6, { type, vol }));
}

const EFECTOS = {
  carta: (t) => { golpe(t, 0.07, { vol: 0.35, freq: 1800 }); tono(150, t, 0.09, { vol: 0.35, hasta: 60 }); },
  // 6 chasquidos cada 120 ms: coinciden con el reparto visual (las cartas llegan alternadas)
  reparto: (t) => { for (let i = 0; i < 6; i++) golpe(t + i * 0.12, 0.05, { vol: 0.22, tipo: 'bandpass', freq: 3200 }); },
  canto: (t) => { tono(660, t, 0.14, { type: 'triangle' }); tono(990, t + 0.12, 0.24, { type: 'triangle' }); },
  quiero: (t) => { tono(523, t, 0.12, { type: 'triangle' }); tono(784, t + 0.1, 0.22, { type: 'triangle' }); },
  noquiero: (t) => { tono(392, t, 0.12, { type: 'triangle' }); tono(262, t + 0.1, 0.26, { type: 'triangle' }); },
  ganaMano: (t) => arpegio(t, [523, 659, 784], 0.11),
  pierdeMano: (t) => arpegio(t, [392, 330, 262], 0.13, 'sine', 0.3),
  ganaPartida: (t) => arpegio(t, [523, 659, 784, 1047, 1319], 0.12),
  pierdePartida: (t) => arpegio(t, [392, 349, 311, 262], 0.22, 'sine', 0.3),
};

// ---------- voz (speechSynthesis) ----------
let voz = null;
let vocesListas = false;
function elegirVoz() {
  const vs = SS.getVoices();
  vocesListas = vs.length > 0;
  voz = vs.find((v) => /^es[-_]AR/i.test(v.lang))
    || vs.find((v) => /^es[-_](419|US|MX)/i.test(v.lang))
    || vs.find((v) => /^es/i.test(v.lang))
    || null;
}
if (SS) {
  elegirVoz();
  SS.addEventListener?.('voiceschanged', elegirVoz); // en algunos navegadores las voces cargan después
}
/** Hay voz usable: si ya se cargaron las voces tiene que haber una en español. */
const hayVoz = () => !!SS && (!vocesListas || !!voz);

function decir(texto) {
  const u = new SpeechSynthesisUtterance(texto.replace(/[¡!¿?]/g, '').trim());
  u.lang = voz?.lang || 'es-AR';
  if (voz) u.voice = voz;
  u.rate = 1.1;
  u.pitch = 1.25;
  u.volume = 1;
  if (SS.speaking) SS.cancel(); // un canto nuevo corta al anterior
  SS.speak(u);
}

// ---------- desbloqueo: el navegador solo deja sonar después de un toque ----------
let vozDestrabada = false;
function desbloquear() {
  if (!mudo) audio();
  if (SS && !vozDestrabada) { // en iOS la primera voz tiene que salir de un toque: va una muda
    vozDestrabada = true;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    SS.speak(u);
  }
}
if (typeof document !== 'undefined') {
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, desbloquear, true);
}

// ---------- API ----------
export const sonidos = {
  get silenciado() { return mudo; },
  set silenciado(v) {
    mudo = !!v;
    try { localStorage.setItem(KEY, mudo ? '1' : '0'); } catch { /* sin storage */ }
    if (mudo && SS) SS.cancel();
  },
  /** Efecto sintetizado por nombre (ver EFECTOS). Nunca tira error: el sonido no puede romper el juego. */
  tocar(nombre) {
    if (mudo) return;
    try {
      const c = audio();
      const f = EFECTOS[nombre];
      if (c && f) f(c.currentTime + 0.02);
    } catch { /* sin audio */ }
  },
  /** Dice el texto del globo con voz; si no hay voz en español, suena el efecto `respaldo` (puede ser null). */
  cantar(texto, respaldo) {
    if (mudo) return;
    try {
      if (hayVoz()) decir(texto);
      else if (respaldo) this.tocar(respaldo);
    } catch { /* sin voz */ }
  },
};
