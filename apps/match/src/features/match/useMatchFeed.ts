'use client';
import { useMemo } from 'react';
import { getBalls, mergeBalls, useAsync, useMatchSocket, type Ball } from '@krik/shared';

/** Socket feed merged with a one-off REST load, so the scorecard still renders when offline (cached REST). */
export function useMatchFeed(id: string) {
  const socket = useMatchSocket(id);
  const initial = useAsync(() => getBalls(id, 0), [id]);
  const balls: Ball[] = useMemo(() => mergeBalls(initial.data ?? [], socket.balls), [initial.data, socket.balls]);
  return {
    ...socket,
    balls,
    loading: initial.loading && socket.balls.length === 0,
    error: balls.length === 0 ? initial.error : null,
    retry: initial.retry,
  };
}
