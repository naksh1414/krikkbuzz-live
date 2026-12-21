import type http from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer } from 'ws';
import { ballEvents, ballsSince } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import { HttpError } from '../errors.js';
import { parseSince } from '../matches/since.js';
import { matchExists } from '../matches/repository.js';
import { Hub } from './hub.js';

export type WsOpts = { hub?: Hub; ballsSince?: (m: string, s: number) => Promise<Ball[]> };

export function attachWs(server: http.Server, opts: WsOpts = {}): void {
  const hub = opts.hub ?? new Hub();
  const load = opts.ballsSince ?? ballsSince;
  const wss = new WebSocketServer({ noServer: true });

  const onBall = (b: Ball) => hub.broadcast(b.matchId, { type: 'ball', ...b });
  ballEvents.on('ball', onBall);

  // dead peers: ping every 30s, drop whoever missed the previous pong
  const alive = new WeakSet<object>();
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) { ws.terminate(); continue; }
      alive.delete(ws);
      ws.ping();
    }
  }, 30_000);
  beat.unref();

  const refuse = (socket: Duplex, code: string) => socket.end(`HTTP/1.1 ${code}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);

  server.on('upgrade', async (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname !== '/ws') return void socket.destroy();
    // browsers send Origin; non-browser clients omit it and pass
    const origin = req.headers.origin;
    if (origin) {
      const allowed = (process.env.WS_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim());
      let host = '';
      try { host = new URL(origin).host; } catch { /* malformed origin stays refused */ }
      // behind a proxy the Host header may be rewritten, so also accept the forwarded host; local dev proxies need loopback origins
      const sameSite = host === req.headers.host || host === req.headers['x-forwarded-host'];
      const loopbackDev = process.env.NODE_ENV !== 'production' && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
      if (!sameSite && !loopbackDev && !allowed.includes(origin)) return void refuse(socket, '403 Forbidden');
    }
    const id = url.searchParams.get('matchId');
    if (!id) return void refuse(socket, '400 Bad Request');
    try { if (!(await matchExists(id))) return void refuse(socket, '404 Not Found'); }
    catch { return void refuse(socket, '500 Internal Server Error'); }
    wss.handleUpgrade(req, socket, head, (ws) => {
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      ws.on('error', () => ws.terminate());
      const matchId = id;
      let since: number;
      try { since = parseSince(url.searchParams.get('since') ?? undefined); }
      catch (e) { if (e instanceof HttpError) return void ws.close(1008, 'invalid since'); throw e; }
      void hub.join(matchId, ws, since, load);
    });
  });

  server.on('close', () => {
    ballEvents.off('ball', onBall);
    clearInterval(beat);
    wss.close();
  });
}
