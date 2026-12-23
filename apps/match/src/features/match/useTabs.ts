import { useRef, useState, type KeyboardEvent } from 'react';

/** Selected tab, the set of tabs ever opened (for lazy panels) and arrow/Home/End key handling for a tablist. */
export function useTabs<K extends string>(tabs: readonly (readonly [K, string])[], first: K) {
  const [tab, setTab] = useState<K>(first);
  const [seen, setSeen] = useState<ReadonlySet<K>>(new Set([first]));
  const list = useRef<HTMLDivElement>(null);
  const set = (k: K) => { setTab(k); setSeen((s) => new Set(s).add(k)); };
  function keys(e: KeyboardEvent) {
    const i = tabs.findIndex(([k]) => k === tab);
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const k = tabs[(n + tabs.length) % tabs.length]![0];
    set(k);
    list.current?.querySelector<HTMLElement>(`#tab-${k}`)?.focus();
  }
  return { tab, seen, set, keys, list };
}
