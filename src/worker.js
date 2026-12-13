// worker.js — puerta de entrada. Solo rutea: /ws/CODIGO va a la mesa (Durable Object).
// Los archivos de public/ los sirve Cloudflare directamente (gratis), sin pasar por acá.

// Cloudflare necesita que la clase del Durable Object se exporte desde este archivo.
export { Table } from './table.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/ws\/([A-Za-z0-9]{4,5})$/);
    if (!m) return new Response('No encontrado', { status: 404 });

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Se esperaba una conexión WebSocket', { status: 426 });
    }

    // Mismo código (sin importar mayúsculas) = misma mesa.
    const code = m[1].toUpperCase();
    const stub = env.TABLE.get(env.TABLE.idFromName(code));
    return stub.fetch(request); // la mesa lee ?objetivo=..&jugadores=.. de la URL
  },
};
