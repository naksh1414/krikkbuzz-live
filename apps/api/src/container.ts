// Composition root: the only place concrete implementations are chosen and wired.
import type { LLMProvider } from './ai/provider.js';
import { createSimulator, type Simulator } from './sim/simulator.js';

export type Deps = { llm?: LLMProvider };
export type Container = {
  simulator(matchId: string): Simulator;
};

export function buildContainer(_deps: Deps = {}): Container {
  const sims = new Map<string, Simulator>();
  return {
    simulator(id) {
      let s = sims.get(id);
      if (!s) sims.set(id, (s = createSimulator(id)));
      return s;
    },
  };
}
