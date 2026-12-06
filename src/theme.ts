// Hell/Dunkel: folgt dem System oder der Wahl in den Einstellungen.

import { useEffect } from 'react';
import { usePrefs } from './data/prefs';

export function useTheme() {
  const { theme } = usePrefs();
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && !!mq?.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#121318' : '#f3f0e8'));
    };
    apply();
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [theme]);
}
