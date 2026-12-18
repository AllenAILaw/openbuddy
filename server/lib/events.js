// Tiny in-process publish/subscribe used by SSE and WebSocket bridges.
const clients = new Set();

export function addClient(res) {
  clients.add(res);
  res.write(': connected\n\n');
  return () => clients.delete(res);
}

export function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try { res.write(payload); } catch { clients.delete(res); }
  }
}

const listeners = new Map();
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event)?.delete(fn);
}
export function emitLocal(event, data) {
  for (const fn of listeners.get(event) || []) {
    try { fn(data); } catch (err) { console.error('[emitLocal]', err); }
  }
  broadcast(event, data);
}

export function clientCount() { return clients.size; }
