import { WebSocket } from 'ws';
import type { Ball } from '../matches/types.js';
import type { Broadcaster } from '../ports.js';

type Msg = { type: string; [k: string]: unknown };
type Client = { ws: WebSocket; live: boolean; buf: Msg[] };
const MAX_BUFFERED = 1 << 20; // shortcut: slow consumers are dropped, not queued; revisit with per-client queues

export class Hub implements Broadcaster {
  private rooms = new Map<string, Set<Client>>();

  /** open sockets per match room, for the admin dashboard */
  counts(): { total: number; perMatch: Record<string, number> } {
    const perMatch = Object.fromEntries([...this.rooms].map(([id, r]) => [id, r.size]));
    return { total: Object.values(perMatch).reduce((n, k) => n + k, 0), perMatch };
  }

  broadcast(matchId: string, msg: Msg): void {
    const room = this.rooms.get(matchId);
    if (!room) return;
    const data = JSON.stringify(msg); // serialise once
    for (const c of room) {
      if (!c.live) c.buf.push(msg);
      else if (c.ws.readyState === WebSocket.OPEN) {
        if (c.ws.bufferedAmount > MAX_BUFFERED) c.ws.terminate();
        else c.ws.send(data);
      }
    }
  }

  // register first (buffering), then replay, then flush buffered live messages newer than the replay
  async join(matchId: string, ws: WebSocket, since: number, load: (m: string, s: number) => Promise<Ball[]>): Promise<void> {
    const c: Client = { ws, live: false, buf: [] };
    let room = this.rooms.get(matchId);
    if (!room) this.rooms.set(matchId, (room = new Set()));
    room.add(c);
    ws.on('close', () => {
      room.delete(c);
      if (!room.size) this.rooms.delete(matchId);
    });
    try {
      const balls = await load(matchId, since);
      let last = 0;
      for (const b of balls) { ws.send(JSON.stringify({ type: 'ball', ...b })); last = b.seq; }
      for (const m of c.buf) {
        if (m.type === 'ball' && typeof m.seq === 'number' && m.seq <= last) continue; // already replayed
        ws.send(JSON.stringify(m));
      }
      c.buf = [];
      c.live = true; // no await since the load: nothing can interleave
    } catch (e) {
      console.error('ws replay failed', e);
      ws.close(1011);
    }
  }
}
