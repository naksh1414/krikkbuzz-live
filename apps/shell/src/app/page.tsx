import { ErrorBoundary } from '@krik/shared';
import { MatchList } from '@/features/matches/MatchList';
import { NewsSection } from '@/features/news/NewsSection';

export default function Home() {
  return (
    <div className="stack-lg">
      <section className="stack-sm">
        <h1>Live cricket, ball by ball</h1>
        <p className="muted">Follow the score, chat with fans and predict the next over.</p>
      </section>
      <ErrorBoundary><MatchList /></ErrorBoundary>
      <ErrorBoundary><NewsSection /></ErrorBoundary>
    </div>
  );
}
