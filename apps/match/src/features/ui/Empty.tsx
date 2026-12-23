import type { ReactNode } from 'react';

const ICONS = {
  ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.5 6.5c3 2 3 9 0 11M18.5 6.5c-3 2-3 9 0 11',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  chart: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
};

export function Empty({ icon, title, children }: { icon: keyof typeof ICONS; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[icon]} /></svg>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}
