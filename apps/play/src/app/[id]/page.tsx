import { ErrorBoundary } from '@krik/shared';
import { PlayView } from '@/features/predict/PlayView';

export default async function PlayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ErrorBoundary><PlayView id={id} /></ErrorBoundary>;
}
