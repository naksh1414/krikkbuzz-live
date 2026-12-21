import { ErrorBoundary } from '@krik/shared';
import { MatchView } from '@/features/match/MatchView';

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ErrorBoundary><MatchView id={id} /></ErrorBoundary>;
}
