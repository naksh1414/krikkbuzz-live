import type { Ball } from '@krik/shared';

export const ballLabel = (b: Ball) =>
  b.wicket ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : String(b.runsBat + b.extras);

/** Bubble class from the design system. */
export const ballKind = (b: Ball) =>
  b.wicket ? 'wicket' : b.extraType === 'wide' || b.extraType === 'noball' ? 'extra'
    : b.runsBat === 6 ? 'six' : b.runsBat === 4 ? 'four' : b.runsBat + b.extras === 0 ? 'dot' : 'run';

export const ballWords = (b: Ball) =>
  b.wicket ? 'wicket' : b.extraType === 'wide' ? 'wide' : b.extraType === 'noball' ? 'no ball'
    : `${b.runsBat + b.extras} run${b.runsBat + b.extras === 1 ? '' : 's'}`;
