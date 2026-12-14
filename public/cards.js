// cards.js — dibuja las cartas españolas, el dorso y los muñequitos en SVG. No toca el estado de la app.
// Interfaz: cardSvg(card) · backSvg() · muniecoSvg(n) · nombreCarta(card)  (todas devuelven strings)

const TINTA = '#2b2418';
const ORO = '#e9bd3c';
const ORO_OSC = '#7a4f00';

const PALOS = {
  oro: {
    color: ORO_OSC,
    manto: '#b3382c',
    glifo:
      `<circle r="10.5" fill="${ORO}" stroke="${ORO_OSC}" stroke-width="1.5"/>` +
      `<circle r="7.6" fill="none" stroke="${ORO_OSC}" stroke-width="1" stroke-dasharray="1.6 1.4"/>` +
      `<circle r="3.4" fill="#f6d77a" stroke="${ORO_OSC}" stroke-width="1.1"/>` +
      `<path d="M0,-6.4 V-4.4 M0,6.4 V4.4 M-6.4,0 H-4.4 M6.4,0 H4.4" stroke="${ORO_OSC}" stroke-width="1.1"/>`,
  },
  copa: {
    color: '#8c2418',
    manto: '#2f6f9f',
    glifo:
      '<path d="M-9,-9 H9 C9,0 5,4 0,4 C-5,4 -9,0 -9,-9 Z" fill="#d4402f" stroke="#6e1a12" stroke-width="1.4" stroke-linejoin="round"/>' +
      `<path d="M-9,-9 H9" stroke="${ORO}" stroke-width="2.4"/>` +
      `<rect x="-1.6" y="4" width="3.2" height="5.5" fill="${ORO}" stroke="#6e1a12" stroke-width="1"/>` +
      `<path d="M-6.5,11.5 Q0,7.5 6.5,11.5 Z" fill="${ORO}" stroke="#6e1a12" stroke-width="1.2" stroke-linejoin="round"/>` +
      '<path d="M-5.5,-5.5 Q-5.5,-1.5 -2.5,0.5" stroke="#f3a398" fill="none" stroke-width="1.3" stroke-linecap="round"/>',
  },
  espada: {
    color: '#233a58',
    manto: '#3f8f5a',
    glifo:
      '<path d="M0,-12.5 L2.8,-7.5 V3 H-2.8 V-7.5 Z" fill="#dfe6ee" stroke="#233a58" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M0,-9.5 V2" stroke="#9fb0c4" stroke-width="1"/>' +
      `<path d="M-8.5,3.2 Q-8.5,6.2 -5.2,5.8 H5.2 Q8.5,6.2 8.5,3.2 Q5,4.6 0,4.6 Q-5,4.6 -8.5,3.2 Z" fill="${ORO}" stroke="${ORO_OSC}" stroke-width="1.1" stroke-linejoin="round"/>` +
      `<rect x="-1.6" y="5.6" width="3.2" height="4.8" fill="${ORO_OSC}"/>` +
      `<circle cy="11.8" r="1.9" fill="${ORO}" stroke="${ORO_OSC}" stroke-width="1"/>`,
  },
  basto: {
    color: '#4a2f16',
    manto: '#8a5aa8',
    glifo:
      '<path d="M-2.6,-11 Q-4,-6 -2.8,0 Q-4,6 -2.6,11 H2.6 Q4,6 2.8,0 Q4,-6 2.6,-11 Z" fill="#7b5230" stroke="#3a2412" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<ellipse cy="-11" rx="2.9" ry="1.4" fill="#9a6c3f" stroke="#3a2412" stroke-width="1"/>' +
      '<circle cx="-3.4" cy="-4" r="2" fill="#6a4426" stroke="#3a2412" stroke-width="1"/>' +
      '<circle cx="3.4" cy="3.2" r="2" fill="#6a4426" stroke="#3a2412" stroke-width="1"/>' +
      '<path d="M3,-8 Q9.5,-9.5 8.5,-4 Q4,-3.5 3,-8 Z" fill="#3f8f3f" stroke="#1f5a1f" stroke-width=".8"/>' +
      '<path d="M-3,7 Q-9.5,5.5 -8.5,10.5 Q-4,10.5 -3,7 Z" fill="#3f8f3f" stroke="#1f5a1f" stroke-width=".8"/>',
  },
};

