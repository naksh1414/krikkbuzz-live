// Composition root: the only place concrete implementations are chosen and wired.
import type { LLMProvider } from './ai/provider.js';
import { startPredictions } from './predictions/service.js';
import { Hub } from './realtime/hub.js';
import { createSimulator, type Simulator } from './sim/simulator.js';

export type Deps = { llm?: LLMProvider };
export type Container = {
  hub: Hub; // concrete type only for the ws server; services take Broadcaster
  simulator(matchId: string): Simulator;
  /** register ball-event listeners; returns stop */
  start(): () => void;
};

export function buildContainer(_deps: Deps = {}): Container {
  const hub = new Hub();
  const sims = new Map<string, Simulator>();
  return {
    hub,
    start() {
      const stops = [startPredictions(hub)];
      return () => stops.forEach((s) => s());
    },
    simulator(id) {
      let s = sims.get(id);
      if (!s) sims.set(id, (s = createSimulator(id)));
      return s;
    },
  };
}
