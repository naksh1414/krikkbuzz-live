import { ErrorBoundary } from '@krik/shared';
import { MatchList } from '@/features/matches/MatchList';

export default function Home() {
  return (
    <>
      <h1>Live matches</h1>
      <ErrorBoundary><MatchList /></ErrorBoundary>
    </>
  );
}
