import type { Habit, HabitLog, PlannerState } from '../types';
import { DEFAULT_PROFILE, defaultLifeAreas } from '../planLogic';

export function habit(over: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    name: 'Test habit',
    detail: '',
    cat: 'Health',
    week: [true, true, true, true, true, true, true],
    streak: 0,
    type: 'binary',
    target: 1,
    schedule: 'daily',
    startDate: '2027-01-01',
    graceDays: 1,
    archived: false,
    ...over,
  };
}

/** Log where each day listed is marked done for habit `id`. */
export function doneLog(id: string, keys: string[], value = 1): HabitLog {
  const log: HabitLog = {};
  for (const key of keys) {
    if (!log[key]) log[key] = {};
    log[key][id] = { value };
  }
  return log;
}

export function days(start: string, count: number): string[] {
  const out: string[] = [];
  const d = new Date(start + 'T12:00:00');
  for (let i = 0; i < count; i += 1) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
    out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`);
  }
  return out;
}

export function emptyState(over: Partial<PlannerState> = {}): PlannerState {
  return {
    version: 4,
    theme: 'light',
    intention: '',
    note: '',
    water: 0,
    steps: 0,
    mood: 0,
    moodPast: [0, 0, 0, 0, 0, 0],
    focusMinutes: 0,
    focusSessions: 0,
    focusPast: [0, 0, 0, 0, 0, 0],
    focusLog: {},
    tasks: [],
    blocks: [],
    goals: [],
    habits: [],
    habitLog: {},
    entries: [],
    categories: [],
    reflections: {},
    routines: [],
    routineLog: {},
    journal: [],
    experiments: [],
    settings: {
      themeMode: 'light',
      weekStart: 1,
      timeFormat: '24h',
      dateFormat: 'dmy',
      calendarShow: { habits: false, routines: true, goals: true },
      reminders: {
        enabled: false,
        habits: true,
        routines: true,
        goals: true,
        dailyReview: true,
        weeklyReview: true,
        quietStart: '22:00',
        quietEnd: '07:00',
      },
      planYear: 2027,
      accent: 'teal',
      reducedMotion: false,
      dashboardLayout: 'balanced',
    },
    achievements: {},
    visions: {},
    lifeAreas: defaultLifeAreas(),
    lifeHistory: [],
    quarterPlans: {},
    monthPlans: {},
    weekPlans: {},
    shutdowns: {},
    letters: [],
    profile: { ...DEFAULT_PROFILE },
    ...over,
  };
}
