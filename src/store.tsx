import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { PlannerState } from './types';
import { makeSeed } from './seed';
import { STORAGE_KEY, normaliseState } from './stateSchema';
import { newlyUnlocked } from './achievements';
import { dayKey } from './utils';

function loadState(): PlannerState {
  const base = makeSeed();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    return normaliseState(JSON.parse(raw), base, new Date());
  } catch {
    // Corrupt or unreadable data: fall back to the sample planner instead of crashing.
    return base;
  }
}

interface PlannerContextValue {
  state: PlannerState;
  update: (recipe: (current: PlannerState) => PlannerState) => void;
  reset: () => void;
  toggleTheme: () => void;
  /** id of an achievement that unlocked in this visit, for the small in-app notice */
  lastUnlocked: string | null;
  clearUnlocked: () => void;
}

const PlannerContext = createContext<PlannerContextValue | null>(null);

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function PlannerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PlannerState>(() => loadState());
  const [lastUnlocked, setLastUnlocked] = useState<string | null>(null);
  const firstRun = useRef(true);

  const update = useCallback((recipe: (current: PlannerState) => PlannerState) => {
    setState((current) => recipe(current));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage can be full or blocked; the planner still works for this visit.
    }
  }, [state]);

  // Apply light, dark, or system theme. System follows the operating system setting.
  useEffect(() => {
    const mode = state.settings.themeMode;
    const apply = () => {
      const dark = mode === 'dark' || (mode === 'system' && systemPrefersDark());
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    if (mode !== 'system' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [state.settings.themeMode, state.theme]);

  // Apply accent colour and the reduced-motion choice as data attributes on <html>.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = state.settings.accent ?? 'teal';
    if (state.settings.reducedMotion) root.dataset.motion = 'reduced';
    else delete root.dataset.motion;
  }, [state.settings.accent, state.settings.reducedMotion]);

  // Record the first date each achievement unlocks. Only real data unlocks them.
  useEffect(() => {
    const today = dayKey(new Date());
    setState((cur) => {
      const ids = newlyUnlocked(cur, today);
      if (ids.length === 0) return cur;
      const achievements = { ...cur.achievements };
      for (const id of ids) achievements[id] = today;
      if (!firstRun.current) setLastUnlocked(ids[0]);
      return { ...cur, achievements };
    });
    firstRun.current = false;
  }, [state]);

  // Keep several open tabs on the same device in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      setState(loadState());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors on reset.
    }
    setState(makeSeed());
  }, []);

  const toggleTheme = useCallback(() => {
    setState((s) => {
      const dark = s.settings.themeMode === 'dark' || (s.settings.themeMode === 'system' && systemPrefersDark());
      const next = dark ? 'light' : 'dark';
      return { ...s, theme: next, settings: { ...s.settings, themeMode: next } };
    });
  }, []);

  const clearUnlocked = useCallback(() => setLastUnlocked(null), []);

  const value = useMemo(
    () => ({ state, update, reset, toggleTheme, lastUnlocked, clearUnlocked }),
    [state, update, reset, toggleTheme, lastUnlocked, clearUnlocked],
  );

  return <PlannerContext.Provider value={value}>{children}</PlannerContext.Provider>;
}

export function usePlanner(): PlannerContextValue {
  const ctx = useContext(PlannerContext);
  if (!ctx) throw new Error('usePlanner must be used inside PlannerProvider');
  return ctx;
}
