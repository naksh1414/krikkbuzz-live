import { config } from '../config.js';
import { latestState } from '../matches/ballStore.js';
import type { Container } from '../container.js';
import { startSimulator } from './simulator.js';
import { createSeededRng } from './rng.js';

// extra always-live matches beside demo; warm = balls pre-played on first start so they sit at different overs
export const LIVE = [
  { id: 'live-ind-eng', title: 'India vs England, 2nd T20I', a: 'India', b: 'England', minsAgo: 20, seed: 11, warm: 40 },
  { id: 'live-aus-sa', title: 'Australia vs South Africa, 3rd T20I', a: 'Australia', b: 'South Africa', minsAgo: 45, seed: 22, warm: 95 },
  { id: 'live-pak-nz', title: 'Pakistan vs New Zealand, 1st T20I', a: 'Pakistan', b: 'New Zealand', minsAgo: 70, seed: 33, warm: 150 },
];

export async function startLive(c: Container): Promise<() => void> {
  const stops: (() => void)[] = [];
  for (const [i, l] of LIVE.entries()) {
    const sim = c.simulator(l.id, createSeededRng(l.seed + Date.now()));
    if (!(await latestState(l.id))) await sim.run(l.warm);
    // ticks a quarter period apart, never in the same millisecond as demo (phase 0)
    stops.push(startSimulator(l.id, config.tickMs, sim, { out: c.hub, overBreakMs: config.liveBreakMs, resultBreakMs: config.resultPauseMs, firstMs: config.tickMs * (1 + (i + 1) / 4) }).stop);
  }
  return () => stops.forEach((s) => s());
}
