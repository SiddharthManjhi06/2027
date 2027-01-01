import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlannerProvider, usePlanner } from './store';
import { Sidebar } from './components/Sidebar';
import { lazy, Suspense } from 'react';
const TodayPage = lazy(() => import('./pages/TodayPage').then((m) => ({ default: m.TodayPage })));
const PlanPage = lazy(() => import('./pages/PlanPage').then((m) => ({ default: m.PlanPage })));
const GoalsPage = lazy(() => import('./pages/GoalsPage').then((m) => ({ default: m.GoalsPage })));
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((m) => ({ default: m.CalendarPage })));
const HabitsPage = lazy(() => import('./pages/HabitsPage').then((m) => ({ default: m.HabitsPage })));
const RoutinesPage = lazy(() => import('./pages/RoutinesPage').then((m) => ({ default: m.RoutinesPage })));
const JournalPage = lazy(() => import('./pages/JournalPage').then((m) => ({ default: m.JournalPage })));
const InsightsPage = lazy(() => import('./pages/InsightsPage').then((m) => ({ default: m.InsightsPage })));
const YearPage = lazy(() => import('./pages/YearPage').then((m) => ({ default: m.YearPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
import { Icon } from './icons';
import type { PageKey } from './types';
import { dueReminders, reminderStorageKey } from './reminders';
import { computeAchievements } from './achievements';
import { dayKey } from './utils';

const PAGE_KEYS: PageKey[] = ['today', 'plan', 'goals', 'calendar', 'habits', 'routines', 'journal', 'insights', 'year', 'settings'];

function readHash(): PageKey {
  const raw = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  return (PAGE_KEYS as string[]).includes(raw) ? (raw as PageKey) : 'today';
}

const TITLES: Record<PageKey, string> = {
  today: 'Today · Northlight 2027',
  plan: 'Plan · Northlight 2027',
  goals: 'Goals · Northlight 2027',
  calendar: 'Calendar · Northlight 2027',
  habits: 'Habits · Northlight 2027',
  routines: 'Routines · Northlight 2027',
  journal: 'Journal · Northlight 2027',
  insights: 'Insights · Northlight 2027',
  year: 'Year · Northlight 2027',
  settings: 'Settings · Northlight 2027',
};

/**
 * Sends browser notifications for due reminders while this tab is open. Each reminder fires at
 * most once per day. The browser permission is the gate; without it nothing is shown.
 */
function useReminderRunner() {
  const { state } = usePlanner();
  useEffect(() => {
    if (!state.settings.reminders.enabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const check = () => {
      if (Notification.permission !== 'granted') return;
      const now = new Date();
      const today = dayKey(now);
      const key = reminderStorageKey(today);
      let sent: string[] = [];
      try {
        const raw = localStorage.getItem(key);
        if (raw) sent = JSON.parse(raw) as string[];
        if (!Array.isArray(sent)) sent = [];
      } catch {
        sent = [];
      }
      const due = dueReminders(state, now).filter((r) => !sent.includes(r.id));
      if (due.length === 0) return;
      for (const r of due) {
        try {
          new Notification(r.title, { body: r.body, tag: r.id });
        } catch {
          // Some browsers block the constructor outside a service worker; the app keeps working.
        }
        sent.push(r.id);
      }
      try {
        localStorage.setItem(key, JSON.stringify(sent.slice(-300)));
      } catch {
        // Storage may be full; reminders still work for this visit.
      }
    };
    check();
    const id = window.setInterval(check, 30000);
    const onVisible = () => check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [state]);
}

function AchievementToast({ onNavigate }: { onNavigate: (page: PageKey) => void }) {
  const { state, lastUnlocked, clearUnlocked } = usePlanner();
  const unlocked = useMemo(() => {
    if (!lastUnlocked) return null;
    return computeAchievements(state, dayKey(new Date())).find((a) => a.id === lastUnlocked) ?? null;
  }, [state, lastUnlocked]);

  useEffect(() => {
    if (!lastUnlocked) return;
    const id = window.setTimeout(() => clearUnlocked(), 7000);
    return () => window.clearTimeout(id);
  }, [lastUnlocked, clearUnlocked]);

  if (!lastUnlocked || !unlocked) return null;
  return (
    <div className="ach-toast" role="status" aria-live="polite">
      <span className="ach-toast-icon" aria-hidden="true">
        <Icon name={unlocked.icon} size={17} />
      </span>
      <div>
        <p className="eyebrow">Milestone unlocked</p>
        <p className="ach-toast-title">{unlocked.title}</p>
        <p className="ach-toast-sub">{unlocked.description}</p>
      </div>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => {
          onNavigate('insights');
          clearUnlocked();
        }}
      >
        View
      </button>
      <button type="button" className="round-btn" onClick={clearUnlocked} aria-label="Dismiss">
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

function Shell() {
  const [page, setPage] = useState<PageKey>(() => readHash());
  const { state, toggleTheme } = usePlanner();
  useReminderRunner();

  useEffect(() => {
    const onHash = () => {
      setPage(readHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((next: PageKey) => {
    if (window.location.hash !== `#/${next}`) {
      window.location.hash = `#/${next}`;
    }
    setPage(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    document.title = TITLES[page];
  }, [page]);

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Sidebar page={page} onNavigate={navigate} />
      <div className="main-wrap">
        <header className="mobile-head">
          <button type="button" className="mobile-brand" onClick={() => navigate('today')}>
            <span className="brand-mark small" aria-hidden="true">
              N
            </span>
            Northlight <em>2027</em>
          </button>
          <div className="mobile-head-actions">
            <button type="button" className="round-btn" onClick={() => navigate('settings')} aria-label="Open settings">
              <Icon name="settings" size={16} />
            </button>
            <button
              type="button"
              className="round-btn"
              onClick={toggleTheme}
              aria-label={state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              <Icon name={state.theme === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>
          </div>
        </header>

        <main className="main" id="main">
          <Suspense fallback={<div className="page-loading" role="status" aria-live="polite">Loading…</div>}>
            {page === 'today' && <TodayPage onNavigate={navigate} />}
            {page === 'plan' && <PlanPage onNavigate={navigate} />}
            {page === 'goals' && <GoalsPage />}
            {page === 'calendar' && <CalendarPage onNavigate={navigate} />}
            {page === 'habits' && <HabitsPage />}
            {page === 'routines' && <RoutinesPage />}
            {page === 'journal' && <JournalPage />}
            {page === 'insights' && <InsightsPage />}
            {page === 'year' && <YearPage onNavigate={navigate} />}
            {page === 'settings' && <SettingsPage />}
          </Suspense>
        </main>
      </div>
      <AchievementToast onNavigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <PlannerProvider>
      <Shell />
    </PlannerProvider>
  );
}
