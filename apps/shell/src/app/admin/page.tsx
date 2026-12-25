import type { Metadata } from 'next';
import { ErrorBoundary } from '@krik/shared';
import { AdminDashboard } from '@/features/admin/AdminDashboard';

export const metadata: Metadata = { title: 'Admin · Krikbuzz Live', robots: { index: false, follow: false } };

export default function Page() {
  return <ErrorBoundary><AdminDashboard /></ErrorBoundary>;
}
