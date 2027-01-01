import { useEffect, useState } from 'react';
import { dayKey } from './utils';

/**
 * The local date key for "today". It updates by itself at local midnight, so daily
 * totals (habits, focus, routines) roll over without a page reload.
 */
export function useTodayKey(): string {
  const [today, setToday] = useState(() => dayKey(new Date()));

  useEffect(() => {
    let timer = 0;
    const schedule = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 50).getTime();
      timer = window.setTimeout(() => {
        const key = dayKey(new Date());
        setToday((prev) => (prev === key ? prev : key));
        schedule();
      }, Math.max(1000, next - Date.now()));
    };
    schedule();
    const onVisible = () => {
      const key = dayKey(new Date());
      setToday((prev) => (prev === key ? prev : key));
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return today;
}
