'use client';
import { useMatchSocket } from '@krik/shared';
import { Leaderboard } from '../board/Leaderboard';
import { PredictionPicker } from './PredictionPicker';
import { nextOver } from './nextOver';

export function PlayView({ id }: { id: string }) {
  const { balls, leaderboard, status } = useMatchSocket(id);
  return (
    <div className="stack">
      {status === 'reconnecting' && <p role="status" className="banner">Reconnecting.</p>}
      <h1>Predict the next over</h1>
      <div className="grid2">
        <PredictionPicker id={id} target={nextOver(balls)} />
        <Leaderboard id={id} live={leaderboard} />
      </div>
    </div>
  );
}
