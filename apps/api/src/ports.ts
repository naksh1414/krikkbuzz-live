// Seams other implementations plug into (tests, Redis, other models) without touching callers.
export type Rng = () => number;
export interface Clock { now(): number }
export const systemClock: Clock = { now: () => Date.now() };
export interface Broadcaster {
  broadcast(matchId: string, msg: { type: string; [k: string]: unknown }): void;
}
