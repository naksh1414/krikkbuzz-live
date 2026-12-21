'use client';
import { useEffect, useState } from 'react';
import { MatchSocket } from './matchSocket';
import type { MatchState, SocketStatus } from './types';

const empty: MatchState = { balls: [], commentary: {}, chat: [], leaderboard: [] };

export function useMatchSocket(matchId: string): MatchState & { status: SocketStatus } {
  const [snap, setSnap] = useState<MatchState & { status: SocketStatus }>({ ...empty, status: 'connecting' });
  useEffect(() => {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const sock: MatchSocket = new MatchSocket(matchId, {
      baseUrl: `${proto}//${location.host}`,
      makeSocket: (u) => {
        const ws = new WebSocket(u);
        const h = {
          onopen: null as (() => void) | null,
          onmessage: null as ((e: { data: string }) => void) | null,
          onclose: null as (() => void) | null,
          close: () => ws.close(),
        };
        ws.onopen = () => h.onopen?.();
        ws.onmessage = (e) => h.onmessage?.({ data: String(e.data) });
        ws.onclose = () => h.onclose?.();
        return h;
      },
      onChange: () => setSnap({ ...sock.state(), status: sock.status() }),
    });
    setSnap({ ...empty, status: 'connecting' });
    sock.start();
    return () => sock.stop();
  }, [matchId]);
  return snap;
}