// Posiciones de los símbolos en el centro de la carta (viewBox 100 x 150).
const POS = {
  2: [[50, 48], [50, 102]],
  3: [[50, 42], [50, 75], [50, 108]],
  4: [[34, 48], [66, 48], [34, 102], [66, 102]],
  5: [[34, 48], [66, 48], [50, 75], [34, 102], [66, 102]],
  6: [[34, 42], [66, 42], [34, 75], [66, 75], [34, 108], [66, 108]],
  7: [[34, 42], [66, 42], [50, 58], [34, 75], [66, 75], [34, 108], [66, 108]],
};

export function nombreCarta(card) {
  return `${card?.num} de ${card?.palo}`;
}

// ---------- figuras: sota (10), caballo (11), rey (12) ----------
function figura(num, glifo, manto) {
  const g = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${glifo}</g>`;
  const trazo = `stroke="${TINTA}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"`;
  const ojos = (x, y) =>
    `<circle cx="${x - 3}" cy="${y}" r="1" fill="${TINTA}"/><circle cx="${x + 3}" cy="${y}" r="1" fill="${TINTA}"/>`;

  if (num === 12) { // rey: corona, barba y capa
    return (
      `<path d="M27,118 L33,84 Q50,74 67,84 L73,118 Z" fill="${manto}" ${trazo}/>` +
      `<path d="M43,80 L50,98 L57,80 Q50,84 43,80 Z" fill="#f7f0de" ${trazo}/>` +
      `<circle cx="50" cy="66" r="9.5" fill="#f1c9a0" ${trazo}/>` +
      `<path d="M41,68 Q50,87 59,68 Q50,74 41,68 Z" fill="#6b4a2b" ${trazo}/>` +
      `<path d="M40,60 L41,46 L46,52 L50,43 L54,52 L59,46 L60,60 Z" fill="${ORO}" ${trazo}/>` +
      ojos(50, 65) +
      g(63, 104, 1)
    );
  }
  if (num === 11) { // caballo: jinete sobre un caballo blanco
    return (
      `<path d="M24,98 Q24,90 36,90 L62,90 Q70,88 70,78 L74,70 L83,74 L79,82 Q76,90 76,100 L76,118 L71,118 L69,104 L58,106 L56,118 L51,118 L49,106 L36,106 L34,118 L29,118 Z" fill="#f2e8cc" ${trazo}/>` +
      `<path d="M70,78 Q66,72 66,66" fill="none" stroke="#6b4a2b" stroke-width="3" stroke-linecap="round"/>` +
      `<circle cx="80" cy="73" r="1" fill="${TINTA}"/>` +
      `<path d="M38,90 L40,72 Q47,68 54,72 L56,90 Z" fill="${manto}" ${trazo}/>` +
      `<circle cx="47" cy="63" r="7.5" fill="#f1c9a0" ${trazo}/>` +
      `<path d="M39,60 Q47,47 55,60 Q47,56 39,60 Z" fill="${manto}" ${trazo}/>` +
      `<path d="M53,53 Q64,45 62,58" fill="none" stroke="${ORO_OSC}" stroke-width="2" stroke-linecap="round"/>` +
      ojos(47, 63) +
      g(30, 80, 0.8)
    );
  }
  // sota: paje de pie con sombrero y pluma
  return (
    `<rect x="39" y="100" width="8" height="17" fill="#f7f0de" ${trazo}/>` +
    `<rect x="53" y="100" width="8" height="17" fill="${manto}" ${trazo}/>` +
    `<path d="M34,102 L38,78 Q50,72 62,78 L66,102 Z" fill="${manto}" ${trazo}/>` +
    `<path d="M34,102 H66" stroke="${ORO}" stroke-width="2.4"/>` +
    `<circle cx="50" cy="66" r="8.5" fill="#f1c9a0" ${trazo}/>` +
    `<path d="M40,63 Q50,46 60,63 Q50,58 40,63 Z" fill="${manto}" ${trazo}/>` +
    `<path d="M57,52 Q70,44 68,60" fill="none" stroke="${ORO_OSC}" stroke-width="2" stroke-linecap="round"/>` +
    ojos(50, 66) +
    g(67, 92, 0.95)
  );
}

export function cardSvg(card) {
  // Se valida todo lo que viene de afuera: solo se arma markup propio.
  const palo = Object.hasOwn(PALOS, card?.palo) ? card.palo : 'oro';
  const num = Number.isInteger(card?.num) ? Math.min(12, Math.max(1, card.num)) : 1;
  const { color, glifo, manto } = PALOS[palo];
  const g = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${glifo}</g>`;

  const esquina =
    `<text x="15" y="25" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="18" fill="${color}">${num}</text>` +
    g(15, 38, 0.5);

  // Rama verde de fondo en espadas y bastos, como en el mazo de toda la vida.
  const rama = (palo === 'espada' || palo === 'basto') && num >= 2 && num <= 7
    ? '<path d="M50,36 Q36,56 50,75 Q64,94 50,114" stroke="#3f8f3f" stroke-width="1.8" fill="none" opacity=".75"/>'
    : '';

  let centro;
  if (POS[num]) centro = rama + POS[num].map(([x, y]) => g(x, y, num >= 6 ? 0.98 : 1.15)).join('');
  else if (num === 1) centro = `<circle cx="50" cy="75" r="33" fill="${color}" opacity=".07"/>` + g(50, 75, 3.4);
  else centro = `<path d="M24,120 Q50,112 76,120" fill="none" stroke="${color}" stroke-opacity=".25"/>` + figura(num, glifo, manto);

  return (
    `<svg viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${num} de ${palo}">` +
    `<rect x="1.5" y="1.5" width="97" height="147" rx="9" fill="#f7f0de" stroke="${TINTA}" stroke-width="2"/>` +
    `<rect x="5" y="5" width="90" height="140" rx="6" fill="none" stroke="${color}" stroke-opacity=".28" stroke-width="1"/>` +
    esquina +
    `<g transform="rotate(180 50 75)">${esquina}</g>` +
    centro +
    '</svg>'
  );
}

