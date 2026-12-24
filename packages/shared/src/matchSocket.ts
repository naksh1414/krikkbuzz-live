import type { Ball, ChatMsg, MatchEnd, MatchState, OverBreak, Row, SocketStatus } from './types';

type WsLike = {
  onopen: (() => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
  onclose: (() => void) | null;
  close(): void;
};
type Options = { baseUrl: string; makeSocket: (url: string) => WsLike; onChange: () => void; random?: () => number };
type Frame =
  | ({ type: 'ball' } & Ball)
  | { type: 'commentary'; seq: number; text: string }
  | ({ type: 'chat' } & ChatMsg)
  | { type: 'leaderboard'; rows: Row[] }
  | ({ type: 'over_break' } & OverBreak)
  | ({ type: 'match_end' } & Omit<MatchEnd, 'at'>);

const MIN_MS = 500;
const MAX_MS = 15_000;

/** exponential, capped, with jitter in the upper half so clients dropped together do not reconnect together */
export const backoffMs = (attempt: number, random: () => number = Math.random): number => {
  const base = Math.min(MIN_MS * 2 ** attempt, MAX_MS);
  return base / 2 + (base / 2) * random();
};

export class MatchSocket {
  private ws: WsLike | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private attempts = 0;
  private stopped = true;
  private lastSeq = 0;
  private _status: SocketStatus = 'connecting';
  private _state: MatchState = { balls: [], commentary: {}, chat: [], leaderboard: [] };

  constructor(private matchId: string, private opts: Options) {}

  status(): SocketStatus { return this._status; }
  state(): MatchState { return this._state; }

  start(): void { this.stopped = false; this.connect(); }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    if (this.ws) { this.ws.onclose = null; this.ws.close(); }
    this.ws = null;
  }

  private connect(): void {
    const url = `${this.opts.baseUrl}/ws?matchId=${encodeURIComponent(this.matchId)}&since=${this.lastSeq}`;
    const ws = this.opts.makeSocket(url);
    this.ws = ws;
    ws.onopen = () => { this.attempts = 0; this.setStatus('live'); };
    ws.onmessage = (e) => this.onFrame(e.data);
    ws.onclose = () => {
      if (this.stopped) return;
      this.setStatus('reconnecting');
      const delay = backoffMs(this.attempts++, this.opts.random);
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }

  private setStatus(s: SocketStatus): void { this._status = s; this.opts.onChange(); }

  private onFrame(raw: string): void {
    let f: Frame;
    try { f = JSON.parse(raw) as Frame; } catch { return; }
    const s = this._state;
    if (f.type === 'ball') {
      if (!Number.isInteger(f.seq) || s.balls.some((b) => b.seq === f.seq)) return;
      const { type: _t, ...ball } = f;
      this.lastSeq = Math.max(this.lastSeq, ball.seq);
      this._state = { ...s, balls: [...s.balls, ball].sort((a, b) => a.seq - b.seq) };
    } else if (f.type === 'commentary') {
      this._state = { ...s, commentary: { ...s.commentary, [f.seq]: f.text } };
    } else if (f.type === 'chat') {
      if (s.chat.some((m) => m.id === f.id)) return;
      const { type: _t, ...msg } = f;
      this._state = { ...s, chat: [...s.chat, msg] };
    } else if (f.type === 'leaderboard') {
      this._state = { ...s, leaderboard: f.rows };
    } else if (f.type === 'over_break') {
      const { type: _t, ...brk } = f;
      this._state = { ...s, brk };
    } else if (f.type === 'match_end') {
      const { type: _t, ...end } = f;
      this._state = { ...s, end: { ...end, at: Date.now() } };
    } else return;
    this.opts.onChange();
  }
}
