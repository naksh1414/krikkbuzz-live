import type { CSSProperties } from 'react';
import type { Fx } from '../match/fx';

const COLORS = ['#3b82f6', '#fbbf24', '#ffffff'];
const BITS = Array.from({ length: 20 }, (_, i) => {
  const a = (i / 20) * Math.PI * 2, d = 5 + (i % 3) * 2.2; // rem from the centre
  return { c: COLORS[i % 3]!, dx: `${(Math.cos(a) * d * 1.5).toFixed(1)}rem`, dy: `${(Math.sin(a) * d).toFixed(1)}rem`, r: `${(i % 2 ? 1 : -1) * (180 + i * 25)}deg` };
});
const TRAIL = [[0, 1, 1], [0.05, 0.8, 0.55], [0.1, 0.6, 0.35], [0.15, 0.45, 0.2]] as const;
const WORD = { 'fx-six': 'SIX!', 'fx-four': 'FOUR!', 'fx-wicket': 'WICKET!' } as const;
const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** Decorative overlay for a live six, four or wicket. The word animation is the last to end, so its end unmounts this. */
export function Celebration({ kind, onDone }: { kind: Fx; onDone: () => void }) {
  return (
    <div className="fx-layer" aria-hidden="true">
      {kind === 'fx-six' && (
        <>
          {TRAIL.map(([d, k, o]) => <span key={d} className="fx-ball" style={vars({ '--d': `${d}s` })}><i style={vars({ '--k': k, '--o': o })} /></span>)}
          {BITS.map((b, i) => <span key={i} className="fx-bit" style={vars({ '--c': b.c, '--dx': b.dx, '--dy': b.dy, '--r': b.r })} />)}
        </>
      )}
      {kind === 'fx-four' && (
        <>
          <span className="fx-run"><b /><i /></span>
          {[['15%', '0.1s'], ['45%', '0.3s'], ['75%', '0.5s']].map(([x, d]) => <span key={x} className="fx-puff" style={vars({ '--x': x!, '--d': d! })} />)}
          <span className="fx-ripple" />
        </>
      )}
      {kind === 'fx-wicket' && (
        <svg className="fx-stumps" viewBox="0 0 40 40">
          <rect className="s1" x="9" y="10" width="4" height="30" rx="1" />
          <rect className="s2" x="18" y="10" width="4" height="30" rx="1" />
          <rect className="s3" x="27" y="10" width="4" height="30" rx="1" />
          <rect className="bail b1" x="8" y="6" width="9" height="3" rx="1" />
          <rect className="bail b2" x="23" y="6" width="9" height="3" rx="1" />
        </svg>
      )}
      <span className="fx-word" onAnimationEnd={onDone}>{WORD[kind]}</span>
    </div>
  );
}