export function backSvg() {
  return (
    '<svg viewBox="0 0 100 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    '<rect x="1.5" y="1.5" width="97" height="147" rx="9" fill="#7a1f2b" stroke="#2b2418" stroke-width="2"/>' +
    '<rect x="9" y="9" width="82" height="132" rx="5" fill="none" stroke="#e2b84e" stroke-width="1.5"/>' +
    '<path d="M50,30 L76,75 L50,120 L24,75 Z" fill="none" stroke="#e2b84e" stroke-width="1.5"/>' +
    '<path d="M50,45 L65,75 L50,105 L35,75 Z" fill="none" stroke="#e2b84e" stroke-width="1" opacity=".7"/>' +
    '<circle cx="50" cy="75" r="8" fill="#e2b84e" opacity=".85"/>' +
    '</svg>'
  );
}

// ---------- muñequito (busto de frente, para los rivales y los asientos) ----------
const PIELES = [['#f1c9a0', '#dca67c'], ['#e0ac7e', '#c78d60'], ['#c68a5c', '#a96e43']];
const PELOS = ['#3b2a1c', '#1d1a16', '#8a5a2b', '#b5651d'];
const CAMISAS = ['#2f6f9f', '#b8473a', '#4f8a4f', '#8a5aa8', '#d1962b', '#3a7d7d'];

