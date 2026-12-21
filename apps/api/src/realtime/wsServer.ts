import type http from 'node:http';
import { WebSocketServer } from 'ws';
import { ballEvents, ballsSince } from '../matches/ballStore.js';
import type { Ball } from '../matches/types.js';
import { HttpError } from '../errors.js';
import { parseSince } from '../matches/since.js';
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

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname !== '/ws') return void socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      alive.add(ws);
      ws.on('pong', () => alive.add(ws));
      ws.on('error', () => ws.terminate());
      const matchId = url.searchParams.get('matchId');
      if (!matchId) return void ws.close(1008, 'matchId required');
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