export function muniecoSvg(n = 0, mujer = false) {
  const i = Math.abs(Number(n) | 0);
  const [piel, sombra] = PIELES[i % 3];
  const pelo = PELOS[(i * 2 + 1) % 4];
  const camisa = CAMISAS[i % 6];
  const linea = 'stroke="#1d1a16" stroke-opacity=".55" stroke-width="1.5" stroke-linejoin="round"';
  const bigote = !mujer && i % 2 === 1 ? `<path d="M49,50 Q60,45 71,50 Q60,53 49,50 Z" fill="${pelo}"/>` : '';
  const peloAtras = mujer ? `<path d="M28,44 C22,2 98,2 92,44 C94,62 96,80 102,96 L18,96 C24,80 26,62 28,44 Z" fill="${pelo}"/>` : '';
  const pestanas = mujer ? '<path d="M47,38.5 L45,36.5 M73,38.5 L75,36.5" stroke="#1d1a16" stroke-width="1.6" stroke-linecap="round"/>' : '';
  const aros = mujer
    ? `<circle cx="37.5" cy="50" r="2.2" fill="${ORO}" stroke="${ORO_OSC}" stroke-width=".8"/><circle cx="82.5" cy="50" r="2.2" fill="${ORO}" stroke="${ORO_OSC}" stroke-width=".8"/>`
    : '';
  const boca = mujer
    ? '<path d="M51,55 Q60,63 69,55 Q60,58 51,55 Z" fill="#c24a5c" stroke="#8a2a38" stroke-width="1" stroke-linejoin="round"/>'
    : '<path d="M51,55 Q60,61 69,54" fill="none" stroke="#7a3b2b" stroke-width="2.2" stroke-linecap="round"/>';
  return (
    '<svg viewBox="0 0 120 110" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    peloAtras +
    `<path d="M8,110 C8,80 30,70 60,70 C90,70 112,80 112,110 Z" fill="${camisa}" ${linea}/>` +
    `<rect x="52" y="56" width="16" height="20" rx="6" fill="${sombra}"/>` +
    `<path d="M50,71 L60,84 L70,71 Z" fill="${sombra}"/>` +
    `<ellipse cx="38" cy="42" rx="3.6" ry="5.2" fill="${piel}" ${linea}/>` +
    `<ellipse cx="82" cy="42" rx="3.6" ry="5.2" fill="${piel}" ${linea}/>` +
    `<ellipse cx="60" cy="40" rx="22" ry="26" fill="${piel}" ${linea}/>` +
    `<path d="M37,38 C34,12 54,6 64,8 C82,10 87,26 83,38 C80,28 72,23 60,23 C50,23 41,28 37,38 Z" fill="${pelo}"/>` +
    aros +
    '<circle cx="50.5" cy="41" r="2.4" fill="#1d1a16"/><circle cx="69.5" cy="41" r="2.4" fill="#1d1a16"/>' +
    pestanas +
    `<path d="M44,35 L56,34 M64,34 L76,35" stroke="${pelo}" stroke-width="${mujer ? 1.8 : 2.2}" stroke-linecap="round"/>` +
    `<path d="M60,41 L57.5,49 H62" fill="none" stroke="${sombra}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` +
    bigote +
    boca +
    '</svg>'
  );
}

// ---------- contador con palitos (fósforos): grupos de 5 = cuadrado + diagonal ----------
// 15 puntos = una fila de 3 cuadrados; 30 puntos = dos filas (malas arriba, buenas abajo).
export function palitosSvg(pts, target) {
  const meta = Number(target) > 15 ? 30 : 15;
  const total = Math.max(0, Math.min(Number(pts) | 0, meta));
  const filas = meta / 15, porFila = 3, U = 28;
  const lados = [[5, 5, 23, 5], [23, 5, 23, 23], [23, 23, 5, 23], [5, 23, 5, 5], [5, 23, 23, 5]]; // la 5ª es la diagonal
  let fondo = '', palos = '';
  for (let g = 0; g < filas * porFila; g++) {
    const ox = (g % porFila) * U, oy = Math.floor(g / porFila) * U;
    lados.forEach(([x1, y1, x2, y2], k) => {
      const a = `x1="${x1 + ox}" y1="${y1 + oy}" x2="${x2 + ox}" y2="${y2 + oy}"`;
      fondo += `<line ${a} stroke="#fff" stroke-opacity=".13" stroke-width="3" stroke-linecap="round"/>`;
      if (g * 5 + k < total) {
        palos +=
          `<line ${a} stroke="#ecd9a8" stroke-width="3.2" stroke-linecap="round"/>` +
          `<circle cx="${x1 + ox}" cy="${y1 + oy}" r="2.6" fill="#c0392b"/>`;
      }
    });
  }
  return (
    `<svg viewBox="0 0 ${porFila * U} ${filas * U}" width="${porFila * U}" height="${filas * U}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${total} puntos">` +
    fondo + palos + '</svg>'
  );
}
